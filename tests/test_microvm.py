"""The host only builds programs. Integration checks run in a separate sandbox."""

import json
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from server.sandbox.languages import EXTENSIONS, build_program, signature_from_python
from services.code_judge import examples, worker
from services.code_judge.firecracker import guest, launch


@pytest.mark.parametrize("language", EXTENSIONS)
def test_grade_and_custom_example_use_same_harness(language, monkeypatch):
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
    client = TestClient(examples.app)
    response = client.post("/api/examples", json=body)
    assert response.status_code == 200, response.text
    assert response.json()["cases"] == [{"actual": 7}] * 3
    assert seen[:3] == seen[3:]
    response = client.post("/api/examples", json={**body, "customInput": data["cases"][1]["input"]})
    assert response.json()["cases"] == [{"actual": 7}]
    assert seen[-1] == seen[1] and seen[1][0] == language


def test_validation_and_unavailable_vm(monkeypatch):
    client = TestClient(examples.app)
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

    monkeypatch.setattr(examples, "run_program", missing)
    assert client.post("/api/examples", json=body).status_code == 503


def test_all_published_harnesses():
    assert set(EXTENSIONS) == launch.LANGUAGES == set(guest.COMMANDS) == set(worker.PROBES)
    catalog = json.loads((examples.QUESTIONS.parent / "catalog.json").read_bytes())
    assert {q["id"] for q in catalog} == examples.PUBLIC_PROBLEMS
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
