"""Exercise real Supabase Auth, the run API, database leases, and the isolated judge."""

from __future__ import annotations

import hashlib
import os
import time
from uuid import uuid4

import httpx

QUESTION = "0002-peak-signal-window"
WRONG = "def peak_signal_window(signals, size):\n    return 3\n"
CORRECT = (
    "def peak_signal_window(signals, size):\n"
    "    if size <= 0 or size > len(signals): return 0\n"
    "    total = best = sum(signals[:size])\n"
    "    for i in range(size, len(signals)):\n"
    "        total += signals[i] - signals[i-size]\n"
    "        best = max(best, total)\n"
    "    return best\n"
)


def main() -> None:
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
            for _ in range(120):
                current = action({"action": "read", "runId": job["runId"]})
                if current["status"] not in {"queued", "running"}:
                    assert current["status"] == "finished", current
                    return current
                time.sleep(0.25)
            raise TimeoutError("The judge did not finish within 30 seconds")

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
        assert "python" in action({"action": "capabilities"})["languages"]
        request = {
            "action": "create",
            "requestId": str(uuid4()),
            "problemId": QUESTION,
            "sessionId": session_id,
            "language": "python",
            "draftRevision": str(uuid4()),
            "source": WRONG,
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
            action({**request, "source": CORRECT}, expected=(409,))["error"] == "request_conflict"
        )
        for operation in ("read", "cancel"):
            assert (
                action({"action": operation, "runId": submitted["runId"]}, bob, (404,))["error"]
                == "not_found"
            )
        first = finish(submitted)
        case = first["report"]["cases"][0]
        assert (case["actual"], case["expected"], case["status"]) == (3, 7, "wrong_answer"), first
        corrected = new_run(
            {
                **request,
                "requestId": str(uuid4()),
                "attemptId": submitted["attemptId"],
                "draftRevision": str(uuid4()),
                "mode": "submit",
                "source": CORRECT,
            },
            expected=(202,),
        )
        final = finish(corrected)
        lookup = {"action": "latest", "problemId": QUESTION, "sessionId": session_id}
        assert action(lookup)["run"] == final
        assert action(lookup, bob)["run"] is None
        assert final["report"]["allPassed"], final
        report = final["report"]
        assert report["sourceDigest"] == hashlib.sha256(CORRECT.encode()).hexdigest()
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
                "source": "def peak_signal_window(*unused): return sum(range(10000000))",
            },
            expected=(202,),
        )
        stopped = action({"action": "cancel", "runId": canceled["runId"]})
        for _ in range(40):
            if stopped["status"] == "canceled":
                break
            time.sleep(0.2)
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
            f"Verified wrong result 3, expected 7. Corrected submission passed "
            f"{final['report']['total']} cases. "
            "Retry, ownership, limits, cancellation, provenance, verified attachment, "
            "consent revocation and deletion passed."
        )


if __name__ == "__main__":
    main()
