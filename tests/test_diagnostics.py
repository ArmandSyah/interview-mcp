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
