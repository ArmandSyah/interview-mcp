"""Run fixed trace probes only in the local Piston guests."""

import os

import pytest

from server.sandbox.client import PistonClient
from server.sandbox.languages import PISTON_VERSIONS, build_program, signature_from_python
from server.sandbox.trace_script import prelude, probe, suffix


@pytest.mark.skipif(
    os.getenv("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") != "1",
    reason="Requires a local Piston service with Node, TypeScript and Go.",
)
@pytest.mark.parametrize("language", ["javascript", "typescript", "go"])
@pytest.mark.parametrize("length", [1, 200])
def test_trace_script(language: str, length: int) -> None:
    start = probe(language, 5, ("value", "items", "other"))
    step = probe(language, 7, ("label",))
    label = r"a\tb\nλ" + "z" * length
    if language == "go":
        draft = f"""
import "strconv"
type otherType struct{{}}
func (otherType) String() string {{ panic("called String") }}
func sample(value int) int {{
    items, other := [][]int{{{{1, 2}}}}, otherType{{}}
    label := "{label}" + strconv.Itoa(2)
    {start}
    for i := 0; i < 210; i++ {{ {step} }}
    return value
}}
"""
    else:
        draft = f"""
function sample(value) {{
    const items = [[1, 2], [""], []], other = [];
    Object.defineProperty(other, "0", {{get() {{ throw Error("called getter"); }} }});
    const label = "{label}2"
    {start}
    for (let i = 0; i < 210; i++) {{ {step} }}
    return value;
}}
"""
    code = build_program(
        signature_from_python("def sample(value: int) -> int: pass"),
        language,
        prelude(language) + draft + suffix(language),
        [42],
    )
    piston = PistonClient("http://127.0.0.1:2000", timeout_s=25)
    try:
        result = piston.execute(language=language, version=PISTON_VERSIONS[language], code=code)
    finally:
        piston.close()
    assert result.exit_code == 0 and result.stdout.strip().endswith("42"), result
    first = "\n__IW_STEP__5\tvalue=42\titems=[[1, 2]]\tother=<object>\n"
    if language != "go":
        first = first.replace("[[1, 2]]", '[[1, 2], [""], []]')
    value = "a?b??" + ("z2" if length == 1 else "z" * 152 + "...")
    record = f"\n__IW_STEP__7\tlabel={value}\n"
    stop = "\n__IW_TRUNCATED__\n"
    capacity = (20 * 1024 - len(first) - len(stop)) // len(record)
    assert result.stderr == first + record * min(199, capacity) + stop


def test_go_probe_checks_budget_before_passing_addresses() -> None:
    call = probe("go", 3, ("data", "i"))
    assert call == 'if __iwActive() { __iwStep(3, "data", &data, "i", &i) };'


@pytest.mark.skipif(
    os.getenv("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") != "1",
    reason="Requires a local Piston service with Go.",
)
def test_go_trace_large_array_and_empty_string() -> None:
    draft = f"""
func sample(value int) int {{
    data := [1 << 20]byte{{1, 2}}
    empty, blank := []string{{}}, []string{{""}}
    for i := 0; i < 100000; i++ {{
        {probe("go", 6, ("data", "empty", "blank"))}
    }}
    return value
}}
"""
    program = build_program(
        signature_from_python("def sample(value: int) -> int: pass"),
        "go",
        prelude("go") + draft + suffix("go"),
        [42],
    )
    piston = PistonClient("http://127.0.0.1:2000", timeout_s=25)
    try:
        result = piston.execute(language="go", version=PISTON_VERSIONS["go"], code=program)
    finally:
        piston.close()
    assert result.exit_code == 0 and result.stdout.strip().endswith("42"), result
    step = '\n__IW_STEP__6\tdata=[1, 2, 0, 0, 0, 0, ...]\tempty=[]\tblank=[""]\n'
    assert result.stderr == step * 200 + "\n__IW_TRUNCATED__\n"
