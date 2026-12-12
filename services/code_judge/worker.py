"""Lease online submissions and grade each case in a fresh Firecracker microVM."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any
from urllib.parse import urlparse
from uuid import uuid4

import httpx
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from server.sandbox.diagnostics import source_line
from server.sandbox.languages import EXTENSIONS, build_program, signature_from_python
from server.sandbox.runner import same_json_result
from services.code_judge.microvm import run_program

PROBES = {
    "python": "def probe(x): return x",
    "cpp": "#include <vector>\n#include <string>\nlong long probe(long long x) { return x; }",
    "go": "func probe(x int64) int64 { return x }",
    "java": "class Solution { public static long probe(long x){return x;} }",
    "rust": "fn probe(x:i64) -> i64 {x}",
    "csharp": "class Solution { public static long probe(long x){return x;} }",
    "javascript": "function probe(x){return x;}",
    "typescript": "function probe(x:number):number{return x;}",
}


def reserve_seconds(client: httpx.Client, kind: str, slot: str, cases: int) -> bool:
    response = client.post(
        "/rest/v1/rpc/iwb_reserve_guest_seconds", json={"kind": kind, "slot": slot, "cases": cases}
    )
    response.raise_for_status()
    return response.json() is True


def check_languages(client: httpx.Client) -> list[str]:
    signature = signature_from_python("def probe(x: int) -> int: pass")
    available = []
    for lang in EXTENSIONS:
        if not reserve_seconds(client, "probe", str(uuid4()), 1):
            break
        try:
            program = build_program(signature, lang, PROBES[lang], [42])
            if run_program(lang, program).get("actual") == 42:
                available.append(lang)
        except (OSError, RuntimeError, ValueError):
            continue
    return available


def installed_grader() -> dict[str, str]:
    from server.sandbox import languages, runner
    from services.code_judge import microvm

    driver = hashlib.sha256()
    for path in (__file__, languages.__file__, runner.__file__, microvm.__file__):
        driver.update(Path(path).read_bytes())
    # The launcher host provides the digest of the deployed kernel and root image.
    runtime = os.environ["IWB_MICROVM_DIGEST"]
    if len(runtime) != 64 or any(c not in "0123456789abcdef" for c in runtime):
        raise ValueError("Invalid kernel and image digest")
    return {"runtime": "firecracker", "runtimeDigest": runtime, "driverDigest": driver.hexdigest()}


def grade(
    job: dict[str, Any],
    source: str,
    progress: Callable[[int], bool],
) -> dict[str, Any] | None:
    cases = job["cases"]
    public = job["examples"]
    if not cases or not public:
        raise ValueError("Missing pinned cases")
    signature = signature_from_python(job["starter"])
    language = job["language"]
    public_results = []
    passed = 0
    for index, case in enumerate(cases):
        if not progress(index):
            return None
        program = build_program(signature, language, source, case["input"])
        result = run_program(language, program)
        actual = result.get("actual")
        error = ""
        if "error" in result:
            status = "timeout" if result.get("timeout") else "error"
            error = "Time limit exceeded." if status == "timeout" else "The program failed."
        else:
            status = "passed" if same_json_result(actual, case["expected"]) else "wrong_answer"
        if status == "passed":
            passed += 1
        for position, example in enumerate(public):
            if same_json_result(case, example) and not any(
                result["index"] == position for result in public_results
            ):
                text = json.dumps(actual, ensure_ascii=True, separators=(",", ":"))
                trimmed = len(text) > 4096
                # Only publish the draft location for a public case. Keep raw guest output private.
                line = source_line(language, source, program, result.get("error", ""))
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
                        **({"line": line} if line is not None else {}),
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
    key = AESGCM(base64.b64decode(os.environ["CODE_RUNS_ENCRYPTION_KEY"], validate=True))
    grader = installed_grader()
    token = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    with httpx.Client(
        base_url=url,
        headers={"apikey": token, "Authorization": "Bearer " + token},
        timeout=10,
        trust_env=False,
    ) as client:
        languages = check_languages(client)
        if not languages:
            raise RuntimeError("No isolated runtime passed its startup check")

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
                    url + "/rest/v1/rpc/iwb_microvm_languages", json={"heartbeat": languages}
                )
                response.raise_for_status()
                last_heartbeat = time.monotonic()

        def progress(lease: dict[str, str], completed: int) -> bool:
            heartbeat()
            return rpc("progress", {**lease, "completed": completed})["status"] == "running"

        while True:
            try:
                heartbeat()
                job = rpc("claim", {"languages": languages})
                if job is None:
                    time.sleep(0.5)
                    continue
                lease = {"runId": job["runId"], "lease": job["lease"]}
                try:
                    raw = base64.b64decode(job["encrypted"], validate=True)
                    source = key.decrypt(raw[:12], raw[12:], job["requestId"].encode())
                    if hashlib.sha256(source).hexdigest() != job["sourceDigest"]:
                        raise ValueError("Source digest mismatch")
                    if not reserve_seconds(client, "queue", job["lease"], len(job["cases"])):
                        rpc("fail", lease)
                        continue
                    result = grade(
                        job,
                        source.decode("utf-8"),
                        lambda n, lease=lease: progress(lease, n),
                    )
                except httpx.HTTPError:
                    # The lease will expire if the database remains unavailable.
                    raise
                except Exception as error:
                    print("Judge could not execute job:", type(error).__name__, file=sys.stderr)
                    rpc("fail", lease)
                    # Stop advertising a broken runtime until startup probes pass again.
                    raise RuntimeError("Judge execution failed") from error
                if result is not None:
                    rpc("finish", {**lease, "report": {**result, **grader}})
            except (httpx.HTTPError, ValueError) as error:
                # Log only the category. A request/response may contain private source or tokens.
                print("Judge database unavailable:", type(error).__name__, file=sys.stderr)
                time.sleep(3)


if __name__ == "__main__":
    main()
