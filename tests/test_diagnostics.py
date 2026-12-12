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


def test_typescript_runtime_matches_source_statement_after_type_erasure():
    code = (
        "\n\ntype NumberAlias = number;\n\n"
        "function probe(x: NumberAlias): NumberAlias {\n"
        '    throw new Error("runtime check");\n}\n'
    )
    wrapper = code.strip() + "\nprobe(42);"
    # Piston compiles the throw to line 2. Node also prints the failing statement.
    message = (
        "/box/submission/file0.code.js:2\n"
        '    throw new Error("runtime check");\n    ^\n\n'
        "Error: runtime check\n"
        "    at probe (/box/submission/file0.code.js:2:11)\n"
        "    at Object.<anonymous> (/box/submission/file0.code.js:5:18)"
    )
    assert source_line("typescript", code, wrapper, message) == 6
    # The guest has a source map. A changed excerpt must not override that location.
    guest = "Warning: disabling flag\n/tmp/solution.ts:4\n    throw error;\n    ^"
    assert source_line("typescript", code, wrapper, guest) == 6


@pytest.mark.parametrize(
    ("code", "excerpt"),
    [
        ("return (null as any).toString();", "return null.toString();"),
        ("run();\nrun();", "run();"),
        ("throw error;", "probe(42);"),
        ("probe(42);", "probe(42);"),
        ("run();\nrun(); // second call", "run();"),
        ("return x;", ""),
    ],
)
def test_typescript_does_not_link_transformed_repeated_or_driver_lines(code, excerpt):
    message = (
        f"/box/submission/file0.code.js:1\n    {excerpt}\n    ^\n\n"
        "Error: invalid\n    at probe (/box/submission/file0.code.js:1:11)"
    )
    assert source_line("typescript", code, code + "\nprobe(42);", message) is None


@pytest.mark.parametrize(
    "message",
    [
        "console.d.ts(2,11): error TS1005",
        "other.ts:2:11",
        "Error: see solution.ts:2:15",
        "    at unrelated (/tmp/user-solution.ts:2:11)",
        "/box/submission/file0.code.js:1\n    run();\n    ^\n    at f (file0.code.js:2:11)",
    ],
)
def test_typescript_does_not_link_unrelated_locations(message):
    code = "header\nrun();"
    assert source_line("typescript", code, code, message) is None
