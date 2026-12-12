"""Piston TypeScript runtime excerpts after the compiler removes type annotations."""

import os

import pytest

from server.sandbox.client import PistonClient
from server.sandbox.diagnostics import source_line
from server.sandbox.languages import PISTON_VERSIONS, build_program, signature_from_python

MESSAGE = """/box/submission/file0.code.js:4
        return a.value;
                 ^

TypeError: Cannot read properties of null (reading 'value')
    at probe (/box/submission/file0.code.js:4:18)
    at Object.<anonymous> (/box/submission/file0.code.js:9:18)
"""


def program_for(expression: str, fallback: str) -> tuple[str, str]:
    draft = f"""type Empty = string;
function probe(x: number): number {{
    let a: any = JSON.parse("null");
    if (x === 42) {{
        return {expression};
    }}
    return {fallback};
}}"""
    signature = signature_from_python("def probe(x: int) -> int: pass")
    return draft, build_program(signature, "typescript", draft, [42])


@pytest.mark.parametrize(
    "expression", ["a.value", "a!.value", "(a as any).value", "(<any>a).value"]
)
def test_erased_assertion_does_not_link_the_other_return(expression: str) -> None:
    draft, program = program_for(expression, "a.value")
    assert source_line("typescript", draft, program, MESSAGE) is None
    # A real TypeScript source map disambiguates repeated statements.
    mapped = "/box/submission/file0.code.ts:5:18\n" + MESSAGE
    assert source_line("typescript", draft, program, mapped) == 5


def test_unique_statement_with_an_unrelated_fallback() -> None:
    draft, program = program_for("a.value", "0")
    assert source_line("typescript", draft, program, MESSAGE) == 5


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") != "1",
    reason="Requires the local Piston TypeScript package.",
)
@pytest.mark.parametrize("expression", ["a!.value", "(a as any).value"])
def test_piston_erased_assertion_location(expression: str) -> None:
    draft, program = program_for(expression, "a.value")
    port = int(os.environ.get("INTERVIEW_TEST_PISTON_PORT", "2000"))
    piston = PistonClient(f"http://127.0.0.1:{port}", timeout_s=25)
    try:
        result = piston.execute(
            language="typescript", version=PISTON_VERSIONS["typescript"], code=program
        )
    finally:
        piston.close()
    actual = source_line("typescript", draft, program, result.stderr)
    expected = 5 if "file0.code.ts:5:" in result.stderr else None
    evidence = ("probe(42)", draft, expected, actual, result)
    assert result.exit_code == 1 and "TypeError" in result.stderr, evidence
    assert actual == expected, evidence


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") != "1",
    reason="Requires the local Piston TypeScript package.",
)
@pytest.mark.parametrize(
    ("argument", "prefix", "expected"),
    [
        (42, "", 7),
        (0, "", 9),
        # tsc removes this enum but transpileModule keeps it. The map would be wrong.
        (42, "const enum Flag { first = 42 }\n", None),
    ],
)
def test_local_source_map_distinguishes_identical_js_statements(
    argument: int, prefix: str, expected: int | None
) -> None:
    draft, _ = program_for("(a as any).value", "a.value")
    draft = prefix + draft
    signature = signature_from_python("def probe(x: int) -> int: pass")
    program = build_program(signature, "typescript", draft, [argument])
    port = int(os.environ.get("INTERVIEW_TEST_PISTON_PORT", "2000"))
    piston = PistonClient(f"http://127.0.0.1:{port}", timeout_s=25)
    try:
        result = piston.execute(
            language="typescript",
            version=PISTON_VERSIONS["typescript"],
            code=program,
            typescript_source_map=True,
        )
    finally:
        piston.close()
    draft = "\n\n" + draft
    actual = source_line("typescript", draft, program, result.stderr)
    evidence = (f"probe({argument})", draft, expected, actual, result)
    assert ("file0.code.ts:" in result.stderr) == (expected is not None), evidence
    assert result.exit_code == 1 and "TypeError" in result.stderr, evidence
    assert actual == expected, evidence
