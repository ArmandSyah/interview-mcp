"""Private stdio sidecar for the desktop client; never opens a network listener.

Use artifact-only scaffolds, strict corpus loading and a desktop-owned database.
Authentication is unnecessary on this parent/child pipe (not a public transport).
The desktop main process owns all filesystem writes.
"""

import os
import sys
from pathlib import Path


def main() -> None:
    if getattr(sys, "frozen", False) and sys.argv[1:] == ["--run-python-case"]:
        from server.sandbox.wasi_worker import main as run_case

        run_case(Path(sys.executable).parent / "python-runner")
        return
    os.environ["INTERVIEW_MCP_MODE"] = "remote"
    os.environ.setdefault("LLM_PROVIDER", "fallback")
    from server.main import get_saved_question_display, mcp

    mcp.tool()(get_saved_question_display)
    mcp.auth = None
    mcp.run(transport="stdio", show_banner=False)


if __name__ == "__main__":
    main()
