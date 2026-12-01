"""Invoke the installed WebAssembly worker. The parent owns test expectations and progress."""

import json
import subprocess
import sys
import time

from server.sandbox.client import ExecutionResult


def execute(code: str) -> ExecutionResult:
    started = time.monotonic()
    # The worker returns bounded JSON. Guest stdout never shares this parent pipe.
    try:
        proc = subprocess.run(
            [sys.executable, "--run-python-case"],
            input=code.encode("utf-8"),
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=15,
            check=False,
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError(
            "The Python runner did not respond. No score was saved. Run tests again."
        ) from None
    except OSError:
        raise RuntimeError(
            "Interview Workbench could not start the Python runner. "
            "No score was saved. Close and reopen the app, then run tests again."
        ) from None
    wall_ms = int((time.monotonic() - started) * 1000)
    if proc.returncode == 124:
        return ExecutionResult(
            stdout="", stderr="", exit_code=-1, timed_out=True, wall_time_ms=wall_ms
        )
    if proc.returncode:
        raise RuntimeError(
            f"The Python runner stopped unexpectedly (exit code {proc.returncode}). "
            "No score was saved. Run tests again."
        )
    stdout, stderr, status = json.loads(proc.stdout)
    return ExecutionResult(
        stdout=stdout, stderr=stderr, exit_code=status, timed_out=False, wall_time_ms=wall_ms
    )
