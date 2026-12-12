"""Exercise public output without exposing logs from graded tests."""

import os

import pytest

from server.sandbox.languages import build_program, signature_from_python
from services.code_judge import microvm, worker
from tests.qemu_guest import guest_response


def test_output_on_success_and_failure():
    result = microvm.program_result(
        {"status": "ok", "stdout": "step\n__INTERVIEW_MCP_RESULT__\n42\n", "stderr": "trace\n"}
    )
    assert result == {"actual": 42, "user_stdout": "step\n", "user_stderr": "trace\n"}
    for status in ("error", "timeout"):
        failure = microvm.program_result(
            {"status": status, "stdout": "step\n", "message": "bad index"}
        )
        assert failure["user_stdout"] == "step\n"
        assert failure["error"] == ("bad index" if status == "error" else "Time limit exceeded.")
        assert "actual" not in failure
    assert microvm.program_result({"status": "error", "message": "previous client"}) == {
        "error": "previous client"
    }


def test_failed_run_limits_output_and_excludes_driver_values():
    result = microvm.program_result(
        {"status": "ok", "stdout": "before\n__INTERVIEW_MCP_RESULT__\nbroken", "stderr": "x" * 3000}
    )
    assert result == {
        "error": "The program did not return a JSON value.",
        "user_stdout": "before\n",
        "user_stderr": "x" * 2500,
    }
    result = microvm.program_result({"status": "error", "message": "crash", "stdout": "x" * 3000})
    assert result == {"error": "crash", "user_stdout": "x" * 2500}
    result = microvm.program_result(
        {"status": "error", "stdout": "before\n__INTERVIEW_MCP_RESULT__\npartial"}
    )
    assert result == {"error": "The program failed.", "user_stdout": "before\n"}


@pytest.mark.parametrize(
    "reply",
    [
        None,
        [],
        {"status": "ok"},
        {"status": "error", "stdout": []},
        {"status": "ok", "stdout": "", "stderr": None},
    ],
)
def test_invalid_guest_reply(reply):
    with pytest.raises(RuntimeError):
        microvm.program_result(reply)


def test_graded_case_does_not_return_output(monkeypatch):
    monkeypatch.setattr(
        worker,
        "run_program",
        lambda *_: {"actual": 42, "user_stdout": "private log", "user_stderr": "private trace"},
    )
    case = {"input": [42], "expected": 42}
    job = {
        "cases": [case, {"input": [1234], "expected": 1234}],
        "examples": [case],
        "language": "python",
        "starter": "def probe(x: int) -> int: pass",
    }
    result = worker.grade(job, worker.PROBES["python"], lambda _: True)
    assert result["passed"] == 1
    assert result["total"] == 2
    assert [item["input"] for item in result["cases"]] == [[42]]
    assert "private" not in str(result)
    assert "1234" not in str(result)


DRAFTS = {
    "python": (
        "import sys\ndef probe(x):\n    "
        'print("step")\n    print("trace",file=sys.stderr)\n    return x'
    ),
    "cpp": (
        "#include <iostream>\n#include <vector>\n#include <string>\nlong long probe(long long x){"
        'std::cout<<"step\\n"; std::cerr<<"trace\\n";return x;}'
    ),
    "csharp": (
        "class Solution { public static long probe(long x){"
        'System.Console.WriteLine("step");System.Console.Error.WriteLine("trace");return x;} }'
    ),
    "java": (
        "class Solution { public static long probe(long x){"
        'System.out.println("step");System.err.println("trace");return x;} }'
    ),
    "go": 'func probe(x int64) int64 {iwfmt.Println("step");println("trace");return x}',
    "rust": 'fn probe(x:i64) -> i64 {println!("step");eprintln!("trace");x}',
    "javascript": 'function probe(x){console.log("step");console.error("trace");return x;}',
    "typescript": (
        'function probe(x:number):number{console.log("step");console.error("trace");return x;}'
    ),
}


@pytest.mark.skipif(not os.environ.get("IWB_QEMU_ROOTFS"), reason="Requires a local guest image")
@pytest.mark.parametrize("language", worker.PROBES)
def test_qemu_output(language):
    draft = DRAFTS[language]
    program = build_program(
        signature_from_python("def probe(x: int) -> int: pass"), language, draft, [42]
    )
    actual = microvm.program_result(guest_response(language, program))
    expected = {"actual": 42, "user_stdout": "step\n", "user_stderr": "trace\n"}
    assert actual == expected, (language, "probe(42)", draft, expected, actual)


@pytest.mark.skipif(not os.environ.get("IWB_QEMU_ROOTFS"), reason="Requires a local guest image")
def test_qemu_output_before_exception():
    draft = DRAFTS["python"].replace("return x", 'raise ValueError("invalid argument")')
    program = build_program(
        signature_from_python("def probe(x: int) -> int: pass"), "python", draft, [42]
    )
    actual = microvm.program_result(guest_response("python", program))
    assert (
        actual["user_stdout"] == "step\n" and "ValueError: invalid argument" in actual["error"]
    ), (
        "probe(42)",
        draft,
        "step before ValueError",
        actual,
    )
