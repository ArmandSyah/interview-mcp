"""Unprivileged client for a local Firecracker launcher. Never execute drafts on this host."""

from __future__ import annotations

import json
import socket
from typing import Any

from server.sandbox.languages import EXTENSIONS
from server.sandbox.runner import parse_result

SOCKET = "/run/interview-workbench/firecracker.sock"
MAX_PACKET = 512 * 1024


def run_program(language: str, program: str) -> dict[str, Any]:
    if language not in EXTENSIONS:
        raise ValueError("Unsupported language")
    request = json.dumps({"language": language, "program": program}, ensure_ascii=False).encode()
    if len(request) > MAX_PACKET:
        raise ValueError("Program too large")
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as channel:
        channel.settimeout(28)
        channel.connect(SOCKET)
        channel.sendall(request + b"\n")
        with channel.makefile("rb") as stream:
            reply = stream.readline(MAX_PACKET + 1)
    if not reply or len(reply) > MAX_PACKET:
        raise RuntimeError("Invalid microVM response")
    return program_result(json.loads(reply))


def program_result(result: object) -> dict[str, Any]:
    """Separate program output from the return value. Older guests can omit either stream."""
    if not isinstance(result, dict):
        raise RuntimeError("Invalid microVM response")
    status = result.get("status")
    stdout = result.get("stdout", "" if status in ("timeout", "error") else None)
    stderr = result.get("stderr", "")
    if not isinstance(stdout, str) or not isinstance(stderr, str):
        raise RuntimeError("The isolated runner is unavailable")
    if status in ("error", "timeout"):
        failure: dict[str, Any] = (
            {"error": "Time limit exceeded.", "timeout": True}
            if status == "timeout"
            else {"error": str(result.get("message") or "The program failed.")[:2500]}
        )
        output = parse_result(stdout)[0]
        if output:
            failure["user_stdout"] = output[:2500]
        return failure
    if status != "ok":
        raise RuntimeError("The isolated runner is unavailable")
    output, actual, error = parse_result(stdout)
    streams = {"user_stdout": output[:2500]}
    if stderr:
        streams["user_stderr"] = stderr[:2500]
    if error:
        return {"error": "The program did not return a JSON value.", **streams}
    json.dumps(actual, allow_nan=False)
    return {"actual": actual, **streams}
