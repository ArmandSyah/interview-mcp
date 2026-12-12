"""Check local statement recording against the published starters and untrusted output."""

import json
from pathlib import Path

import pytest

from server.sandbox.languages import signature_from_python
from server.sandbox.statement_trace import instrument, read_steps
from server.sandbox.trace_points import TracePoint


def test_recording_preserves_entry_arguments_across_the_catalog():
    questions = Path(__file__).resolve().parents[1] / "site/practice/questions"
    paths = sorted(questions.glob("[0-9]*.json"))
    assert paths
    for path in paths:
        starters = json.loads(path.read_text(encoding="utf-8"))["starters"]
        signature = signature_from_python(starters["python"])
        expected = tuple(name for name, _ in signature.parameters)
        for language, code in starters.items():
            if language == "python":
                continue
            try:
                _, sites = instrument(language, code)
            except ValueError as error:
                pytest.fail(f"{path.name}, {language}: {error}")
            assert sites, (path.name, language, code)
            actual = tuple(name.removeprefix("@") for name in sites[0].names)
            assert actual == expected, (path.name, language, expected, actual)


def test_records_preserve_surrounding_diagnostics_and_values_with_equals():
    diagnostics, result = read_steps(
        "before\n__IW_STEP__2\t@base=a=b\n\r\n__IW_STEP__4\r\nafter\n__IW_TRUNCATED__\n",
        [TracePoint(1, 2, ("@base",)), TracePoint(2, 4, ())],
    )
    assert diagnostics == "beforeafter"
    assert result == {
        "steps": [
            {"line": 2, "locals": [{"name": "@base", "value": "a=b"}]},
            {"line": 4, "locals": []},
        ],
        "truncated": True,
    }


@pytest.mark.parametrize(
    "fields", ["3\tx=1", "2\ty=1", "2\tx=1\tx=2", "2\tx=\x1b", "2\tx=" + "x" * 161]
)
def test_invalid_records_remain_plain_stderr(fields):
    raw = f"\n__IW_STEP__{fields}\n"
    assert read_steps(raw, [TracePoint(1, 2, ("x",))]) == (raw, {"steps": [], "truncated": False})


@pytest.mark.parametrize("value", ["1", '"' * 160])
def test_record_limits_apply_even_if_the_draft_prints_extra_markers(value):
    raw = f"\n__IW_STEP__2\tx={value}\n"
    diagnostics, result = read_steps(raw * 201, [TracePoint(1, 2, ("x",))])
    assert diagnostics == ""
    assert result["truncated"]
    assert 0 < len(result["steps"]) <= 200
    assert len(json.dumps(result)) <= 24 * 1024
    if value == "1":
        assert len(result["steps"]) == 200
        assert read_steps(raw * 200, [TracePoint(1, 2, ("x",))])[1]["truncated"] is False
