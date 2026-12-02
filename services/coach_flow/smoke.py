"""Send one synthetic example to a local runtime or the configured staging Edge."""

import argparse
import json
import os
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import uuid4

from .catalog import INDEX

PROBLEM = "0002-peak-signal-window"
PROMPTS = {"last-adjacent-pair", "intermediate-value", "boundary-check"}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None


def request(url, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    with build_opener(NoRedirect).open(
        Request(url, data=data, headers={"Content-Type": "application/json", **(headers or {})}),
        timeout=45,
    ) as response:
        return json.load(response)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--edge", action="store_true", help="Consume one sandbox coaching turn.")
    args = parser.parse_args()
    evidence = {
        "problemId": PROBLEM,
        "language": "python",
        "catalogVersion": json.loads(INDEX.read_bytes())[PROBLEM]["version"],
        "exampleIndex": 0,
        "outcome": "wrong_answer",
        "actualText": "3",
    }
    if not args.edge:
        url = "http://127.0.0.1:8080"
        if request(url + "/ping").get("status") != "Healthy":
            raise RuntimeError("Runtime is not healthy")
        decision = request(url + "/invocations", evidence)
    else:
        project = urlsplit(os.environ["COACH_SMOKE_PROJECT"])
        if (
            project.scheme != "https"
            or not project.hostname
            or not project.hostname.endswith(".supabase.co")
            or project.netloc != project.hostname
            or project.path not in ("", "/")
            or project.query
            or project.fragment
        ):
            raise ValueError("Use the HTTPS origin of the sandbox Supabase project")
        url = project.geturl().rstrip("/") + "/functions/v1/coach-turn"
        headers = {
            "Authorization": "Bearer " + os.environ["COACH_SMOKE_USER_TOKEN"],
            "apikey": os.environ["COACH_SMOKE_PUBLIC_KEY"],
        }
        turn, revision = str(uuid4()), str(uuid4())
        start = {
            **evidence,
            "operation": "start",
            "shareExample": True,
            "turnId": turn,
            "draftRevision": revision,
            "testedRevision": revision,
            "localAttemptId": str(uuid4()),
        }
        decision = request(url, start, headers)
        for _ in range(20):
            if decision.get("state") != "running":
                break
            time.sleep(2)
            decision = request(url, {"operation": "read", "turnId": turn}, headers)
        if (
            decision.get("state") != "ready"
            or decision["turnId"] != turn
            or decision["draftRevision"] != revision
        ):
            raise RuntimeError("No matching ready receipt")
        if (
            request(url, start, headers) != decision
            or request(url, {"operation": "read", "turnId": turn}, headers) != decision
        ):
            raise RuntimeError("Replay changed the saved result")
    if decision.get("promptId") not in PROMPTS or decision.get("promptVersion") != 1:
        raise RuntimeError("Unexpected prompt")
    print("Verified synthetic example:", decision["promptId"])


if __name__ == "__main__":
    try:
        main()
    except HTTPError as exc:
        raise SystemExit(f"Coaching request returned HTTP {exc.code}") from None
