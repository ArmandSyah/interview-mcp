"""A TypeScript assertion can disappear across two or more source lines."""

import os

import pytest

from server.sandbox.client import PistonClient
from server.sandbox.diagnostics import source_line
from server.sandbox.languages import PISTON_VERSIONS
from tests.test_typescript_diagnostics import MESSAGE, program_for

ASSERTIONS = [
    "(a as\n            any).value",
    "(a as\n            {value: number}).value",
]


@pytest.mark.parametrize("expression", ASSERTIONS)
@pytest.mark.parametrize("assertion_first", [True, False])
def test_multiline_assertion_can_match_another_statement(
    expression: str, assertion_first: bool
) -> None:
    args = (expression, "a.value") if assertion_first else ("a.value", expression)
    draft, program = program_for(*args)
    # The excerpt alone cannot tell which return statement failed.
    actual = source_line("typescript", draft, program, MESSAGE)
    assert actual is None, ("probe(42)", draft, None, actual, MESSAGE)
    mapped = "/box/submission/file0.code.ts:5:18\n" + MESSAGE
    assert source_line("typescript", draft, program, mapped) == 5


def test_unrelated_multiline_assertion_does_not_hide_a_unique_return() -> None:
    draft, program = program_for("a.value", "(x as\n        number)")
    assert source_line("typescript", draft, program, MESSAGE) == 5


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") != "1",
    reason="Requires the local Piston TypeScript package.",
)
@pytest.mark.parametrize("expression", ASSERTIONS)
def test_local_piston_does_not_link_the_unexecuted_fallback(expression: str) -> None:
    draft, program = program_for(expression, "a.value")
    port = int(os.environ.get("INTERVIEW_TEST_PISTON_PORT", "2000"))
    piston = PistonClient(f"http://127.0.0.1:{port}", timeout_s=25)
    try:
        result = piston.execute(
            language="typescript", version=PISTON_VERSIONS["typescript"], code=program
        )
    finally:
        piston.close()
    expected = 5 if "file0.code.ts:5:" in result.stderr else None
    actual = source_line("typescript", draft, program, result.stderr)
    evidence = ("probe(42)", draft, expected, actual, result)
    assert result.exit_code == 1 and "TypeError" in result.stderr, evidence
    assert actual == expected, evidence
