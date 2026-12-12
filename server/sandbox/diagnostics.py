"""Map a compiler or interpreter location to the visible solution."""

import re

_LOCATION = {
    "python": r'File "(?:<string>|[^"]+\.py)", line (\d{1,8})\b',
    "cpp": r"\.(?:cpp|cc|cxx):(\d{1,8}):",
    "go": r"\.go:(\d{1,8})\b",
    "rust": r"\.rs:(\d{1,8}):",
    "java": r"\.java:(\d{1,8})\b",
    "csharp": r"\.cs[(\:](\d{1,8})\b",
    "typescript": r"\.ts[(\:](\d{1,8})\b",
    "javascript": r"\.(?:js|mjs|cjs):(\d{1,8})\b",
}


def source_line(language: str, code: str, wrapper: str, stderr: str) -> int | None:
    """Return the one-based draft line. Ignore generated code and ambiguous locations."""
    if not stderr or not code.strip() or language not in _LOCATION:
        return None
    # The runner adds a preamble for several languages. It can also move Java imports
    # or the Go package declaration. Only link lines in a unique, unchanged source range.
    body = code.strip()
    if language in {"java", "go"} and body not in wrapper:
        prefix = r"(?:\s*import [^;]+;\s*)+" if language == "java" else r"package main[^\n]*\n"
        body = re.sub("^" + prefix, "", body).strip()
    start = wrapper.find(body)
    if not body or start < 0 or wrapper.count(body) != 1:
        return None
    offset = wrapper.count("\n", 0, start)
    leading = code.count("\n", 0, code.index(body))
    size = body.count("\n") + 1
    for match in re.finditer(_LOCATION[language], stderr):
        line = int(match[1]) - offset
        if 1 <= line <= size:
            return leading + line
    return None
