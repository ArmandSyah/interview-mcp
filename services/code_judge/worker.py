"""Lease online submissions and grade each case in a fresh CPython WebAssembly guest."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import subprocess
import sys
import time
from collections.abc import Callable
from importlib.metadata import version
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from server.sandbox.runner import (
    build_wrapper,
    extract_function_name,
    parse_result,
    same_json_result,
)
from server.sandbox.wasi_worker import GUEST_LIMIT_SECONDS

BOOTSTRAP = (
    "import runpy, sys; from pathlib import Path; "
    "runpy.run_path(sys.argv[1])['main'](Path(sys.argv[2]))"
)
GUEST = Path(__file__).resolve().parents[2] / "server/sandbox/wasi_worker.py"


def installed_grader(runtime: Path) -> dict[str, str]:
    def digest(paths: list[Path]) -> str:
        fingerprint = hashlib.sha256()
        for path in paths:
            with path.open("rb") as stream:
                fingerprint.update(hashlib.file_digest(stream, "sha256").digest())
        return fingerprint.hexdigest()

    return {
        "runtime": "cpython-wasi",
        "wasmtimeVersion": version("wasmtime"),
        "runtimeDigest": digest([runtime / "python.cwasm", runtime / "stdlib/python312.zip"]),
        "driverDigest": digest([Path(__file__), GUEST, GUEST.with_name("runner.py")]),
    }


def run_case(runtime: Path, program: str, expected: object) -> tuple[str, object, str]:
    """Keep expected values, worker credentials and RPC handles outside the guest."""
    proc = subprocess.run(
        [sys.executable, "-I", "-c", BOOTSTRAP, str(GUEST), str(runtime)],
        input=program.encode("utf-8"),
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=GUEST_LIMIT_SECONDS + 12,
        env={"TOKIO_WORKER_THREADS": "1", "RAYON_NUM_THREADS": "1"},
        check=False,
    )
    if proc.returncode == 124:
        return "timeout", None, "The program exceeded the case time limit."
    if proc.returncode:
        raise RuntimeError("Sandbox process unavailable")
    stdout, _stderr, exit_code = json.loads(proc.stdout)
    if exit_code:
        # Python tracebacks can echo candidate source or private test inputs.
        return "error", None, "The program exited with an error."
    try:
        _, actual, parse_error = parse_result(stdout)
        if parse_error:
            return "error", None, "The program did not return a JSON value."
        json.dumps(actual, allow_nan=False)
        correct = same_json_result(actual, expected)
    except (ValueError, RecursionError):
        return "error", None, "The program returned an invalid JSON value."
    return ("passed" if correct else "wrong_answer"), actual, ""


def grade(
    job: dict[str, Any],
    source: str,
    runtime: Path,
    progress: Callable[[int], bool],
) -> dict[str, Any] | None:
    cases = job["cases"]
    public = job["examples"]
    if not cases or not public:
        raise ValueError("Missing pinned cases")
    function = extract_function_name(job["starter"])
    public_results = []
    passed = 0
    for index, case in enumerate(cases):
        if not progress(index):
            return None
        program = build_wrapper(user_code=source, function_name=function, test_input=case["input"])
        status, actual, error = run_case(runtime, program, case["expected"])
        if status == "passed":
            passed += 1
        for position, example in enumerate(public):
            if same_json_result(case, example) and not any(
                result["index"] == position for result in public_results
            ):
                text = json.dumps(actual, ensure_ascii=True, separators=(",", ":"))
                trimmed = len(text) > 4096
                public_results.append(
                    {
                        "index": position,
                        "input": example["input"],
                        "expected": example["expected"],
                        "actual": None if trimmed else actual,
                        "actualText": text[:4096],
                        "actualTruncated": trimmed,
                        "status": status,
                        "error": error,
                    }
                )
    return {
        "passed": passed,
        "total": len(cases),
        "allPassed": passed == len(cases),
        "cases": sorted(public_results, key=lambda item: item["index"]),
        "origin": "judge-verified",
    }


def main() -> None:
    url = os.environ["SUPABASE_URL"].rstrip("/")
    target = urlparse(url)
    if target.scheme != "https" and (
        target.scheme != "http" or target.hostname not in {"localhost", "127.0.0.1", "::1"}
    ):
        raise ValueError("Use HTTPS for the judge database connection")
    runtime = Path(os.environ["IWB_JUDGE_RUNTIME_DIR"]).resolve(strict=True)
    for filename in ["python.cwasm", "stdlib/python312.zip"]:
        if not (runtime / filename).is_file():
            raise ValueError(f"Missing installed runtime file {filename}")
    # Fail startup if this native installation cannot run its pinned WASI module.
    if run_case(runtime, "print('__INTERVIEW_MCP_RESULT__'); print(1)", 1)[0] != "passed":
        raise RuntimeError("Sandbox startup verification failed")
    key = AESGCM(base64.b64decode(os.environ["CODE_RUNS_ENCRYPTION_KEY"], validate=True))
    grader = installed_grader(runtime)
    token = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    with httpx.Client(
        headers={"apikey": token, "Authorization": "Bearer " + token}, timeout=10, trust_env=False
    ) as client:

        def rpc(action: str, args: dict[str, Any]) -> Any:
            response = client.post(
                url + "/rest/v1/rpc/iwb_judge_work", json={"action": action, "args": args}
            )
            response.raise_for_status()
            return response.json()

        last_heartbeat = float("-inf")

        def heartbeat() -> None:
            nonlocal last_heartbeat
            if time.monotonic() - last_heartbeat >= 10:
                response = client.post(
                    url + "/rest/v1/rpc/iwb_judge_health", json={"heartbeat": True}
                )
                response.raise_for_status()
                last_heartbeat = time.monotonic()

        def progress(lease: dict[str, str], completed: int) -> bool:
            heartbeat()
            return rpc("progress", {**lease, "completed": completed})["status"] == "running"

        while True:
            try:
                heartbeat()
                job = rpc("claim", {})
                if job is None:
                    time.sleep(0.5)
                    continue
                lease = {"runId": job["runId"], "lease": job["lease"]}
                try:
                    raw = base64.b64decode(job["encrypted"], validate=True)
                    source = key.decrypt(raw[:12], raw[12:], job["requestId"].encode())
                    if hashlib.sha256(source).hexdigest() != job["sourceDigest"]:
                        raise ValueError("Source digest mismatch")
                    result = grade(
                        job,
                        source.decode("utf-8"),
                        runtime,
                        lambda n, lease=lease: progress(lease, n),
                    )
                except httpx.HTTPError:
                    # The lease will expire if the database remains unavailable.
                    raise
                except Exception as error:
                    print("Judge could not execute job:", type(error).__name__, file=sys.stderr)
                    rpc("fail", lease)
                    continue
                if result is not None:
                    rpc("finish", {**lease, "report": {**result, **grader}})
            except (httpx.HTTPError, ValueError) as error:
                # Log only the category. A request/response may contain private source or tokens.
                print("Judge database unavailable:", type(error).__name__, file=sys.stderr)
                time.sleep(3)


if __name__ == "__main__":
    main()
