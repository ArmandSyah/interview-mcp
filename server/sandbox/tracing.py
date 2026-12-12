"""Collect line events inside the Python guest and validate its untrusted trace."""

import json
from string import Template

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from server.sandbox.runner import _RESULT_DELIMITER

_TRACE_MARKER = "\n__INTERVIEW_MCP_TRACE__"
_MAX_BYTES = 24 * 1024
_MAX_STEPS = 200
_MAX_LOCALS = 12
_MAX_NAME = 80
_MAX_VALUE = 160


class _Local(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    name: str = Field(min_length=1, max_length=_MAX_NAME)
    value: str = Field(max_length=_MAX_VALUE)


class _Step(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    line: int = Field(ge=1)
    locals: list[_Local] = Field(max_length=_MAX_LOCALS)


class _Trace(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    steps: list[_Step] = Field(max_length=_MAX_STEPS)
    truncated: bool


def _line_count(code: str) -> int:
    return code.count("\n") + code.count("\r") - code.count("\r\n") + 1


def split_trace(stdout: str, code: str) -> tuple[str, dict[str, object]]:
    """Remove the final trace record without treating guest output as trusted data."""
    output, marker, raw = stdout.rpartition(_TRACE_MARKER)
    missing = {"steps": [], "truncated": True}
    if not marker:
        return stdout, missing
    if len(raw) > _MAX_BYTES + 2:
        return output, missing
    try:
        trace = _Trace.model_validate_json(raw)
    except ValidationError:
        return output, missing
    data = trace.model_dump()
    line_count = _line_count(code)
    if any(step.line > line_count for step in trace.steps) or len(json.dumps(data)) > _MAX_BYTES:
        return output, missing
    return output, data


# Append the driver after the exact draft. Only the sandbox executes this code.
# Exact built-in types prevent a preview from calling a draft's __repr__ or __iter__.
_DRIVER = Template(r"""

def _interview_mcp_run(target, inputs):
    import builtins as b
    import json
    import sys
    from itertools import islice

    steps = []
    truncated = False
    remaining = $max_bytes - b.len(json.dumps({"steps": [], "truncated": False}))

    def clip(text, size):
        nonlocal truncated
        if b.len(text) <= size:
            return text
        truncated = True
        return text[:size - 1] + "…"

    def preview(value, depth=0):
        nonlocal truncated
        kind = b.type(value)
        if kind is b.str:
            return clip(b.repr(clip(value, $max_value)), $max_value)
        if kind is b.int and value.bit_length() > 520:
            truncated = True
            return "<large integer…>"
        if value is None or kind is b.int or kind is b.bool or kind is b.float:
            return b.repr(value)
        if kind is b.list or kind is b.tuple or kind is b.dict or kind is b.set:
            if depth >= 2:
                truncated = True
                return "…"
            if kind is b.dict:
                entries = [preview(k, depth+1) + ": " + preview(v, depth+1)
                           for k, v in islice(value.items(), 6)]
            else:
                entries = [preview(item, depth+1) for item in islice(value, 6)]
            if b.len(value) > 6:
                truncated = True
                entries.append("…")
            if kind is b.set and not entries:
                return "set()"
            if kind is b.tuple and b.len(value) == 1:
                entries[0] += ","
            pair = "[]" if kind is b.list else "()" if kind is b.tuple else "{}"
            return clip(pair[0] + ", ".join(entries) + pair[1], $max_value)
        return "<object>"

    def record(frame, event, arg):
        nonlocal remaining, truncated
        if frame.f_code.co_filename != record.__code__.co_filename:
            return None
        if event != "line":
            return record
        if not 1 <= frame.f_lineno <= $line_count:
            return None
        if b.len(steps) >= $max_steps:
            truncated = True
            sys.settrace(None)
            return None
        values = []
        for name, value in frame.f_locals.items():
            if b.type(name) is not b.str or not name.isidentifier():
                continue
            if b.len(values) >= $max_locals:
                truncated = True
                break
            values.append({"name": clip(name, $max_name), "value": preview(value)})
        step = {"line": frame.f_lineno, "locals": values}
        remaining -= b.len(json.dumps(step)) + 2
        if remaining < 0:
            truncated = True
            sys.settrace(None)
            return None
        steps.append(step)
        return record

    sys.settrace(record)
    try:
        result = target(*inputs)
        b.print($result_marker)
        b.print(json.dumps(result))
    finally:
        sys.settrace(None)
        b.print($trace_marker + json.dumps({"steps": steps, "truncated": truncated}))

import json as _interview_mcp_json
_interview_mcp_run($function, _interview_mcp_json.loads($inputs))
""")


def build_trace_wrapper(user_code: str, function_name: str, test_input: list[object]) -> str:
    """Trace only the function call and its nested calls in the visible draft."""
    return user_code + _DRIVER.substitute(
        max_bytes=_MAX_BYTES,
        max_steps=_MAX_STEPS,
        max_locals=_MAX_LOCALS,
        max_name=_MAX_NAME,
        max_value=_MAX_VALUE,
        line_count=_line_count(user_code),
        result_marker=repr(_RESULT_DELIMITER),
        trace_marker=repr(_TRACE_MARKER),
        function=function_name,
        inputs=repr(json.dumps(test_input)),
    )
