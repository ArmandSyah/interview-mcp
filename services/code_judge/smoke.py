"""Exercise real Supabase Auth, the run API, database leases, and the isolated judge."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import time
from pathlib import Path
from uuid import uuid4

import httpx

QUESTION = "0002-peak-signal-window"
# Use the same two drafts in the local queue check and on a disposable hosted project.
# All calls obey the problem's size constraint, including the all-negative example.
_SLIDE = """
    long total = 0;
    for (int i = 0; i < size; ++i) total += signals[i];
    long best = total;
    for (int i = (int)size; i < signals.LENGTH; ++i) {
        total += signals[i] - signals[i - (int)size];
        if (total > best) best = total;
    }
    return best;
"""
_JS = """
    let total = 0;
    for (let i = 0; i < size; ++i) total += signals[i];
    let best = total;
    for (let i = size; i < signals.length; ++i) {
        total += signals[i] - signals[i - size];
        best = Math.max(best, total);
    }
    return best;
"""
_BODIES = {
    "python": """
    total = best = sum(signals[:size])
    for i in range(size, len(signals)):
        total += signals[i] - signals[i-size]
        best = max(best, total)
    return best
""",
    "cpp": _SLIDE.replace("LENGTH", "size()").replace("long ", "long long "),
    "java": _SLIDE.replace("LENGTH", "length"),
    "csharp": _SLIDE.replace("LENGTH", "Length"),
    "go": """
    total := 0
    for _, n := range signals[:size] { total += n }
    best := total
    for i := size; i < len(signals); i++ {
        total += signals[i] - signals[i-size]
        if total > best { best = total }
    }
    return best
""",
    "rust": """
    let k = size as usize;
    let mut total: i64 = signals[..k].iter().sum();
    let mut best = total;
    for i in k..signals.len() {
        total += signals[i] - signals[i-k];
        best = best.max(total);
    }
    best
""",
    "javascript": _JS,
    "typescript": _JS,
}


def drafts(language: str) -> tuple[str, str]:
    """Return an incorrect constant and a sliding window solution for the published signature."""
    path = Path(__file__).resolve().parents[2] / "site/practice/questions" / f"{QUESTION}.json"
    starter = json.loads(path.read_text())["starters"][language]
    # The body of each non-Python starter contains only a placeholder.
    if language == "python":
        prefix, end = starter.rsplit("    pass", 1)
    else:
        prefix, rest = starter.rsplit("{\n", 1)
        prefix += "{\n"
        _, end = rest.split("\n", 1)
    wrong = "3" if language == "rust" else "return 3"
    if language not in {"python", "rust", "go"}:
        wrong += ";"
    return prefix + "    " + wrong + "\n" + end, prefix + _BODIES[language] + end


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--language", choices=sorted(_BODIES), default="python")
    language = parser.parse_args().language
    wrong, correct = drafts(language)
    url = os.environ["SUPABASE_URL"].rstrip("/")
    gateway = httpx.URL(os.environ["INTERVIEW_SUBMISSION_ORIGIN"])
    if (
        gateway.scheme != "https"
        or gateway.path != "/"
        or gateway.userinfo
        or gateway.query
        or gateway.fragment
    ):
        raise ValueError("Use the trusted HTTPS submission origin")
    anon = os.environ["SUPABASE_ANON_KEY"]
    with httpx.Client(base_url=url, headers={"apikey": anon}, timeout=20) as client:

        def login(email: str, password: str) -> dict[str, str]:
            reply = client.post(
                "/auth/v1/token?grant_type=password", json={"email": email, "password": password}
            )
            reply.raise_for_status()
            return {"Authorization": "Bearer " + reply.json()["access_token"]}

        alice = login(os.environ["JUDGE_TEST_EMAIL"], os.environ["JUDGE_TEST_PASSWORD"])
        bob = login(os.environ["JUDGE_OTHER_EMAIL"], os.environ["JUDGE_OTHER_PASSWORD"])

        direct = client.post("/functions/v1/code-runs", headers=alice, json={"action": "create"})
        assert direct.status_code == 403 and direct.json()["error"] == "gateway_required"
        next_start = 0.0

        def action(payload, headers=alice, expected=(200,)):
            nonlocal next_start
            if payload["action"] == "create":
                reply = httpx.post(
                    gateway.join("/api/code-runs"),
                    headers=headers,
                    json=payload,
                    timeout=20,
                    follow_redirects=False,
                )
            else:
                reply = client.post("/functions/v1/code-runs", headers=headers, json=payload)
            assert reply.status_code in expected, (payload["action"], reply.status_code, reply.text)
            if reply.status_code == 202:
                next_start = time.monotonic() + 5
            return reply.json()

        def new_run(payload, expected=(202,)):
            time.sleep(max(0, next_start - time.monotonic()))
            return action(payload, expected=expected)

        def finish(job):
            deadline = time.monotonic() + 180
            while True:
                current = action({"action": "read", "runId": job["runId"]})
                if current["status"] not in {"queued", "running"}:
                    assert current["status"] == "finished", current
                    return current
                if time.monotonic() >= deadline:
                    raise TimeoutError(
                        f"{language} run {job['runId']} still {current['status']} after 180 seconds"
                    )
                time.sleep(1)

        def interview(payload, expected=(200, 201)):
            reply = client.post("/functions/v1/interview-session", headers=alice, json=payload)
            assert reply.status_code in expected, (payload["action"], reply.status_code, reply.text)
            return reply.json()

        consent = {"storage": True, "model": False, "execution": True}
        session = interview(
            {
                "action": "start",
                "commandId": str(uuid4()),
                "kind": "coding",
                "mode": "guided",
                "questionId": QUESTION,
                "consent": consent,
            }
        )
        session_id = session["sessionId"]
        capabilities = action({"action": "capabilities"})
        assert language in capabilities["languages"], (language, capabilities)
        remaining = capabilities["plan"]["runs"]["remaining"]
        request = {
            "action": "create",
            "requestId": str(uuid4()),
            "problemId": QUESTION,
            "sessionId": session_id,
            "language": language,
            "draftRevision": str(uuid4()),
            "source": wrong,
            "mode": "examples",
            "consent": True,
        }
        assert action({**request, "consent": False}, expected=(400,))["error"] == "invalid_request"
        assert (
            action({**request, "language": "unknown"}, expected=(422,))["error"]
            == "unsupported_language"
        )
        assert (
            action({**request, "source": "x" * 100_001}, expected=(413,))["error"]
            == "source_too_large"
        )
        submitted = action(request, expected=(200, 202))
        assert action(request, expected=(200, 202))["runId"] == submitted["runId"]
        assert (
            action({**request, "source": correct}, expected=(409,))["error"] == "request_conflict"
        )
        for operation in ("read", "cancel"):
            assert (
                action({"action": operation, "runId": submitted["runId"]}, bob, (404,))["error"]
                == "not_found"
            )
        first = finish(submitted)
        assert first["language"] == language and first["allowance"] == "used", first
        assert action(request) == first
        assert action({"action": "capabilities"})["plan"]["runs"]["remaining"] == remaining - 1
        case = first["report"]["cases"][0]
        assert (case["actual"], case["expected"], case["status"]) == (3, 7, "wrong_answer"), first
        correction = {
            **request,
            "requestId": str(uuid4()),
            "attemptId": submitted["attemptId"],
            "draftRevision": str(uuid4()),
            "mode": "submit",
            "source": correct,
        }
        corrected = new_run(correction)
        final = finish(corrected)
        assert final["language"] == language and final["allowance"] == "used", final
        assert action(correction) == final
        assert action({"action": "capabilities"})["plan"]["runs"]["remaining"] == remaining - 2
        lookup = {"action": "latest", "problemId": QUESTION, "sessionId": session_id}
        assert action(lookup)["run"] == final
        assert action(lookup, bob)["run"] is None
        assert final["report"]["allPassed"], final
        report = final["report"]
        assert report["sourceDigest"] == hashlib.sha256(correct.encode()).hexdigest()
        assert report["questionRevision"] == final["questionRevision"]
        assert report["draftRevision"] == final["draftRevision"]
        assert report["runtime"] == "firecracker"
        for name in ("runtimeDigest", "driverDigest"):
            assert len(bytes.fromhex(report[name])) == 32

        assert final["report"]["total"] > len(final["report"]["cases"])
        attach = {
            "action": "attachRun",
            "sessionId": session_id,
            "commandId": str(uuid4()),
            "expectedRevision": session["revision"],
            "runId": final["runId"],
        }
        attached = interview(attach)
        verified = attached["events"][-1]["evidence"]
        assert verified["source"] == "judge-verified" and verified["runId"] == final["runId"]
        assert interview(attach) == attached
        assert (
            interview(
                {
                    **attach,
                    "commandId": str(uuid4()),
                    "expectedRevision": attached["revision"],
                },
                (409,),
            )["error"]
            == "run_already_attached"
        )
        canceled = new_run(
            {
                **request,
                "requestId": str(uuid4()),
                "mode": "tests",
            },
            expected=(202,),
        )
        stopped = action({"action": "cancel", "runId": canceled["runId"]})
        deadline = time.monotonic() + 30
        while stopped["status"] == "cancel_requested" and time.monotonic() < deadline:
            time.sleep(1)
            stopped = action({"action": "read", "runId": canceled["runId"]})
        assert stopped["status"] == "canceled" and "report" not in stopped, stopped
        assert action({"action": "cancel", "runId": canceled["runId"]}) == stopped
        revoked = interview(
            {
                "action": "consent",
                "sessionId": session_id,
                "commandId": str(uuid4()),
                "expectedRevision": attached["revision"],
                "consent": {**consent, "execution": False},
            }
        )
        assert (
            new_run({**request, "requestId": str(uuid4())}, expected=(409,))["error"]
            == "session_ineligible"
        )
        interview(
            {
                "action": "delete",
                "sessionId": session_id,
                "commandId": str(uuid4()),
                "expectedRevision": revoked["revision"],
            }
        )
        assert (
            action({"action": "read", "runId": final["runId"]}, expected=(404,))["error"]
            == "not_found"
        )
        print(
            f"{language}: verified wrong result 3, expected 7. Corrected submission passed "
            f"{final['report']['total']} cases. "
            "Retry, ownership, limits, cancellation, provenance, verified attachment, "
            "consent revocation and deletion passed."
        )


if __name__ == "__main__":
    main()
