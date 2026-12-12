"""The host only builds programs. Integration checks run in a separate sandbox."""

import json
from contextlib import nullcontext
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from server.sandbox.languages import EXTENSIONS, build_program, signature_from_python
from services.code_judge import examples, worker
from services.code_judge.firecracker import guest, launch


def _gateway_client(monkeypatch, bearer):
    monkeypatch.setenv("IWB_EXAMPLES_TOKEN", "a" * 64)
    return TestClient(
        examples.app, headers={"Authorization": f"Bearer {bearer}", "X-IWB-Examples": "a" * 64}
    )


def test_example_service_requires_gateway_even_with_bearer(asyncio_wakeup, monkeypatch):
    client = TestClient(examples.app, headers={"Authorization": "Bearer session"})
    monkeypatch.delenv("IWB_EXAMPLES_TOKEN", raising=False)
    assert client.post("/api/examples", json={}).status_code == 503
    monkeypatch.setenv("IWB_EXAMPLES_TOKEN", "a" * 64)
    for value in ["", "fake", "b" * 64]:
        result = client.post("/api/examples", json={}, headers={"X-IWB-Examples": value})
        assert (result.status_code, result.json()) == (403, {"error": "gateway_required"})


@pytest.mark.parametrize("language", EXTENSIONS)
def test_grade_and_custom_example_use_same_harness(asyncio_wakeup, language, monkeypatch):
    monkeypatch.setattr(examples, "admission", lambda *_: nullcontext())
    seen = []

    def run(lang, program):
        seen.append((lang, program))
        return {"actual": 7}

    monkeypatch.setattr(worker, "run_program", run)
    monkeypatch.setattr(examples, "run_program", run)
    question = "0002-peak-signal-window"
    data = json.loads((examples.QUESTIONS / (question + ".json")).read_text())
    source = data["starters"][language]
    job = {
        "cases": data["cases"],
        "examples": data["cases"],
        "language": language,
        "starter": data["starters"]["python"],
    }
    grade = worker.grade(job, source, lambda n: True)
    assert grade["passed"] == 1 and grade["total"] == 3
    assert [r["status"] for r in grade["cases"]] == ["passed", "wrong_answer", "wrong_answer"]
    assert len(seen) == 3
    assert worker.grade(job, source, lambda n: False) is None
    assert len(seen) == 3
    body = {"questionId": question, "language": language, "code": source}
    client = _gateway_client(monkeypatch, "fixture")
    response = client.post("/api/examples", json=body)
    assert response.status_code == 200, response.text
    assert response.json()["cases"] == [{"actual": 7}] * 3
    assert seen[:3] == seen[3:]
    response = client.post("/api/examples", json={**body, "customInput": data["cases"][1]["input"]})
    assert response.json()["cases"] == [{"actual": 7}]
    assert seen[-1] == seen[1] and seen[1][0] == language


def test_validation_and_unavailable_vm(asyncio_wakeup, monkeypatch):
    client = _gateway_client(monkeypatch, "fixture")
    body = {"questionId": "0002-peak-signal-window", "language": "python", "code": "pass"}
    for override in (
        {"language": "unknown"},
        {"questionId": "../invalid"},
        {"customInput": []},
        {"code": "x" * 100001},
    ):
        assert client.post("/api/examples", json={**body, **override}).status_code == 422
    assert (
        client.post(
            "/api/examples", json=body, headers={"sec-fetch-site": "cross-site"}
        ).status_code
        == 403
    )
    assert client.post("/api/examples", content=b"text").status_code == 415

    def missing(*args):
        raise FileNotFoundError

    assert TestClient(examples.app).post("/api/examples", json=body).status_code == 401
    monkeypatch.setattr(examples, "admission", lambda *_: nullcontext())
    monkeypatch.setattr(examples, "run_program", missing)
    assert client.post("/api/examples", json=body).status_code == 503


def test_all_published_harnesses():
    assert set(EXTENSIONS) == launch.LANGUAGES == set(guest.COMMANDS) == set(worker.PROBES)
    catalog = json.loads((examples.QUESTIONS.parent / "catalog.json").read_bytes())
    assert {
        q["id"] for q in catalog if examples.ACCESS[q["id"]] == "free"
    } == examples.PUBLIC_PROBLEMS
    for path in examples.QUESTIONS.glob("*.json"):
        question = json.loads(path.read_bytes())
        signature = signature_from_python(question["starters"]["python"])
        for lang in EXTENSIONS:
            for case in question["cases"]:
                program = build_program(signature, lang, question["starters"][lang], case["input"])
                assert program and len(program.encode()) < launch.LIMIT, (
                    path.name,
                    lang,
                    case["input"],
                )


def test_guest_limits_and_no_network():
    config = launch.configuration()
    assert "network-interfaces" not in config
    assert "vsock" not in config
    assert config["machine-config"] == {"vcpu_count": 1, "mem_size_mib": 1024}
    assert [d["drive_id"] for d in config["drives"] if not d["is_read_only"]] == ["output"]


@pytest.mark.parametrize(
    "packet", [b"{}", b'{"language":"bad","program":""}\n', b"x" * launch.LIMIT + b"\n"]
)
def test_invalid_packets_never_launch(packet):
    with pytest.raises(ValueError):
        launch.launch(packet)


def test_languages_require_successful_probe(monkeypatch):
    def run(lang, program):
        if lang == "rust":
            raise OSError
        return {"actual": 42 if lang == "go" else None}

    monkeypatch.setattr(worker, "run_program", run)
    import httpx

    probes = []

    def authorize(request):
        data = json.loads(request.content)
        assert data["kind"] == "probe" and data["cases"] == 1
        probes.append(data["slot"])
        return httpx.Response(200, json=True)

    with httpx.Client(
        base_url="https://test.invalid", transport=httpx.MockTransport(authorize)
    ) as client:
        assert worker.check_languages(client) == ["go"]
    assert len(set(probes)) == len(worker.PROBES)


def test_closed_guest_budget_does_not_start_a_probe(monkeypatch):
    import httpx

    monkeypatch.setattr(worker, "run_program", lambda *_: pytest.fail("Probe started"))
    with httpx.Client(
        base_url="https://test.invalid",
        transport=httpx.MockTransport(lambda _: httpx.Response(200, json=False)),
    ) as client:
        assert worker.check_languages(client) == []


@pytest.mark.parametrize("answer", [False, "true"])
def test_closed_guest_budget_rejects_worker_claim_before_grading(monkeypatch, answer):
    import base64
    import hashlib
    from uuid import uuid4

    import httpx

    class EndQueue(BaseException):
        pass

    key, nonce, source = bytes(32), bytes(12), b"pass"
    request_id, lease = str(uuid4()), str(uuid4())
    sealed = worker.AESGCM(key).encrypt(nonce, source, request_id.encode())
    job = {
        "runId": str(uuid4()),
        "lease": lease,
        "requestId": request_id,
        "cases": [{}, {}],
        "sourceDigest": hashlib.sha256(source).hexdigest(),
        "encrypted": base64.b64encode(nonce + sealed).decode(),
    }
    calls = []

    def handler(request):
        path = request.url.path
        payload = json.loads(request.content)
        if path.endswith("iwb_microvm_languages"):
            return httpx.Response(200, json=["python"])
        if path.endswith("iwb_reserve_guest_seconds"):
            calls.append(payload)
            return httpx.Response(200, json=answer)
        assert path.endswith("iwb_judge_work")
        action = payload["action"]
        if action == "claim" and calls:
            raise EndQueue()
        calls.append(action)
        if action == "claim":
            return httpx.Response(200, json=job)
        assert action == "fail" and payload["args"] == {"runId": job["runId"], "lease": lease}
        return httpx.Response(200, json={"status": "unavailable"})

    monkeypatch.setenv("SUPABASE_URL", "https://test.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "fixture")
    monkeypatch.setenv("IWB_MICROVM_DIGEST", "0" * 64)
    monkeypatch.setenv("CODE_RUNS_ENCRYPTION_KEY", base64.b64encode(key).decode())
    monkeypatch.setattr(worker, "check_languages", lambda _: ["python"])
    monkeypatch.setattr(worker, "grade", lambda *_: pytest.fail("Grading started"))
    original = httpx.Client
    monkeypatch.setattr(
        httpx, "Client", lambda **kw: original(transport=httpx.MockTransport(handler), **kw)
    )
    with pytest.raises(EndQueue):
        worker.main()
    assert calls == ["claim", {"kind": "queue", "slot": lease, "cases": 2}, "fail"]


def test_no_local_execution_in_web_build():
    source = Path("site/build-practice.mjs").read_text()
    assert "pyodide" not in source.lower()
    assert "local-worker" not in source


@pytest.mark.parametrize(
    "scenario,status",
    [
        ("disabled", 503),
        ("expired", 401),
        ("anonymous", 403),
        ("unconfirmed", 403),
        ("exhausted", 429),
        ("seconds_limit", 429),
        ("seconds_error", 503),
        ("seconds_invalid", 503),
        ("unavailable", 503),
        ("accepted", 200),
        ("guest_error", 503),
    ],
)
def test_example_admission(asyncio_wakeup, monkeypatch, scenario, status):
    from uuid import uuid4

    import httpx

    owner, reservation = str(uuid4()), str(uuid4())
    calls = []

    def handler(request):
        path = request.url.path
        calls.append(path)
        if path == "/auth/v1/user":
            assert request.headers["authorization"] == "Bearer session"
            assert request.headers["apikey"] == "public"
            if scenario == "expired":
                return httpx.Response(401)
            return httpx.Response(
                200,
                json={
                    "id": owner,
                    "role": "authenticated",
                    "is_anonymous": scenario == "anonymous",
                    "email": "test@example.invalid",
                    "email_confirmed_at": None if scenario == "unconfirmed" else "2026-01-01",
                },
            )
        assert request.headers["authorization"] == "Bearer server"
        if path.endswith("iwb_reserve_examples"):
            assert json.loads(request.content) == {"user_id": owner}
            if scenario == "unavailable":
                return httpx.Response(503)
            if scenario == "exhausted":
                return httpx.Response(200, content="null")
            return httpx.Response(200, json=reservation)
        if path.endswith("iwb_reserve_guest_seconds"):
            assert json.loads(request.content) == {
                "kind": "examples",
                "slot": reservation,
                "cases": 1,
            }
            if scenario == "seconds_error":
                return httpx.Response(503)
            if scenario == "seconds_invalid":
                return httpx.Response(200, json="true")
            return httpx.Response(200, json=scenario != "seconds_limit")
        assert path.endswith("iwb_finish_examples")
        assert json.loads(request.content) == {"reservation_id": reservation}
        return httpx.Response(200, json=True)

    def run(*args):
        calls.append("guest")
        if scenario == "guest_error":
            raise OSError
        return {"actual": 7}

    original = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: original(transport=httpx.MockTransport(handler), **kw)
    )
    monkeypatch.setenv("CODE_RUNS_ENABLED", "false" if scenario == "disabled" else "true")
    monkeypatch.setenv("SUPABASE_URL", "https://test.invalid")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "public")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "server")
    monkeypatch.setattr(examples, "run_program", run)
    body = {
        "questionId": "0002-peak-signal-window",
        "language": "python",
        "code": "pass",
        "customInput": [[1, 2], 1],
        "user_id": str(uuid4()),
    }
    response = _gateway_client(monkeypatch, "session").post("/api/examples", json=body)
    assert response.status_code == status, (scenario, calls, response.text)
    if scenario == "disabled":
        assert calls == []
    if status == 429:
        assert response.headers["retry-after"] == "5"
    if scenario in ("accepted", "guest_error"):
        assert calls == [
            "/auth/v1/user",
            "/rest/v1/rpc/iwb_reserve_examples",
            "/rest/v1/rpc/iwb_reserve_guest_seconds",
            "guest",
            "/rest/v1/rpc/iwb_finish_examples",
        ]
    else:
        assert "guest" not in calls


@pytest.mark.parametrize("language", worker.PROBES)
def test_qemu_guest(language):
    """Boot one disposable guest per language with only the checked-in startup probe."""
    import os
    import subprocess

    from server.sandbox.runner import parse_result

    rootfs = os.environ.get("IWB_QEMU_ROOTFS")
    if not rootfs:
        pytest.skip("Opt-in guest check requires the local QEMU image and guest filesystem")
    signature = signature_from_python("def probe(x: int) -> int: pass")
    program = build_program(signature, language, worker.PROBES[language], [42])
    result = subprocess.run(
        [
            "docker",
            "run",
            "-i",
            "--rm",
            "--pull=never",
            "--read-only",
            "--cap-drop=ALL",
            "--security-opt",
            "no-new-privileges",
            "--network",
            "none",
            "--cpus",
            "1",
            "--memory",
            "1536m",
            "--pids-limit",
            "48",
            "--tmpfs",
            "/tmp:rw,nosuid,nodev,size=8m",
            "--mount",
            f"type=bind,src={Path(rootfs).resolve()},dst=/rootfs,readonly",
            "iw-qemu:local",
        ],
        input=json.dumps({"language": language, "program": program}) + "\n",
        capture_output=True,
        text=True,
        timeout=75,
    )
    evidence = (
        language,
        "probe(42)",
        42,
        result.returncode,
        result.stdout[-500:],
        result.stderr[-500:],
    )
    assert result.returncode == 0 and result.stdout.strip(), evidence
    line = result.stdout.strip().splitlines()[-1]
    assert line.startswith("{"), evidence
    response = json.loads(line)
    assert response.get("status") == "ok", evidence
    _, value, error = parse_result(response["stdout"])
    assert error is None and value == 42, evidence


@pytest.mark.parametrize("keyed", [False, True])
def test_cancelled_request_keeps_active_slot_until_expiry(monkeypatch, keyed):
    import asyncio
    import base64
    from uuid import uuid4

    import httpx

    calls = []

    def handler(request):
        calls.append(request.url.path)
        if request.url.path == "/auth/v1/user":
            return httpx.Response(
                200,
                json={
                    "id": str(uuid4()),
                    "role": "authenticated",
                    "is_anonymous": False,
                    "email": "test@example.invalid",
                    "email_confirmed_at": "2026-01-01",
                },
            )
        if request.url.path.endswith("iwb_reserve_guest_seconds"):
            return httpx.Response(200, json=True)
        if keyed:
            return httpx.Response(200, json={"state": "accepted", "reservation": str(uuid4())})
        return httpx.Response(200, json=str(uuid4()))

    original = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: original(transport=httpx.MockTransport(handler), **kw)
    )
    for name, value in {
        "CODE_RUNS_ENABLED": "true",
        "SUPABASE_ANON_KEY": "public",
        "SUPABASE_SERVICE_ROLE_KEY": "private",
        "SUPABASE_URL": "https://test.invalid",
    }.items():
        monkeypatch.setenv(name, value)

    monkeypatch.setenv("EXAMPLE_RECEIPT_KEY", base64.b64encode(bytes(32)).decode())
    receipt = examples.ExampleReceipt(str(uuid4()), "a" * 64, False) if keyed else None

    async def cancel():
        with pytest.raises(asyncio.CancelledError):
            async with examples.admission("Bearer session", receipt, 1):
                raise asyncio.CancelledError

    asyncio.run(cancel())
    rpc = "iwb_claim_example" if keyed else "iwb_reserve_examples"
    assert calls == [
        "/auth/v1/user",
        "/rest/v1/rpc/" + rpc,
        "/rest/v1/rpc/iwb_reserve_guest_seconds",
    ]


def test_example_replay_checks_identity_revision_and_exact_payload(
    asyncio_wakeup, monkeypatch, tmp_path
):
    import base64
    from uuid import uuid4

    import httpx

    owner, slot, key = [str(uuid4()) for _ in range(3)]
    claims, completions, executions = [], [], []
    state = "accepted"

    def handler(request):
        if request.url.path == "/auth/v1/user":
            assert request.headers["authorization"] == "Bearer user-session"
            return httpx.Response(
                200,
                json={
                    "id": owner,
                    "role": "authenticated",
                    "is_anonymous": False,
                    "email": "candidate@example.invalid",
                    "email_confirmed_at": "2026-01-01",
                },
            )
        assert request.headers["authorization"] == "Bearer server"
        data = json.loads(request.content)
        if request.url.path.endswith("iwb_reserve_guest_seconds"):
            assert data == {"kind": "examples", "slot": slot, "cases": 1}
            return httpx.Response(200, json=True)
        assert data["candidate"] == owner
        for private in (b"private draft", b"private stdout", b"900719925474099", b"user-session"):
            assert private not in request.content
        if request.url.path.endswith("/iwb_claim_example"):
            claims.append(data)
            assert set(data) == {"candidate", "request_key", "digest", "retry_only"}
            reply = {"state": state}
            if state == "accepted":
                reply["reservation"] = slot
            elif state == "ready":
                reply["sealed"] = completions[0]["sealed"]
            return httpx.Response(200, json=reply)
        assert request.url.path.endswith("/iwb_complete_example")
        assert data["slot"] == slot
        completions.append(data)
        return httpx.Response(200, json=True)

    def run(*args):
        executions.append(args)
        return {"actual": 9007199254740993, "user_stdout": "private stdout"}

    original = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: original(transport=httpx.MockTransport(handler), **kw)
    )
    monkeypatch.setenv("CODE_RUNS_ENABLED", "true")
    monkeypatch.setenv("SUPABASE_URL", "https://test.invalid")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "public")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "server")
    monkeypatch.delenv("EXAMPLE_RECEIPT_KEY", raising=False)
    monkeypatch.setattr(examples, "run_program", run)
    question = "0002-peak-signal-window"
    filename = question + ".json"
    revision = (examples.QUESTIONS / filename).read_bytes()
    (tmp_path / filename).write_bytes(revision)
    monkeypatch.setattr(examples, "QUESTIONS", tmp_path)

    body = {
        "questionId": question,
        "language": "python",
        "code": "pass  # private draft",
        "customInput": [[9007199254740993], 1],
        "user_id": str(uuid4()),
    }
    headers = {"Idempotency-Key": key}

    def send(**changes):
        return _gateway_client(monkeypatch, "user-session").post(
            "/api/examples",
            headers=headers,
            json=body | changes,
        )

    assert send().status_code == 503
    monkeypatch.setenv("EXAMPLE_RECEIPT_KEY", base64.b64encode(bytes(32)).decode())
    for headers in (
        {"Idempotency-Key": "bad"},
        {"X-Example-Retry": "1"},
        {"X-Example-Retry": "0", "Idempotency-Key": key},
    ):
        assert send().status_code == 422, headers
    assert not claims and not executions
    headers = {"Idempotency-Key": key}
    first = send()
    assert first.status_code == 200
    assert first.json()["cases"][0]["actual"] == 9007199254740993
    assert claims[0]["request_key"] == key and claims[0]["retry_only"] is False
    assert len(base64.b64decode(completions[0]["sealed"])) == len(first.content) + 28
    headers["X-Example-Retry"] = "1"
    state = "ready"
    second = send()
    assert second.headers["cache-control"] == "no-store"
    assert first.content == second.content
    assert claims[-1] == {**claims[0], "retry_only": True}

    # Even a valid ciphertext cannot move to another account, key, or payload.
    owner = str(uuid4())
    assert send().status_code == 503
    owner = claims[0]["candidate"]
    headers["Idempotency-Key"] = str(uuid4())
    assert send().status_code == 503
    headers["Idempotency-Key"] = key
    assert send(code="changed").status_code == 503

    state = "conflict"
    for change in (
        {"language": "go"},
        {"code": "changed"},
        {"customInput": [[9007199254740992], 1]},
    ):
        assert send(**change).status_code == 409
    (tmp_path / filename).write_bytes(revision + b"\n")
    assert send().status_code == 409
    assert len({claim["digest"] for claim in claims}) == 5
    (tmp_path / filename).write_bytes(revision)
    for state, expected in (
        ("pending", 202),
        ("capacity", 429),
        ("expired", 410),
        ("unknown", 503),
        ("accepted", 503),
    ):
        assert send().status_code == expected, state
    assert len(executions) == len(completions) == 1


def test_worker_links_public_diagnostics_without_disclosing_private_inputs(monkeypatch):
    source = "\ndef f(n: int) -> int:\n    return 1 // n\n"
    public = {"input": [0], "expected": 0}
    private = {"input": [94618], "expected": 2}
    job = {
        "starter": source,
        "language": "python",
        "examples": [public],
        "cases": [public, private],
    }
    errors = iter(['File "solution.py", line 3, in f', 'File "solution.py", line 2, in f'])
    monkeypatch.setattr(worker, "run_program", lambda *_: {"error": next(errors)})
    result = worker.grade(job, source, lambda _: True)
    assert result["total"] == 2 and len(result["cases"]) == 1
    case = result["cases"][0]
    assert case["status"] == "error" and case["line"] == 3
    assert "94618" not in json.dumps(result) and "solution.py" not in json.dumps(result)
