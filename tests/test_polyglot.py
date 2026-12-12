"""Public language contracts, with optional local compilers for trusted fixture code only."""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from server import main
from server.db import base, repo
from server.db.content import ProblemContent
from server.sandbox.languages import (
    EXTENSIONS,
    batch_program_parts,
    build_starter,
    compose_program,
    signature_from_python,
)

PUBLIC = sorted((Path(__file__).resolve().parents[1] / "problems/examples").glob("*.json"))


@pytest.mark.parametrize(
    "number, expected",
    [
        ("0093", 3**34),  # 34 copies of 3
        ("0178", 1 + 2**53),  # 1 followed by a 1 inside 53 bracket pairs
        ("0212", 2**53 + 1),  # base 0, growth 1, target 2**53 + 1
        ("0213", 5001**2 * 499_999_999),  # 5,001 double loads, then 5,001 empty buckets
        ("0283", 99_999**2 * 999_999_999),  # Move a full half to the other side.
        ("0345", 10**18 + 1),  # Both schedules fire at every integer, endpoints included.
    ],
)
def test_exact_integer_result_contract(number: str, expected: int):
    root = PUBLIC[0].parents[1] / "catalog"
    problem = json.loads(next(root.glob(f"{number}-*.json")).read_text())
    signature = signature_from_python(problem["starter_code"]["python"])
    assert int(float(expected)) != expected
    starter = build_starter(signature, "typescript")
    assert "): number | bigint" in starter, (problem["id"], expected, starter)
    for language in ["javascript", "typescript"]:
        before, driver = batch_program_parts(
            signature, language, [problem["test_cases"]["python"][0]["input"]]
        )
        if language == "typescript":
            assert before.startswith('/// <reference lib="es2020" />'), (problem["id"], before)
        assert "result.toString()" in driver, (problem["id"], language, expected, driver)
    if expected > 2**63 - 1:
        for language, typename in [
            ("cpp", "__int128"),
            ("java", "java.math.BigInteger"),
            ("rust", "i128"),
            ("go", "*big.Int"),
            ("csharp", "decimal"),
        ]:
            starter = build_starter(signature, language)
            assert typename in starter, (problem["id"], language, expected, starter)


def test_typescript_passes_large_arguments_without_bigint_literal_syntax():
    root = PUBLIC[0].parents[1] / "catalog"
    problem = json.loads((root / "0212-replica-threshold-day.json").read_text())
    signature = signature_from_python(problem["starter_code"]["python"])
    args = [[0], [1], 2**53 + 1, 1]
    before, driver = batch_program_parts(signature, "typescript", [args])
    assert 'lib="es2020"' in before
    assert 'BigInt("9007199254740993")' in driver, (signature.name, args, driver)
    assert "9007199254740993n" not in driver


def test_start_each_language_and_keep_earlier_attempts(tmp_path, monkeypatch):
    engine = create_engine("sqlite:///:memory:")
    base.Base.metadata.create_all(engine)
    monkeypatch.setattr(base, "SessionLocal", sessionmaker(bind=engine))
    monkeypatch.setenv("INTERVIEW_MCP_MODE", "remote")
    monkeypatch.chdir(tmp_path)
    # In 0063 the first grading case has empty arrays but Example 1 has three events.
    root = PUBLIC[0].parents[2]
    for path in [*PUBLIC, root / "problems/catalog/0063-refresh-queue-order.json"]:
        web = json.loads((root / "site/practice/questions" / path.name).read_text())
        raw = json.loads(path.read_text())
        repo.upsert_problem(ProblemContent.model_validate(raw).model_dump())
        assert main.list_problems()[-1].languages == list(EXTENSIONS)
        attempts = {}
        for language, extension in EXTENSIONS.items():
            started = main.start_problem(raw["id"], language)
            artifact = started.files_to_create[0]
            assert artifact.relative_path == f"{raw['id']}/solution.{extension}"
            assert artifact.language == language
            assert artifact.contents.endswith(web["starters"][language]), (path.stem, language)
            attempts[language] = started.attempt_id
        assert len(set(attempts.values())) == 8
        assert {lang: repo.get_attempt(key).language for lang, key in attempts.items()} == {
            lang: lang for lang in EXTENSIONS
        }


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_NATIVE_LANGUAGES") != "1",
    reason="Requires eight local compiler runtimes. Runs only checked-in fixture bodies.",
)
@pytest.mark.parametrize("language", EXTENSIONS)
@pytest.mark.parametrize("path", PUBLIC, ids=lambda path: path.stem)
def test_native_arguments_and_results(language: str, path: Path, tmp_path: Path) -> None:
    problem = json.loads(path.read_text())
    signature = signature_from_python(problem["starter_code"]["python"])
    cases = problem["test_cases"]["python"]
    first_input = cases[0]["input"]
    starter = build_starter(signature, language, first_input, cases[0]["expected"])
    # These deliberately simple fixture functions echo part of the input. They do not solve it.
    index = PUBLIC.index(path)
    if index == 0:
        expression, expected = "target", [args["input"][3] for args in cases]
    elif index == 1:
        expression, expected = "max_per_category", [args["input"][1] for args in cases]
    elif index == 2:
        expression = "signals[0]"
        if language == "rust":
            expression += ".clone()"
        cases = [case for case in cases if case["input"][0]]
        expected = [args["input"][0][0] for args in cases]
    elif index == 3:
        expression = "inspections[0][0]"
        cases = [case for case in cases if case["input"][0]]
        expected = [args["input"][0][0][0] for args in cases]
    else:
        expression, expected = "holds", [args["input"][0] for args in cases]
    placeholder = {
        "python": r"(?m)^    pass$",
        "cpp": r'throw std::logic_error\("[^"]*"\);',
        "csharp": r"throw new System.NotImplementedException\(\);",
        "java": r"throw new UnsupportedOperationException\(\);",
        "rust": r"todo!\(\)",
        "go": r'panic\("[^"]*"\)',
        "javascript": r'throw new Error\("[^"]*"\);',
        "typescript": r'throw new Error\("[^"]*"\);',
    }
    statement = "return " + expression
    if language == "python":
        statement = "    " + statement
    elif language != "go":
        statement += ";"
    user, count = re.subn(placeholder[language], statement, starter)
    assert count == 1, (starter, language, expression)
    before, after = batch_program_parts(signature, language, [case["input"] for case in cases])
    source = compose_program(language, before, user, after)
    lines = _run_native(language, source, tmp_path)
    assert lines[::2] == ["__INTERVIEW_MCP_RESULT__"] * len(cases)
    assert [json.loads(line) for line in lines[1::2]] == expected, (
        language,
        signature.name,
        [case["input"] for case in cases],
        expected,
        lines,
    )


def _run_native(language: str, source: str, tmp_path: Path) -> list[str]:
    filename = ("Main" if language == "java" else "solution") + "." + EXTENSIONS[language]
    (tmp_path / filename).write_text(source, encoding="utf-8")
    commands = {
        "python": [["python3", filename]],
        "cpp": [["g++", filename, "-o", "solver"], ["./solver"]],
        "go": [["go", "run", filename]],
        "java": [["java", filename]],
        "csharp": [["mcs", filename], ["mono", "solution.exe"]],
        "rust": [["rustc", filename, "-o", "solver"], ["./solver"]],
        "javascript": [["node", filename]],
        "typescript": [
            ["tsc", "--skipLibCheck", "--target", "es2020", filename],
            ["node", "solution.js"],
        ],
    }
    for args in commands[language]:
        result = subprocess.run(args, cwd=tmp_path, capture_output=True, text=True, timeout=90)
        assert result.returncode == 0, (language, args, result.stderr, result.stdout)
    return result.stdout.splitlines()


@pytest.mark.parametrize("language", EXTENSIONS)
def test_mcp_routes_run_and_submit_to_the_saved_language(tmp_path, monkeypatch, language):
    import httpx

    from server.sandbox.client import PistonClient
    from server.sandbox.languages import PISTON_VERSIONS

    engine = create_engine("sqlite:///:memory:")
    base.Base.metadata.create_all(engine)
    monkeypatch.setattr(base, "SessionLocal", sessionmaker(bind=engine))
    monkeypatch.setenv("INTERVIEW_MCP_MODE", "remote")
    monkeypatch.setenv("LLM_PROVIDER", "fallback")
    monkeypatch.chdir(tmp_path)
    raw = json.loads(PUBLIC[0].read_text())
    raw["test_cases"]["python"] = [raw["test_cases"]["python"][0]]
    repo.upsert_problem(ProblemContent.model_validate(raw).model_dump())
    started = main.start_problem(raw["id"], language)
    code = started.files_to_create[0].contents
    calls = []

    def handle(request):
        payload = json.loads(request.content)
        assert payload["language"] == language
        assert payload["version"] == PISTON_VERSIONS.get(language, main.PYTHON_VERSION)
        assert "fewest_conveyor_steps" in payload["files"][0]["content"]
        calls.append(payload)
        return httpx.Response(
            200,
            json={
                "run": {
                    "code": 0,
                    "stdout": "__INTERVIEW_MCP_RESULT__\n3\n",
                    "stderr": "",
                }
            },
        )

    client = PistonClient(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(main, "_piston_client", client)
    try:
        tested = main.run_tests(started.attempt_id, code)
        assert tested.all_passed and tested.tests[0].actual == 3
        assert main.submit_solution(started.attempt_id, code).completed
        assert len(calls) == 2
        assert repo.get_attempt(started.attempt_id).status == "completed"
    finally:
        client.close()


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_NATIVE_LANGUAGES") != "1",
    reason="Requires the local compiler runtimes.",
)
@pytest.mark.parametrize("language", EXTENSIONS)
@pytest.mark.parametrize(
    ("kind", "cases"),
    [
        ("list[int | None]", [[[1, None, -4]], [[]]]),
        ("list[str]", [[['say "hi"', "a\nb", "tab\t", "\\", "nul\0", "café"]]]),
        ("list[bool]", [[[True, False, False]], [[]]]),
    ],
)
def test_native_echo_round_trip(language: str, kind: str, cases: list, tmp_path: Path) -> None:
    signature = signature_from_python(f"def echo(values: {kind}) -> {kind}:\n    pass\n")
    starter = build_starter(signature, language)
    body = {
        "python": ("    pass", "    return values"),
        "rust": ("todo!()", "values"),
        "go": ('panic("Implement this function")', "return values"),
        "cpp": ('throw std::logic_error("Implement this function");', "return values;"),
        "java": ("throw new UnsupportedOperationException();", "return values;"),
        "csharp": ("throw new System.NotImplementedException();", "return values;"),
        "javascript": ('throw new Error("Implement this function");', "return values;"),
        "typescript": ('throw new Error("Implement this function");', "return values;"),
    }
    placeholder, replacement = body[language]
    assert starter.count(placeholder) == 1
    before, after = batch_program_parts(signature, language, cases)
    program = compose_program(language, before, starter.replace(placeholder, replacement), after)
    lines = _run_native(language, program, tmp_path)
    actual = [json.loads(line) for line in lines[1::2]]
    expected = [args[0] for args in cases]
    assert actual == expected, (language, "echo", cases, expected, actual)


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_NATIVE_LANGUAGES") != "1",
    reason="Requires the local compiler runtimes.",
)
@pytest.mark.parametrize("language", EXTENSIONS)
@pytest.mark.parametrize(
    ("question", "args", "units"),
    [
        ("0338-balanced-packet-split-cost", [[999_999_999] * 11, 0], 11),
        ("0344-weighted-completion-order", [[999_999_999] * 4, [999_999_999] * 4], 10),
    ],
)
def test_native_exact_wide_cost(
    language: str, question: str, args: list, units: int, tmp_path: Path
) -> None:
    # With zero splits each packet retains its size. Equal tasks finish at times d, 2d, 3d, 4d.
    expected = units * 999_999_999**2
    assert expected > 2**63
    problem = json.loads((PUBLIC[0].parents[1] / "catalog" / f"{question}.json").read_text())
    signature = signature_from_python(problem["starter_code"]["python"])
    code = build_starter(signature, language)
    statement = {
        "python": ("    pass", f"    return {expected}"),
        "rust": ("todo!()", f"{expected}i128"),
        "go": (
            'panic("Implement this function")',
            f'value, ok := new(big.Int).SetString("{expected}", 10)\n'
            '    if !ok { panic("invalid integer") }\n    return value',
        ),
        "cpp": (
            'throw std::logic_error("Implement this function");',
            f"return static_cast<__int128>({units}) * 999999999 * 999999999;",
        ),
        "java": (
            "throw new UnsupportedOperationException();",
            f'return new java.math.BigInteger("{expected}");',
        ),
        "csharp": ("throw new System.NotImplementedException();", f"return {expected}m;"),
        "javascript": ('throw new Error("Implement this function");', f"return {expected}n;"),
        "typescript": ('throw new Error("Implement this function");', f"return {expected}n;"),
    }
    placeholder, replacement = statement[language]
    assert code.count(placeholder) == 1
    before, after = batch_program_parts(signature, language, [args])
    program = compose_program(language, before, code.replace(placeholder, replacement), after)
    lines = _run_native(language, program, tmp_path)
    actual = json.loads(lines[1])
    assert type(actual) is int and actual == expected, (
        language,
        signature.name,
        args,
        expected,
        actual,
    )


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_NATIVE_LANGUAGES") != "1",
    reason="Requires local JavaScript and TypeScript runtimes.",
)
@pytest.mark.parametrize("language", ["javascript", "typescript"])
def test_mixed_high_and_low_mask_bits_survive_native_call(language: str, tmp_path: Path) -> None:
    root = Path(__file__).resolve().parents[1]
    question = json.loads(
        (root / "problems/catalog/0328-reachable-toggle-signatures.json").read_text()
    )
    signature = signature_from_python(question["starter_code"]["python"])
    arguments = [[2**59, 2**59 + 1], 60]
    starter = build_starter(signature, language)
    code = starter.replace(
        'throw new Error("Implement this function");', "return masks[1] - masks[0];"
    )
    before, after = batch_program_parts(signature, language, [arguments])
    observed = _run_native(language, compose_program(language, before, code, after), tmp_path)
    assert observed == ["__INTERVIEW_MCP_RESULT__", "1"], (
        language,
        signature.name,
        arguments,
        observed,
    )
