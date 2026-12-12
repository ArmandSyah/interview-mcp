"""Unit tests for run_tests orchestration with a fake Piston client."""

from __future__ import annotations

import json
import subprocess
import sys
from collections.abc import Callable
from unittest.mock import Mock

import pytest
from fastmcp.exceptions import ToolError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from server import main
from server.db import base, repo
from server.db.base import Base
from server.db.models import Event
from server.db.write_types import ProblemWrite
from server.db.write_types import TestCaseWrite as CaseWrite
from server.sandbox import bundled_python
from server.sandbox.client import ExecutionResult
from server.sandbox.result_models import PublicExampleResult

SAMPLE_PROBLEM: ProblemWrite = {
    "id": "0001-pair",
    "title": "Pair",
    "difficulty": "easy",
    "tags": [],
    "pattern_tags": [],
    "description_md": "Find a pair.",
    "examples": [],
    "constraints": [],
    "starter_code": {"python": "def pair_budget_match(prices, budget):\n    pass\n"},
    "test_cases": {
        "python": [
            {"input": [[1, 2, 3], 5], "expected": [1, 2]},
            {"input": [[1, 1], 2], "expected": [0, 1]},
        ]
    },
    "canonical_solution_md": "",
    "fallback_hints": [],
    "common_mistakes": [],
    "follow_up_questions": [],
    "suboptimal_solutions": [],
}


@pytest.fixture(autouse=True)
def in_memory_db(monkeypatch: pytest.MonkeyPatch) -> None:
    test_engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(test_engine)
    test_session_local = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)
    monkeypatch.setattr(base, "engine", test_engine)
    monkeypatch.setattr(base, "SessionLocal", test_session_local)
    monkeypatch.setattr(main, "_piston_client", None)


@pytest.fixture
def attempt_id() -> str:
    repo.upsert_problem(SAMPLE_PROBLEM)
    attempt = repo.create_attempt("0001-pair", "python")
    return attempt.id


def _install_fake_client(
    monkeypatch: pytest.MonkeyPatch,
    handler: Callable[[str], ExecutionResult],
) -> None:
    class FakeClient:
        def execute(
            self, *, language: str, version: str, code: str, **_: object
        ) -> ExecutionResult:
            assert language == "python"
            assert version == main.PYTHON_VERSION
            return handler(code)

    monkeypatch.setattr(main, "_piston_client", FakeClient())


def test_mixed_pass_and_fail(attempt_id: str, monkeypatch: pytest.MonkeyPatch) -> None:
    def handler(_code: str) -> ExecutionResult:
        return ExecutionResult(
            stdout="__INTERVIEW_MCP_RESULT__\n[1, 2]\n",
            stderr="",
            exit_code=0,
            timed_out=False,
            wall_time_ms=10,
        )

    _install_fake_client(monkeypatch, handler)

    result = main.run_tests(
        attempt_id,
        "def pair_budget_match(prices, budget): return [1, 2]",
    )

    assert result.tests_total == 2
    assert result.tests_passed == 1
    assert result.all_passed is False
    assert result.tests[0].passed is True
    assert result.tests[1].passed is False
    assert result.tests[1].actual == [1, 2]
    assert result.tests[1].expected == [0, 1]


def test_numeric_returns_do_not_substitute_for_boolean_results(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cases: list[CaseWrite] = [
        {"input": [0], "expected": False},
        {"input": [1], "expected": [True, False]},
        {"input": [2], "expected": {"enabled": True}},
        {"input": [3], "expected": 1},
        {"input": [4], "expected": [False, 1]},
    ]
    repo.upsert_problem({**SAMPLE_PROBLEM, "test_cases": {"python": cases}})
    attempt = repo.create_attempt(SAMPLE_PROBLEM["id"], "python")
    outputs = iter(["0", "[1, 0]", '{"enabled":1}', "true", "[false, 1.0]"])
    _install_fake_client(
        monkeypatch,
        lambda _: ExecutionResult(
            stdout="__INTERVIEW_MCP_RESULT__\n" + next(outputs),
            stderr="",
            exit_code=0,
            timed_out=False,
            wall_time_ms=1,
        ),
    )
    results = main.run_tests(attempt.id, "def probe(index): pass")
    assert [case.passed for case in results.tests] == [False, False, False, False, True], results


def test_wrapper_receives_user_code_and_test_input(
    attempt_id: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    captured_wrappers: list[str] = []

    def handler(code: str) -> ExecutionResult:
        captured_wrappers.append(code)
        return ExecutionResult(
            stdout="__INTERVIEW_MCP_RESULT__\n[1, 2]\n",
            stderr="",
            exit_code=0,
            timed_out=False,
            wall_time_ms=10,
        )

    _install_fake_client(monkeypatch, handler)

    main.run_tests(attempt_id, "def pair_budget_match(prices, budget): return [1, 2]")

    assert len(captured_wrappers) == 2
    assert "def pair_budget_match" in captured_wrappers[0]
    assert "[[1, 2, 3], 5]" in captured_wrappers[0]
    assert "[[1, 1], 2]" in captured_wrappers[1]


def test_missing_attempt_raises() -> None:
    with pytest.raises(ValueError, match="Attempt"):
        main.run_tests("missing", "def x(): pass")


def test_empty_code_raises(attempt_id: str) -> None:
    with pytest.raises(ValueError, match="code argument is empty"):
        main.run_tests(attempt_id, "")


@pytest.mark.parametrize("operation", [main.run_tests, main.submit_solution])
@pytest.mark.parametrize("completed_cases", [0, 1])
def test_unavailable_runner_aborts_without_recording_a_grade(
    attempt_id: str,
    monkeypatch: pytest.MonkeyPatch,
    operation: Callable[[str, str], object],
    completed_cases: int,
) -> None:
    calls = 0

    def handler(_code: str) -> ExecutionResult:
        nonlocal calls
        calls += 1
        return ExecutionResult(
            stdout="__INTERVIEW_MCP_RESULT__\n[1, 2]\n",
            stderr="",
            exit_code=0,
            timed_out=False,
            wall_time_ms=0,
            transport_error="piston unreachable" if calls > completed_cases else None,
        )

    _install_fake_client(monkeypatch, handler)
    with pytest.raises(ToolError, match=r"Code runner unavailable.*No score was saved"):
        operation(attempt_id, "def pair_budget_match(p, b): return [1, 2]")

    assert calls == completed_cases + 1
    with base.SessionLocal() as session:
        assert not session.scalars(
            select(Event).where(Event.kind.in_(["test_run", "submission"]))
        ).all()
    attempt = repo.get_attempt(attempt_id)
    assert attempt is not None and attempt.completed_at is None


@pytest.mark.parametrize("worker_code", [-6, 1])
def test_offline_worker_exit_preserves_previous_grade(
    attempt_id: str, monkeypatch: pytest.MonkeyPatch, worker_code: int
) -> None:
    # The worker can return a complete answer before the process fails on exit.
    response = json.dumps(["__INTERVIEW_MCP_RESULT__\n[1, 2]\n", "", 0]).encode()
    ok = subprocess.CompletedProcess(["worker"], 0, stdout=response)
    interrupted = subprocess.CompletedProcess(["worker"], worker_code, stdout=response)
    run = Mock(side_effect=[ok, ok, ok, interrupted])
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(subprocess, "run", run)
    code = "def pair_budget_match(p, b): return [1, 2]"

    previous = main.run_tests(attempt_id, code)
    assert (previous.tests_passed, previous.tests_total) == (1, 2)
    with pytest.raises(RuntimeError) as failure:
        main.submit_solution(attempt_id, code)
    assert str(failure.value) == (
        f"The Python runner stopped unexpectedly (exit code {worker_code}). "
        "No score was saved. Run tests again."
    )
    with base.SessionLocal() as session:
        events = session.scalars(select(Event).where(Event.attempt_id == attempt_id)).all()
    assert [(event.kind, event.payload) for event in events] == [
        ("test_run", {"tests_total": 2, "tests_passed": 1, "all_passed": False})
    ]
    attempt = repo.get_attempt(attempt_id)
    assert attempt is not None and attempt.completed_at is None


def test_offline_runner_cannot_launch(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(subprocess, "run", Mock(side_effect=PermissionError()))
    with pytest.raises(RuntimeError, match="could not start the Python runner"):
        bundled_python.execute("print(1)")


def test_timeout_surfaces_per_test(attempt_id: str, monkeypatch: pytest.MonkeyPatch) -> None:
    def handler(_code: str) -> ExecutionResult:
        return ExecutionResult(
            stdout="",
            stderr="",
            exit_code=-1,
            timed_out=True,
            wall_time_ms=5000,
        )

    _install_fake_client(monkeypatch, handler)

    result = main.run_tests(attempt_id, "def pair_budget_match(p, b): pass")

    assert all(test.passed is False for test in result.tests)
    assert all("timed out" in (test.error or "") for test in result.tests)


def test_parse_error_surfaces_per_test(attempt_id: str, monkeypatch: pytest.MonkeyPatch) -> None:
    def handler(_code: str) -> ExecutionResult:
        return ExecutionResult(
            stdout="no delimiter here",
            stderr="Traceback...",
            exit_code=1,
            timed_out=False,
            wall_time_ms=11,
        )

    _install_fake_client(monkeypatch, handler)

    result = main.run_tests(attempt_id, "def pair_budget_match(p, b): 1 / 0")

    assert result.tests[0].passed is False
    assert "delimiter not found" in (result.tests[0].error or "")
    assert result.tests[0].user_stderr == "Traceback..."


def test_event_recorded(attempt_id: str, monkeypatch: pytest.MonkeyPatch) -> None:
    def handler(_code: str) -> ExecutionResult:
        return ExecutionResult(
            stdout="__INTERVIEW_MCP_RESULT__\n[1, 2]\n",
            stderr="",
            exit_code=0,
            timed_out=False,
            wall_time_ms=10,
        )

    _install_fake_client(monkeypatch, handler)

    main.run_tests(attempt_id, "def pair_budget_match(p, b): return [1, 2]")

    with base.SessionLocal() as session:
        events = session.scalars(select(Event).where(Event.kind == "test_run")).all()

    assert len(events) == 1
    assert events[0].payload == {
        "tests_total": 2,
        "tests_passed": 1,
        "all_passed": False,
    }


def test_custom_case_preserves_grades_and_wide_values(
    attempt_id: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from server.desktop import run_custom_case

    def handler(program: str) -> ExecutionResult:
        assert "[[8, 9], 17]" in program
        return ExecutionResult(
            stdout="trace\n__INTERVIEW_MCP_RESULT__\n9007199254740993\n",
            stderr="",
            exit_code=0,
            timed_out=False,
            wall_time_ms=1,
        )

    _install_fake_client(monkeypatch, handler)
    result = run_custom_case(attempt_id, "def pair_budget_match(p,b): pass", "[[8,9],17]")
    assert result == {
        "output": "9007199254740993",
        "stdout": "trace\n",
        "line": None,
        "stderr": "",
        "error": None,
    }
    with base.SessionLocal() as session:
        assert not session.scalars(
            select(Event).where(Event.kind.in_(["test_run", "submission"]))
        ).all()


@pytest.mark.parametrize(
    "text",
    ["not json", "{}", "[1]", "[null,NaN]", " " * 100_001],
    ids=["invalid-json", "object", "missing-argument", "nonfinite-number", "over-100000-bytes"],
)
def test_custom_case_rejects_invalid_arguments(
    attempt_id: str, text: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from server.desktop import run_custom_case

    client = Mock()
    monkeypatch.setattr(main, "_piston_client", client)
    with pytest.raises(ValueError):
        run_custom_case(attempt_id, "def pair_budget_match(p,b): pass", text)
    client.execute.assert_not_called()


def test_share_only_current_public_examples(monkeypatch: pytest.MonkeyPatch) -> None:
    question: ProblemWrite = {
        **SAMPLE_PROBLEM,
        "starter_code": {"python": "def value(x: int) -> int:\n    pass"},
        "examples": [
            {"input": "x=2", "output": "4", "explanation": ""},
            {"input": "x=1", "output": "2", "explanation": ""},
        ],
        "test_cases": {
            "python": [
                {"input": [0], "expected": 0},
                {"input": [1], "expected": 2},
                {"input": [2], "expected": 4},
            ]
        },
    }
    monkeypatch.setattr(main, "PUBLIC_PROBLEMS", {question["id"]})
    repo.upsert_problem(question)
    attempt = repo.create_attempt(question["id"], "python")

    def run(second: str, first: str) -> PublicExampleResult | None:
        outputs = iter(['"private output"', second, first])
        _install_fake_client(
            monkeypatch,
            lambda _: ExecutionResult(
                stdout="__INTERVIEW_MCP_RESULT__\n" + next(outputs),
                stderr="",
                exit_code=0,
                timed_out=False,
                wall_time_ms=1,
            ),
        )
        return main.run_tests(attempt.id, "def value(x): pass").public_example

    failed = run("9007199254740993", "4")
    assert failed and failed.model_dump() == {
        "case_index": 1,
        "input": "x=1",
        "expected": "2",
        "actual": "9007199254740993",
        "outcome": "wrong_answer",
    }
    passed = run("2", "4")
    assert passed and passed.case_index == 0 and passed.actual == "4" and passed.outcome == "passed"
    both = run("3", "0")
    assert both and both.case_index == 0 and both.actual == "0"
    error = run("", "4")
    assert error and error.case_index == 1 and error.outcome == "execution_error"
    assert run(json.dumps("x" * 2048), "4") is None
    question["examples"].reverse()
    repo.upsert_problem(question)
    reordered = run("3", "4")
    assert reordered and reordered.case_index == 0 and reordered.input == "x=1"
    question["examples"][0]["output"] = "3"
    repo.upsert_problem(question)
    assert run("3", "4") is None
    question["examples"][0]["output"] = "2"
    repo.upsert_problem(question)
    monkeypatch.setattr(main, "PUBLIC_PROBLEMS", set())
    assert run("3", "4") is None
