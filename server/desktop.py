"""Private stdio sidecar for the desktop client; never opens a network listener.

Use artifact-only scaffolds, strict corpus loading and a desktop-owned database.
Authentication is unnecessary on this parent/child pipe (not a public transport).
The desktop main process owns all filesystem writes.
"""

import json
import os
import sys
from pathlib import Path


def run_custom_case(
    attempt_id: str, code: str, input_json: str, trace: bool = False
) -> dict[str, object]:
    """Run one local input without grading or changing the attempt."""
    from server.main import _execute_cases

    if len(input_json.encode("utf-8")) > 100_000:
        raise ValueError("Custom input must fit within 100 KB.")
    arguments = json.loads(input_json)
    if not isinstance(arguments, list):
        raise ValueError("Enter the function arguments as a JSON array.")
    # Keep large integers exact across the desktop JavaScript boundary.
    json.dumps(arguments, allow_nan=False)
    snapshots: dict[str, object] | None = {"steps": [], "truncated": True} if trace else None
    case = _execute_cases(attempt_id, code, arguments, trace=snapshots).tests[0]
    result: dict[str, object] = {
        "output": json.dumps(case.actual, allow_nan=False, ensure_ascii=False),
        "stdout": case.user_stdout,
        "stderr": case.user_stderr,
        "error": case.error,
        "line": case.line,
    }
    if snapshots is not None:
        result["trace"] = snapshots
    return result


def main() -> None:
    if getattr(sys, "frozen", False) and sys.argv[1:] == ["--run-python-case"]:
        from server.sandbox.wasi_worker import main as run_case

        run_case(Path(sys.executable).parent / "python-runner")
        return
    os.environ["INTERVIEW_MCP_MODE"] = "remote"
    os.environ.setdefault("LLM_PROVIDER", "fallback")
    from server.main import get_saved_question_display, mcp

    mcp.tool()(get_saved_question_display)
    mcp.tool()(run_custom_case)
    mcp.auth = None
    mcp.run(transport="stdio", show_banner=False)


if __name__ == "__main__":
    main()
