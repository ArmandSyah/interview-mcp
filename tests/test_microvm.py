"""The host only builds programs. Integration checks run in a separate sandbox."""

import json
from contextlib import nullcontext
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from server.sandbox.languages import EXTENSIONS, build_program, signature_from_python
from services.code_judge import examples, worker
from services.code_judge.firecracker import guest, launch


@pytest.mark.parametrize("language", EXTENSIONS)
def test_grade_and_custom_example_use_same_harness(language, monkeypatch):
    monkeypatch.setattr(examples, "admission", lambda _: nullcontext())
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
    client = TestClient(examples.app, headers={"Authorization": "Bearer fixture"})
    response = client.post("/api/examples", json=body)
    assert response.status_code == 200, response.text
    assert response.json()["cases"] == [{"actual": 7}] * 3
    assert seen[:3] == seen[3:]
    response = client.post("/api/examples", json={**body, "customInput": data["cases"][1]["input"]})
    assert response.json()["cases"] == [{"actual": 7}]
    assert seen[-1] == seen[1] and seen[1][0] == language


def test_validation_and_unavailable_vm(monkeypatch):
    client = TestClient(examples.app, headers={"Authorization": "Bearer fixture"})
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
    monkeypatch.setattr(examples, "admission", lambda _: nullcontext())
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
    assert worker.check_languages() == ["go"]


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
        ("unavailable", 503),
        ("accepted", 200),
        ("guest_error", 503),
    ],
)
def test_example_admission(monkeypatch, scenario, status):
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
    response = TestClient(examples.app).post(
        "/api/examples", json=body, headers={"Authorization": "Bearer session"}
    )
    assert response.status_code == status, (scenario, calls, response.text)
    if scenario == "disabled":
        assert calls == []
    if status == 429:
        assert response.headers["retry-after"] == "5"
    if scenario in ("accepted", "guest_error"):
        assert calls == [
            "/auth/v1/user",
            "/rest/v1/rpc/iwb_reserve_examples",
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


def test_cancelled_request_keeps_active_slot_until_expiry(monkeypatch):
    import asyncio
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

    async def cancel():
        with pytest.raises(asyncio.CancelledError):
            async with examples.admission("Bearer session"):
                raise asyncio.CancelledError

    asyncio.run(cancel())
    assert calls == ["/auth/v1/user", "/rest/v1/rpc/iwb_reserve_examples"]
