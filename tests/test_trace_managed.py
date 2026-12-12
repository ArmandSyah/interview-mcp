"""Exercise fixed trace probes only in an opt-in local Piston guest."""

import os

import pytest

from server.sandbox.client import PistonClient
from server.sandbox.languages import PISTON_VERSIONS, build_program, signature_from_python
from server.sandbox.trace_managed import prelude, probe, suffix


@pytest.mark.parametrize("language", ["java", "csharp"])
def test_probe_guards_arguments(language: str) -> None:
    code = probe(language, 9, tuple(f"value{i}" for i in range(13)))
    assert "\n" not in code and code.startswith("if (") and code.endswith(";")
    assert code.index(")") < code.index("new ") < code.index("value11")
    assert "value12" not in code


@pytest.mark.skipif(
    os.getenv("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") != "1",
    reason="Requires a local Piston service with Java and Mono.",
)
@pytest.mark.parametrize("language", ["java", "csharp"])
@pytest.mark.parametrize("size", [1, 200])
def test_managed_trace(language: str, size: int) -> None:
    text, obj, method = (
        ("String", "Object", "String toString()")
        if language == "java"
        else ("string", "object", "override string ToString()")
    )
    # A counter in the fixed fixture detects argument evaluation after either limit.
    guarded = probe(language, 10, ("value",)).replace('"value", value', '"value", ++value')
    assert "++value" in guarded
    arrays = f'new {text}[]{{""}}, new {text}[]{{}}'
    draft = f"""
class Solution {{
    public {method} {{ throw null; }}
    public static long sample(long value) {{
        {text} label = "a\\tb\\n\\u03bb" + "{"z" * size}";
        {obj}[] items = new {obj}[]{{new int[]{{1, 2}}, null, new Solution(), {arrays}}};
        {probe(language, 6, ("value", "items"))}
        for (int i = 0; i < 199; i++) {{
            {probe(language, 8, ("label",))}
        }}
        for (int i = 0; i < 5; i++) {{ {guarded} }}
        return value;
    }}
}}
"""
    program = build_program(
        signature_from_python("def sample(value: int) -> int: pass"),
        language,
        prelude(language) + draft + suffix(language),
        [42],
    )
    piston = PistonClient("http://127.0.0.1:2000")
    try:
        result = piston.execute(language=language, version=PISTON_VERSIONS[language], code=program)
    finally:
        piston.close()
    assert result.exit_code == 0 and result.stdout.strip().endswith("42"), result
    out = result.stderr
    first = '\n__IW_STEP__6\tvalue=42\titems=[[1, 2], null, <object>, [""], []]\n'
    label = "a?b??" + ("z" if size == 1 else "z" * 152 + "...")
    step = f"\n__IW_STEP__8\tlabel={label}\n"
    stop = "\n__IW_TRUNCATED__\n"
    capacity = (20 * 1024 - len(first) - len(stop)) // len(step)
    assert out == first + step * min(199, capacity) + stop
