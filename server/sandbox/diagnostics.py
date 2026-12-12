"""Map a compiler or interpreter location to the visible solution."""

import re

# Piston uses file0.code when it receives an unnamed source file.
_CSHARP_FILE = r"(?:/tmp/|/box/submission/)?(?:[Ss]olution|file0\.code)\.cs"
_PISTON_TS_JS = r"/box/submission/file0\.code\.js:\d{1,8}"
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
        rf"(?m)^(?:{_CSHARP_FILE}[(:]|"
        rf"[ \t]+at [^\n]+ in {_CSHARP_FILE}:(?:line[ \t]+)?)(\d{{1,8}})\b"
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
    """Match one complete statement. JavaScript line numbers can differ."""
    header = re.search(
        rf"(?m)^({_PISTON_TS_JS})\r?\n([^\r\n]+)\r?\n[ \t]*\^",
        stderr,
    )
    if not header:
        return None
    frame = re.search(r"(?m)^[ \t]+at .+", stderr[header.end() :])
    if not frame or header[1] + ":" not in frame[0]:
        return None
    statement = header[2].strip()
    # tsc can add a final semicolon. Keep the same uniqueness and whole-line checks.
    if statement not in wrapper:
        statement = statement.removesuffix(";")
    words = re.findall(r"[\w$]+", statement)
    if not words or wrapper.count(statement) != 1:
        return None
    before, _, after = wrapper.partition(statement)
    if before.rpartition("\n")[2].strip() or after.partition("\n")[0].strip():
        return None
    # TypeScript can erase a multiline assertion and emit the same statement
    # as an unchanged line. Check both sides of the match across line breaks.
    for section in (before, after):
        other = iter(re.findall(r"[\w$]+", section))
        if all(word in other for word in words):
            return None
    return before.count("\n") + 1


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
    if language == "cpp":
        # The guest prints its stack before GCC prints the exception's arbitrary message.
        stderr = stderr.partition("terminate called after throwing an instance of ")[0]
    elif language == "csharp":
        # Mono compiles the driver and solution together. Require a source
        # location for Main before trusting the trace after the exception text.
        before, _, failure = stderr.partition("Unhandled Exception:")
        if failure and not re.search(
            rf"(?m)^[ \t]+at Program\.Main [^\n]+ in {_CSHARP_FILE}:[1-9]\d*\b", failure
        ):
            stderr = before
    diagnostics = stderr
    if language == "typescript":
        # Node prints the generated file before the exception text, which can
        # contain arbitrary TypeScript locations. Keep any earlier source map.
        diagnostics = re.split(rf"(?m)^{_PISTON_TS_JS}\r?$", stderr, maxsplit=1)[0]
    # Python shows the innermost frame last. The other runtimes show it first.
    locations = [int(value) for value in re.findall(_LOCATION[language], diagnostics)]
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
