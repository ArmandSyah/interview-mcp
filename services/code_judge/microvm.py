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
    result = json.loads(reply)
    if result.get("status") == "timeout":
        return {"error": "Time limit exceeded.", "timeout": True}
    if result.get("status") == "error":
        return {"error": str(result.get("message") or "The program failed.")[:2500]}
    if result.get("status") != "ok" or not isinstance(result.get("stdout"), str):
        raise RuntimeError("The isolated runner is unavailable")
    output, actual, error = parse_result(result["stdout"])
    if error:
        return {"error": "The program did not return a JSON value."}
    json.dumps(actual, allow_nan=False)
    return {"actual": actual, "user_stdout": output[:2500]}
