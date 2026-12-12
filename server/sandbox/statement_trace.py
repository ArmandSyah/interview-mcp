"""Insert local recording calls at statement boundaries, then read the guest's previews."""

import json
import re

from server.sandbox import trace_managed, trace_native, trace_script
from server.sandbox.trace_points import TracePoint, points
from server.sandbox.tracing import _MAX_BYTES, _MAX_LOCALS, _MAX_NAME, _MAX_STEPS, _MAX_VALUE

_DRIVERS = {
    "cpp": trace_native,
    "rust": trace_native,
    "go": trace_script,
    "javascript": trace_script,
    "typescript": trace_script,
    "java": trace_managed,
    "csharp": trace_managed,
}
_RECORD = re.compile(r"\r?\n__IW_(?:TRUNCATED__|STEP__([0-9]{1,6})([^\r\n]*))\r?\n")


def instrument(language: str, code: str) -> tuple[str, list[TracePoint]]:
    """Preserve the user's file declarations and insert probes before selected statements."""
    driver = _DRIVERS[language]
    sites = points(language, code)
    source = code.encode()
    offset = 0
    parts = [driver.prelude(language)]
    identifier = r"@?[A-Za-z_]\w*" if language == "csharp" else r"[A-Za-z_$][\w$]*"
    for site in sites:
        if len(site.names) > _MAX_LOCALS or any(
            not re.fullmatch(identifier, name, re.ASCII) or len(name) > _MAX_NAME
            for name in site.names
        ):
            raise ValueError("Cannot record a variable in this draft.")
        parts.append(source[offset : site.offset].decode())
        parts.append(driver.probe(language, site.line, site.names))
        offset = site.offset
    parts.extend([source[offset:].decode(), "\n", driver.suffix(language)])
    return "".join(parts), sites


def read_steps(stderr: str, sites: list[TracePoint]) -> tuple[str, dict[str, object]]:
    """Accept only known locations and variables. A draft can print its own markers."""
    allowed = {(site.line, site.names) for site in sites}
    steps: list[dict[str, object]] = []
    truncated = False
    remaining = _MAX_BYTES - 40

    def extract(match: re.Match[str]) -> str:
        nonlocal remaining, truncated
        if match[1] is None or len(steps) >= _MAX_STEPS or remaining <= 0:
            truncated = True
            return ""
        line = int(match[1])
        fields = match[2].split("\t", _MAX_LOCALS + 1)
        values = []
        if fields[0] or len(fields) > _MAX_LOCALS + 1:
            return match[0]
        for field in fields[1:]:
            name, sep, value = field.partition("=")
            if not sep or len(value) > _MAX_VALUE or (value and not value.isprintable()):
                return match[0]
            values.append({"name": name, "value": value})
        if (line, tuple(item["name"] for item in values)) not in allowed:
            return match[0]
        step: dict[str, object] = {"line": line, "locals": values}
        remaining -= len(json.dumps(step)) + 2
        if remaining < 0:
            truncated = True
        else:
            steps.append(step)
        return ""

    diagnostics = _RECORD.sub(extract, stderr)
    return diagnostics, {"steps": steps, "truncated": truncated}
