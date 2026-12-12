"""Map a compiler or interpreter location to the visible solution."""

import re

# Piston uses file0.code when it receives an unnamed source file.
_LOCATION = {
    "python": r'File "(?:<string>|(?:[^"\n]*/)?(?:solution\.py|file0\.code))", line (\d{1,8})\b',
    "cpp": (
        r"(?m)^(?:(?:app|a\.out): )?(?:/tmp/|/box/submission/)?"
        r"(?:solution|file0\.code)\.(?:cpp|cc|cxx):(\d{1,8}):"
    ),
    "go": (
        r"(?m)^[ \t]*(?:\./|/tmp/|/box/submission/)?"
        r"(?:solution|main|file0\.code)\.go:(\d{1,8})\b"
    ),
    "rust": r"(?m)(?:^|[ \t])(?:/tmp/|/box/submission/)?(?:solution\.rs|file0\.code):(\d{1,8}):",
    "java": r"(?m)(?:^|\()(?:Main|[Ss]olution|file0\.code)\.java:(\d{1,8})\b",
    "csharp": (
        r"(?m)^(?:[ \t]+at [^\n]+ in )?(?:/tmp/|/box/submission/)?"
        r"(?:[Ss]olution|file0\.code)\.cs[(:](\d{1,8})\b"
    ),
    "typescript": (
        r"(?m)^(?:[ \t]+at (?:[^\n(]*\()?)?(?:/tmp/|/box/submission/)?"
        r"(?:solution|file0\.code)\.ts[(:](\d{1,8})\b"
    ),
    "javascript": (
        r"(?m)^(?:[ \t]*at (?:[^\n(]*\()?)?(?:/tmp/|/box/submission/)?"
        r"(?:solution\.(?:js|mjs|cjs)|file0\.code):(\d{1,8})\b"
    ),
}


def _piston_typescript_line(wrapper: str, stderr: str) -> int | None:
    """Match a unique, unchanged Node error excerpt. JavaScript line numbers can differ."""
    header = re.search(
        r"(?m)^(/box/submission/file0\.code\.js:\d{1,8})\r?\n([^\r\n]+)\r?\n[ \t]*\^",
        stderr,
    )
    if not header:
        return None
    frame = re.search(r"(?m)^[ \t]+at .+", stderr[header.end() :])
    if not frame or header[1] + ":" not in frame[0]:
        return None
    statement = header[2].strip()
    words = re.findall(r"[\w$]+", statement)
    if not words or wrapper.count(statement) != 1:
        return None
    position = None
    for index, text in enumerate(wrapper.split("\n"), 1):
        if text.strip() == statement:
            position = index
            continue
        # Both a!.value and (a as T).value can compile to a.value. Reject a
        # competing line with the same words in order. Never infer a link from it.
        other = iter(re.findall(r"[\w$]+", text))
        if all(word in other for word in words):
            return None
    return position


def source_line(language: str, code: str, wrapper: str, stderr: str) -> int | None:
    """Return the one-based draft line. Ignore generated code and ambiguous locations."""
    if not stderr or not code.strip() or language not in _LOCATION:
        return None
    # A #line directive can make a diagnostic name the right file but the wrong line.
    # GCC also accepts numbered line markers without the "line" keyword.
    if language in {"cpp", "csharp"} and re.search(r"(?m)^[ \t]*#[ \t]*(?:line\b|\d)", wrapper):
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
    # Python shows the innermost frame last. The other runtimes show it first.
    locations = [int(value) for value in re.findall(_LOCATION[language], stderr)]
    if language == "python":
        locations.reverse()
    if language == "typescript" and not locations:
        position = _piston_typescript_line(wrapper, stderr)
        if position is not None:
            locations.append(position)
    for position in locations:
        line = position - offset
        if 1 <= line <= size:
            return leading + line
    return None
