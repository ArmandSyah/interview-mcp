"""Opt-in execution of a public coding exercise against a real loopback Piston service."""

import json
import os
from pathlib import Path

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from server import main
from server.db import base, repo
from server.db.content import ProblemContent
from server.sandbox.languages import EXTENSIONS, PISTON_VERSIONS

PROBLEM = Path(__file__).resolve().parents[1] / "problems/examples/0012-training-mix-segment.json"
# Replace the authored scaffold's sole placeholder with a diagnostic that echoes its second input.
RETURN_CAP = {
    "python": ("    pass", "    return max_per_category"),
    "cpp": ('throw std::logic_error("Implement this function");', "return max_per_category;"),
    "go": ('panic("Implement this function")', "return max_per_category"),
    "java": ("throw new UnsupportedOperationException();", "return max_per_category;"),
    "csharp": ("throw new System.NotImplementedException();", "return max_per_category;"),
    "rust": ("todo!()", "max_per_category"),
    "javascript": ('throw new Error("Implement this function");', "return max_per_category;"),
    "typescript": ('throw new Error("Implement this function");', "return max_per_category;"),
}


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") != "1",
    reason="Requires a local Piston service with the selected package installed.",
)
@pytest.mark.parametrize("language", EXTENSIONS)
def test_public_diagnostic(language: str, monkeypatch, tmp_path: Path) -> None:
    engine = create_engine("sqlite:///:memory:")
    base.Base.metadata.create_all(engine)
    monkeypatch.setattr(base, "SessionLocal", sessionmaker(bind=engine))
    monkeypatch.setenv("INTERVIEW_MCP_MODE", "remote")
    monkeypatch.setenv("PISTON_BASE_URL", "http://127.0.0.1:2000")
    monkeypatch.chdir(tmp_path)
    raw = json.loads(PROBLEM.read_text())
    repo.upsert_problem(ProblemContent.model_validate(raw).model_dump())
    version = PISTON_VERSIONS.get(language, main.PYTHON_VERSION)
    response = httpx.get("http://127.0.0.1:2000/api/v2/runtimes", timeout=10)
    response.raise_for_status()
    installed = [
        row
        for row in response.json()
        if row["version"] == version and language in [row["language"], *row.get("aliases", [])]
    ]
    assert installed, f"GET /runtimes: expected {language} {version}, actual={response.json()}"
    attempt = main.start_problem(raw["id"], language)
    starter = attempt.files_to_create[0].contents
    placeholder, statement = RETURN_CAP[language]
    assert starter.count(placeholder) == 1, (language, placeholder, starter)
    report = main.run_tests(attempt.attempt_id, starter.replace(placeholder, statement))
    cases = raw["test_cases"]["python"]
    expected_actual = [case["input"][1] for case in cases]
    observed = [case.actual for case in report.tests]
    evidence = {
        "problem_id": raw["id"],
        "language": language,
        "runtime": installed,
        "diagnostic": "return max_per_category",
        "expected_diagnostic_values": expected_actual,
        "report": report.model_dump(mode="json"),
    }
    print(json.dumps(evidence, separators=(",", ":")))
    output = os.environ.get("INTERVIEW_PISTON_EVIDENCE")
    if output:
        destination = Path(output)
        destination.mkdir(parents=True, exist_ok=True)
        (destination / f"{language}.json").write_text(json.dumps(evidence, indent=2) + "\n")
    assert all(case.error is None for case in report.tests), evidence
    assert observed == expected_actual, evidence
    assert [case.passed for case in report.tests] == [
        actual == case["expected"] for actual, case in zip(expected_actual, cases, strict=True)
    ], evidence
    assert 0 < report.tests_passed < len(cases), evidence
