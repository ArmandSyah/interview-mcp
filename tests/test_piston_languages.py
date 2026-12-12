"""Opt-in execution of a public coding exercise against a real loopback Piston service."""

import json
import os
from contextlib import nullcontext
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
RETURN_CAP = json.loads(
    (Path(__file__).parent / "fixtures/piston-return-cap.json").read_text(encoding="utf-8")
)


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


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") != "1",
    reason="Requires the local Piston container. This checks the harness, not VM isolation.",
)
@pytest.mark.parametrize("language", EXTENSIONS)
def test_workbench_runner_against_piston(asyncio_wakeup, language, monkeypatch):
    """Run real public cases with the same drivers as the hosted judge and example API."""
    from starlette.testclient import TestClient

    from server.sandbox.client import PistonClient
    from server.sandbox.languages import build_program, signature_from_python
    from server.sandbox.runner import parse_result
    from services.code_judge import examples, worker

    piston = PistonClient("http://127.0.0.1:2000", timeout_s=25)

    def execute(lang, program):
        result = piston.execute(
            language=lang, version=PISTON_VERSIONS.get(lang, main.PYTHON_VERSION), code=program
        )
        assert not result.transport_error and not result.exit_code, (lang, result)
        stdout, actual, error = parse_result(result.stdout)
        assert error is None, (lang, result)
        return {"actual": actual, "user_stdout": stdout}

    try:
        probe = signature_from_python("def probe(x: int) -> int: pass")
        assert (
            execute(language, build_program(probe, language, worker.PROBES[language], [42]))[
                "actual"
            ]
            == 42
        )
        monkeypatch.setattr(examples, "admission", lambda *_: nullcontext())
        monkeypatch.setattr(examples, "run_program", execute)
        monkeypatch.setattr(worker, "run_program", execute)
        question = PROBLEM.stem
        published = json.loads((examples.QUESTIONS / (question + ".json")).read_text())
        code = published["starters"][language].replace(*RETURN_CAP[language])
        assert code != published["starters"][language]
        monkeypatch.setenv("IWB_EXAMPLES_TOKEN", "a" * 64)
        client = TestClient(
            examples.app, headers={"Authorization": "Bearer fixture", "X-IWB-Examples": "a" * 64}
        )
        body = {"questionId": question, "language": language, "code": code}
        public = client.post("/api/examples", json=body)
        assert public.status_code == 200, public.text
        inputs = [case["input"] for case in published["cases"]]
        actual = [case["actual"] for case in public.json()["cases"]]
        assert actual == [args[1] for args in inputs], (language, inputs, actual)
        custom = client.post("/api/examples", json={**body, "customInput": [inputs[0][0], 9]})
        assert custom.json()["cases"][0]["actual"] == 9, custom.text
        job = {
            "language": language,
            "starter": published["starters"]["python"],
            "cases": json.loads(PROBLEM.read_text())["test_cases"]["python"],
            "examples": published["cases"],
        }
        grade = worker.grade(job, code, lambda _: True)
        assert grade and [item["actual"] for item in grade["cases"]] == actual
        assert grade["total"] == len(job["cases"])
        assert grade["passed"] == sum(case["input"][1] == case["expected"] for case in job["cases"])
    finally:
        piston.close()


_INVALID = {
    "python": "return +",
    "cpp": "return not_declared;",
    "go": "return not_declared",
    "java": "return not_declared;",
    "csharp": "return not_declared;",
    "rust": "not_declared",
    "javascript": "return );",
    "typescript": "return not_declared;",
}


def test_runtime_frames_exclude_quoted_locations() -> None:
    from server.sandbox.diagnostics import source_line

    code = "\n\nfirst\nsecond"
    wrapper = code.strip() + "\ndriver"
    frame = "   at Solution.Check() in /box/submission/file0.code.cs:line 2"
    assert source_line("csharp", code, wrapper, frame) == 4
    assert source_line("csharp", code, wrapper, frame.replace("file0.code.cs", "Other.cs")) is None
    assert source_line("csharp", code, wrapper, frame.replace("line 2", "line 3")) is None
    quoted = "System.InvalidOperationException: /box/submission/file0.code.cs:line 2"
    assert source_line("csharp", code, wrapper, quoted) is None
    no_symbols = "  at Program.Main () [0x00002] in <b1db4d49dd5a48409a4f414e74537d1e>:0"
    exception = f"Unhandled Exception:\n{quoted}\n{frame}\n{no_symbols}"
    assert source_line("csharp", code, wrapper, exception) is None
    assert source_line("csharp", code, wrapper, exception.removesuffix(no_symbols)) is None
    assert source_line("csharp", code, wrapper, frame + "\n" + exception) == 4
    debug = (
        "Unhandled Exception:\nSystem.Exception: invalid value\n"
        "  at Solution.Check () [0x00002] in /tmp/solution.cs:2\n"
        "  at Program.Main () [0x00002] in /tmp/solution.cs:3"
    )
    assert source_line("csharp", code, wrapper, debug) == 4
    cpp = (
        "terminate called after throwing an instance of 'std::logic_error'\n"
        "  what():  invalid value\nfile0.code.cpp:1: bad value"
    )
    assert source_line("cpp", code, wrapper, cpp) is None
    trace = "solution.cpp:2: program terminated\n"
    assert source_line("cpp", code, wrapper, trace + cpp) == 4


# The assertion reports its caller using the compiler's location attributes.
_CSHARP_CHECK = """
static class Guard {
    public static void Check(bool valid,
        [System.Runtime.CompilerServices.CallerMemberName] string caller = "",
        [System.Runtime.CompilerServices.CallerFilePath] string file = "",
        [System.Runtime.CompilerServices.CallerLineNumber] int line = 0) {
        if (valid) return;
        System.Console.Error.WriteLine($"   at Solution.{caller}() in {file}:line {line}");
        throw new System.InvalidOperationException("invalid maximum");
    }
}
"""


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") != "1",
    reason="Requires the local Piston container with all eight runtimes.",
)
@pytest.mark.parametrize(
    ("failure", "language"),
    [(failure, language) for failure in ("compile", "runtime") for language in EXTENSIONS]
    + [(failure, language) for failure in ("assert", "quoted") for language in ("cpp", "csharp")],
)
def test_desktop_diagnostic_location(language, failure, monkeypatch, tmp_path):
    """Run fixed, failing drafts through the desktop custom input path."""
    from server.desktop import run_custom_case
    from server.sandbox.client import PistonClient

    engine = create_engine("sqlite:///:memory:")
    base.Base.metadata.create_all(engine)
    monkeypatch.setattr(base, "SessionLocal", sessionmaker(bind=engine))
    monkeypatch.setenv("INTERVIEW_MCP_MODE", "remote")
    monkeypatch.chdir(tmp_path)
    problem = ProblemContent.model_validate_json(PROBLEM.read_bytes())
    repo.upsert_problem(problem.model_dump())
    attempt = main.start_problem(problem.id, language)
    draft = "\n\n" + attempt.files_to_create[0].contents
    token = RETURN_CAP[language][0].strip()
    assert draft.count(token) == 1
    statement = token
    if failure == "compile":
        statement = _INVALID[language]
    elif failure == "assert" and language == "cpp":
        draft = "#include <cassert>\n" + draft
        statement = "assert(max_per_category < 0); return 0;"
    elif failure == "assert" and language == "csharp":
        draft += _CSHARP_CHECK
        statement = "Guard.Check(max_per_category < 0); return 0;"
    elif failure == "quoted" and language == "cpp":
        statement = r'throw std::logic_error("invalid value\nfile0.code.cpp:1: bad value");'
    elif failure == "quoted" and language == "csharp":
        statement = (
            r'throw new System.Exception("invalid value\n'
            r'   at Solution.Check() in /box/submission/file0.code.cs:line 2");'
        )
    elif language == "python":
        statement = 'raise ValueError("test error")'
    expected = draft[: draft.index(token)].count("\n") + 1
    draft = draft.replace(token, statement)
    # The default GCC and Mono packages omit locations for uncaught exceptions.
    if failure in {"runtime", "quoted"} and language in {"cpp", "csharp"}:
        expected = None
    port = int(os.environ.get("INTERVIEW_TEST_PISTON_PORT", "2000"))
    piston = PistonClient(f"http://127.0.0.1:{port}", timeout_s=25)
    monkeypatch.setattr(main, "_piston_client", piston)
    args = json.dumps(problem.test_cases["python"][0].input)
    try:
        result = run_custom_case(attempt.attempt_id, draft, args)
    finally:
        piston.close()
        engine.dispose()
    evidence = (language, failure, draft, args, expected, result)
    assert result["error"] and result["stderr"], evidence
    assert result["line"] == expected, evidence
    print(language, failure, "draft line", result["line"], str(result["stderr"])[:240])
