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
        ("java", "solution.java:4:1: error"),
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
    for message in ["solution.rs:1:3", "solution.rs:3:2", "solution.rs:0:2", "no line"]:
        assert source_line("rust", code, wrapper, message) is None
    assert source_line("rust", code, "body\nbody", "solution.rs:2:7") is None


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
        ("cpp", "a.out: file0.code.cpp:2: long long probe(): Assertion `x > 50' failed."),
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


@pytest.mark.parametrize("terminator", ["", ";"])
def test_typescript_runtime_matches_source_statement_after_type_erasure(terminator):
    code = (
        "\n\ntype NumberAlias = number;\n\n"
        "function probe(x: NumberAlias): NumberAlias {\n"
        f'    throw new Error("runtime check"){terminator}\n}}\n'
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


def test_piston_typescript_error_text_cannot_supply_a_source_map():
    code = 'function probe() {\n    throw new Error("invalid\\nfile0.code.ts:1:1");\n}'
    message = (
        "/box/submission/file0.code.js:2\n"
        '    throw new Error("invalid\\nfile0.code.ts:1:1");\n    ^\n\n'
        "Error: invalid\nfile0.code.ts:1:1\n"
        "    at probe (/box/submission/file0.code.js:2:11)\n"
    )
    assert source_line("typescript", code, code, message) == 2


@pytest.mark.parametrize(
    ("code", "excerpt"),
    [
        ("return (null as any).toString();", "return null.toString();"),
        ("run();\nrun();", "run();"),
        ("run()\nrun()", "run();"),
        ("run()\nrun();", "run();"),
        ("return a!.value\nreturn a.value", "return a.value;"),
        ("return a.value // note", "return a.value;"),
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


@pytest.mark.parametrize(
    ("language", "unrelated", "location"),
    [
        ("cpp", "trace.cpp:1:7: error", "solution.cpp:2: program terminated"),
        ("go", "\t/usr/lib/go/src/runtime/panic.go:1", "\t/tmp/solution.go:2 +0x27"),
        (
            "rust",
            "library/core/src/lib.rs:1:5",
            "thread 'main' panicked at 'oops', solution.rs:2:5",
        ),
        ("java", "at java.util.List.get(List.java:1)", "at Solution.fail(Main.java:2)"),
        ("csharp", "System.Exception: other.cs:1", "  at Solution.fail () in /tmp/solution.cs:2"),
        ("javascript", "    at parse (lib.js:1:5)", "    at fail (/tmp/solution.js:2:5)"),
    ],
)
def test_diagnostics_ignore_other_files(language, unrelated, location):
    code = "first\nsecond"
    assert source_line(language, code, code, unrelated) is None
    assert source_line(language, code, code, unrelated + "\n" + location) == 2


@pytest.mark.parametrize(
    ("language", "message"),
    [
        ("cpp", "terminate called after throwing an instance of 'std::logic_error'\nAborted"),
        ("csharp", "  at Program.Main () [0x00002] in <91b89cda7c924bc8ae765da2f1ff58c8>:0"),
    ],
)
def test_exception_without_debug_information_has_no_line(language, message):
    draft = "throw error;"
    assert source_line(language, draft, draft, message) is None


@pytest.mark.parametrize(
    ("language", "directive", "message"),
    [
        (
            "cpp",
            "#line 2",
            "a.out: file0.code.cpp:2: long long probe(): Assertion `x > 50' failed.",
        ),
        ("cpp", '# 2 "file0.code.cpp"', "file0.code.cpp:2:12: error: unknown identifier"),
        ("csharp", "  # line 2", "file0.code.cs(2,16): error CS0103: unknown identifier"),
    ],
)
def test_remapped_location_does_not_link_an_unrelated_draft_line(language, directive, message):
    draft = f"first\nsecond\n{directive}\nfailure"
    assert source_line(language, draft, draft, message) is None


@pytest.mark.parametrize(
    ("language", "invalid"),
    [
        ("python", "return +"),
        ("cpp", "return not_declared;"),
        ("go", "return not_declared"),
        ("java", "return not_declared;"),
        ("csharp", "return not_declared;"),
        ("rust", "not_declared"),
        ("javascript", "return );"),
        ("typescript", "return not_declared;"),
    ],
)
@pytest.mark.parametrize("stage", ["compile", "runtime"])
def test_qemu_diagnostic_location(language, invalid, stage):
    """Check the original draft line in a fresh guest with a fixed public example."""
    import json
    import os
    from pathlib import Path

    from server.sandbox.languages import build_program, signature_from_python
    from tests.qemu_guest import guest_response

    if not os.environ.get("IWB_QEMU_ROOTFS"):
        pytest.skip("Opt-in guest check requires the local QEMU image and guest filesystem")
    question = json.loads(Path("site/practice/questions/0002-peak-signal-window.json").read_bytes())
    signature = signature_from_python(question["starters"]["python"])
    args = question["cases"][0]["input"]
    draft = "\n\n" + question["starters"][language]
    placeholders = json.loads(Path("tests/fixtures/piston-return-cap.json").read_bytes())
    token = placeholders[language][0].strip()
    assert draft.count(token) == 1
    expected = draft.count("\n", 0, draft.index(token)) + 1
    if stage == "compile":
        draft = draft.replace(token, invalid)
    elif language == "python":
        draft = draft.replace(token, 'raise ValueError("test error")')
    program = build_program(signature, language, draft, args)
    result = guest_response(language, program)
    actual = source_line(language, draft, program, result.get("message", ""))
    evidence = (language, stage, signature.name, args, draft, expected, actual, result)
    assert result["status"] == "error" and actual == expected, evidence
