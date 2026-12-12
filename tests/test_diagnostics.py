import pytest

from server.sandbox.diagnostics import source_line


@pytest.mark.parametrize(
    ("language", "message"),
    [
        ("python", 'File "<string>", line 8, in <module>\nFile "<string>", line 4, in solve'),
        ("cpp", "solution.cpp:4:7: error"),
        ("go", "./main.go:4:7: undefined"),
        ("rust", "--> solution.rs:4:7"),
        ("java", "Solution.java:4: error"),
        ("csharp", "Solution.cs(4,7): error"),
        ("typescript", "solution.ts(4,7): error"),
        ("javascript", "at solve (solution.js:4:7)"),
    ],
)
def test_link_only_the_line_inside_the_solution(language: str, message: str) -> None:
    code = "\nfirst\nsecond\n"
    wrapper = "header\nheader\nfirst\nsecond\ncall"
    assert source_line(language, code, wrapper, message) == 3


def test_unknown_or_generated_locations_do_not_jump_to_user_code() -> None:
    code = "body"
    wrapper = "header\nbody\ncall"
    for message in ["file.rs:1:3", "file.rs:3:2", "file.rs:0:2", "no line"]:
        assert source_line("rust", code, wrapper, message) is None
    assert source_line("rust", code, "body\nbody", "file.rs:2:7") is None


def test_java_imports_can_move_without_changing_the_draft() -> None:
    code = "import java.util.*;\n\nclass Solution {\n    bad\n}"
    wrapper = "import java.util.*;\nclass Main {}\nclass Solution {\n    bad\n}"
    assert source_line("java", code, wrapper, "Main.java:4: error") == 4


@pytest.mark.parametrize(
    ("language", "message"),
    [
        (
            "python",
            'File "/box/submission/file0.code", line 3, in run\n'
            'File "/box/submission/file0.code", line 2, in fail\n'
            'File "/usr/lib/python3.12/other.py", line 1, in helper',
        ),
        ("rust", "thread 'main' panicked at 'not yet implemented', file0.code:2:5"),
        ("javascript", "/box/submission/file0.code:2\n    throw new Error()"),
        ("typescript", "    at fail (/tmp/solution.ts:2:11)"),
        ("csharp", "  at Solution.fail () [0x00002] in /tmp/solution.cs:2"),
    ],
)
def test_runtime_locations_in_the_original_draft(language, message):
    code = "\n\nfirst\nsecond\nthird"
    assert source_line(language, code, code.strip(), message) == 4


def test_transpiled_javascript_locations_do_not_identify_typescript_lines():
    code = "type Value = number;\nthrow new Error();"
    message = "/box/submission/file0.code.js:1\n    at fail (/box/submission/file0.code.js:1:5)"
    assert source_line("typescript", code, code, message) is None
