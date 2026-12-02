"""Original public practice curriculum. No scraped interview questions."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from server.design.schemas import Criterion, DesignBrief, DesignProblem, DesignSummary

RUBRIC = [
    Criterion(
        key="requirements",
        title="Requirements",
        prompt="Which requirements will your design meet? Which ones are outside its scope?",
    ),
    Criterion(
        key="api",
        title="API and contracts",
        prompt=(
            "Trace one request from the caller to the response. What does a successful response "
            "promise?"
        ),
    ),
    Criterion(
        key="data",
        title="Data and ownership",
        prompt="Which service owns the current record? How do callers read and update it?",
    ),
    Criterion(
        key="capacity",
        title="Capacity assumptions",
        prompt=(
            "State the units for your estimates. Which estimate would change a design decision?"
        ),
    ),
    Criterion(
        key="tradeoffs",
        title="Decisions and tradeoffs",
        prompt="Which alternative did you consider? Under what conditions would you choose it?",
    ),
    Criterion(
        key="failure_modes",
        title="Failure modes",
        prompt=(
            "Trace a failure in one component. What does the user see, and how long can "
            "recovery take?"
        ),
    ),
]


_CASES: list[dict[str, object]] = [
    {
        "id": "design-link-aliases",
        "title": "Design a URL Shortener",
        "difficulty": "medium",
        "tags": ["read-heavy", "data-model", "caching"],
        "brief_md": (
            "A publisher prints a short link on a campaign poster. Design a URL shortener "
            "that lets the publisher set the destination and lets a visitor open it. Trace "
            "one redirect, then explain what changes when thousands of visitors scan that "
            "poster at once.\n\n"
            "Example 1. A visitor opens /summer on a new phone. The link is active. The "
            "visitor should reach the destination the publisher chose.\n\n"
            "Example 2. The publisher disables /summer just after a visitor opens it. A "
            "second visitor scans the poster. What can the second visitor see, and for how "
            "long?"
        ),
        "requirements": [
            "Create a short link for a destination URL. Redirect visitors who open that link.",
            "Let owners disable their links. Specify when visitors will see that change.",
            "Define the response for an unknown, expired, or disabled link.",
            "Only the customer who owns a link can manage it.",
        ],
        "constraints": [
            (
                "Expect 20 million redirects and 100,000 new links per day. Peak traffic "
                "reaches five times the average."
            ),
            (
                "At least 95% of redirects should take less than 150 milliseconds. Define where "
                "the measurement starts and ends."
            ),
            "Four engineers operate the first release in one region.",
            "Explain how the team can limit abuse with the resources it has.",
        ],
        "scenarios": [
            "One campaign receives 30% of all redirect traffic. What changes in your design?",
            (
                "The team must disable a malicious link within one minute. What happens to "
                "cached redirects?"
            ),
            (
                "The primary data store is unavailable for ten minutes. Which requests can "
                "still succeed?"
            ),
        ],
        "hints": [
            (
                "What response should a customer or visitor get when they create, open, or "
                "disable a link?"
            ),
            (
                "Which requests are frequent? Which ones need the latest value? Use those "
                "answers to decide what to cache."
            ),
            (
                "Trace a visitor's request after the owner disables a cached link. When does "
                "the redirect stop working?"
            ),
        ],
    },
    {
        "id": "design-request-admission",
        "title": "Design an API Rate Limiter",
        "difficulty": "hard",
        "tags": ["concurrency", "correctness", "rate-limiting"],
        "brief_md": (
            "A customer's API requests can arrive at any of 100 servers. Design a rate "
            "limiter that gives each customer a separate quota of 100 requests per second "
            "across all servers together.\n\n"
            "Example 1. Two customers each send their first request after an idle period. One "
            "customer's request should not consume the other customer's allowance.\n\n"
            "Example 2. A customer has one request left. Two servers receive a request from "
            "that customer at the same instant. Trace both decisions. What does each caller "
            "receive?"
        ),
        "requirements": [
            (
                "Keep each customer's requests within their quota. Define the response when a "
                "request exceeds the limit."
            ),
            (
                "Specify whether customers can send a burst of requests. Explain when capacity "
                "becomes available again."
            ),
            (
                "A customer has one request left and two servers receive requests at once. "
                "Which requests can proceed?"
            ),
            (
                "Let operators change one customer's limit without changing another customer's "
                "allowance."
            ),
        ],
        "constraints": [
            "Expect 50,000 checks per second across 100 API servers.",
            (
                "For a limit of 100 requests per second, specify exactly how time and bursts "
                "affect admission."
            ),
            "Keep the extra time for at least 95% of checks within 10 milliseconds.",
            "Clients can retry requests. Server clocks can disagree.",
        ],
        "scenarios": [
            (
                "Servers in one availability zone lose access to the shared count. How many "
                "requests can they accept?"
            ),
            "One customer generates half of all checks. How does this affect other customers?",
            (
                "An operator lowers a quota while servers are processing requests. When does "
                "the new limit apply?"
            ),
        ],
        "hints": [
            (
                "Which event uses one unit of quota? What must still hold when two servers "
                "check at the same time?"
            ),
            (
                "Trace a small burst and one retry. Where do the servers need to read or update "
                "counts?"
            ),
            (
                "During a network outage, how far could accepted traffic exceed the limit? "
                "Explain how the policy affects availability."
            ),
        ],
    },
    {
        "id": "design-notification-delivery",
        "title": "Design a Notification Service",
        "difficulty": "medium",
        "tags": ["queues", "idempotency", "retries"],
        "brief_md": (
            "A store sends order updates by email or mobile notification. Design a service "
            "that accepts the store's request and applies the customer's preferences. Trace "
            "one message from acceptance to the delivery provider.\n\n"
            "Example 1. A customer allows email and disables mobile notifications. The store "
            "requests an order update. Which channel can your service use, and what status "
            "can it report immediately?\n\n"
            "Example 2. The provider accepts an email, but its reply never reaches your "
            "service. The store retries the same update. Explain how you handle the retry and "
            "what you can tell the customer about delivery."
        ),
        "requirements": [
            "Accept notification requests and apply the customer's preferences.",
            (
                "Track request acceptance, provider acceptance, and failures. Record delivery "
                "when the provider supplies that information."
            ),
            "Set a limit on retries. Explain when a user might receive the same message twice.",
            (
                "Let operators investigate a failed request while keeping each customer's "
                "messages private."
            ),
        ],
        "constraints": [
            "Expect five million requests per day. Peak traffic reaches ten times the average.",
            "A transactional notification should normally reach a provider within 60 seconds.",
            (
                "Providers limit request rates and can fail temporarily. A timeout can leave "
                "the result unknown."
            ),
            "Some messages expire before they reach the user.",
        ],
        "scenarios": [
            "The main provider is unavailable for one hour. What happens to waiting messages?",
            (
                "A worker stops after the provider accepts a message but before the worker "
                "records success. What happens next?"
            ),
            (
                "A user disables mobile notifications while a message waits for delivery. Which "
                "preference applies?"
            ),
        ],
        "hints": [
            (
                "Which events can the service observe? How does provider acceptance differ from "
                "confirmed delivery?"
            ),
            (
                "How will a retry identify the original request? Which changes must survive a "
                "worker restart?"
            ),
            (
                "Trace a provider call that succeeds just before a worker stops. What can the "
                "service guarantee without a shared transaction?"
            ),
        ],
    },
    {
        "id": "design-following-feed",
        "title": "Design a Chronological Feed",
        "difficulty": "hard",
        "tags": ["fanout", "pagination", "read-write-tradeoffs"],
        "brief_md": (
            "A reader follows 200 accounts. Design a feed that lists the newest posts "
            "from those accounts first. Trace one post from "
            "publication to the first page. Ranking and advertising are outside the scope of "
            "the question.\n\n"
            "Example 1. Two followed accounts publish at the same timestamp. The first page "
            "ends after one of those posts. How will the reader get the other one on the next "
            "page?\n\n"
            "Example 2. A publisher deletes a post after a reader loads page one. What should "
            "that reader see on the next request if a cached page still contains the post?"
        ),
        "requirements": [
            "Let a publisher add a post and a reader request one page at a time.",
            "Define what readers see after a deletion, follow, or unfollow.",
            "Specify the order when timestamps match or clocks disagree.",
            "Keep private posts out of results, including results from a cache.",
        ],
        "constraints": [
            "Expect two million active users per day. Each opens the feed 20 times per day.",
            "A typical user follows 200 accounts. Some publishers have millions of followers.",
            (
                "Set a target for how quickly a post appears. Explain what readers see when the "
                "system misses that target."
            ),
            "A reader can request an older page while new posts arrive.",
        ],
        "scenarios": [
            (
                "A publisher posts several times to five million followers. Where does the "
                "extra work occur?"
            ),
            (
                "A reader unfollows an account between two page requests. What appears on the "
                "second page?"
            ),
            (
                "A worker handles a post after its author deletes it. How does the feed handle "
                "that update?"
            ),
        ],
        "hints": [
            (
                "Trace one page request. Which posts belong on the page, in what order, and who "
                "can see them?"
            ),
            (
                "Compare the work on a read with the work on a write. Repeat the comparison for "
                "a publisher with millions of followers."
            ),
            (
                "Trace a late update for a deleted post. Which record tells the reader whether "
                "the post is still visible?"
            ),
        ],
    },
    {
        "id": "design-object-vault",
        "title": "Design an Object Storage Service",
        "difficulty": "hard",
        "tags": ["storage", "integrity", "lifecycle"],
        "brief_md": (
            "A customer loses their connection halfway through a large upload. Design an "
            "object storage service that lets the customer resume uploads, download completed "
            "files, list files, and delete them.\n\n"
            "Example 1. A laptop uploads two parts of a file and disconnects during the "
            "third. On reconnect, how does the laptop tell which parts the service has "
            "received?\n\n"
            "Example 2. The upload finishes, but the final acknowledgement is lost. A second "
            "device tries to download the file. Explain how it can tell whether the complete "
            "file is ready."
        ),
        "requirements": [
            (
                "Let clients retry large uploads. Verify that the stored bytes match what the "
                "client sent."
            ),
            (
                "List a customer's completed objects. Check the caller's permission on every "
                "download."
            ),
            "Define what happens during an overwrite, a concurrent upload, and a deletion.",
            "Set a limit on storage used by incomplete or abandoned uploads.",
        ],
        "constraints": [
            "Store ten million objects. The average size is 20 MB and the maximum size is 5 GB.",
            "A client with an unreliable connection must be able to resume a large upload.",
            (
                "Start in one region. Set separate goals for keeping objects intact and serving "
                "requests."
            ),
            (
                "Specify when deleted objects become unavailable and how long the service "
                "retains their data."
            ),
        ],
        "scenarios": [
            (
                "A client finishes sending the bytes but times out before confirmation. What "
                "happens when it retries?"
            ),
            (
                "The service saves the metadata, but an operation on the object bytes fails. "
                "What can readers see?"
            ),
            (
                "A customer deletes an object while a download link is still valid. What "
                "happens when someone opens it?"
            ),
        ],
        "hints": [
            (
                "How can the service tell an incomplete upload from an object that is ready to "
                "download?"
            ),
            (
                "Trace a retry after a metadata update and after a data write. How can the "
                "service identify the same operation?"
            ),
            (
                "Trace a lost confirmation and a deletion separately. When can you verify the "
                "bytes, allow a download, and remove old data?"
            ),
        ],
    },
]


def _build(raw: dict[str, object]) -> DesignProblem:
    problem = DesignProblem.model_validate({"rubric": RUBRIC, **raw})
    serialized = json.dumps(
        problem.model_dump(exclude={"revision"}), sort_keys=True, separators=(",", ":")
    )
    problem.revision = hashlib.sha256(serialized.encode()).hexdigest()
    return problem


def _load_catalog() -> dict[str, DesignProblem]:
    problems = {problem.id: problem for problem in map(_build, _CASES)}
    folder = Path(__file__).with_name("curriculum")
    for source in sorted(folder.glob("*.json")):
        for record in json.loads(source.read_text(encoding="utf-8")):
            record["rubric"] = [
                {**criterion.model_dump(), "prompt": prompt}
                for criterion, prompt in zip(RUBRIC, record["rubric"], strict=True)
            ]
            problem = _build(record)
            if problem.id in problems:
                raise ValueError(f"Duplicate system design question {problem.id} in {source.name}")
            problems[problem.id] = problem
    return problems


PROBLEMS = _load_catalog()


def get_problem(problem_id: str) -> DesignProblem:
    problem = PROBLEMS.get(problem_id)
    if problem is None:
        problem = next((item for item in _installed_designs() if item.id == problem_id), None)
    if problem is None:
        raise ValueError("Design problem is not available.")
    return problem.model_copy(deep=True)


def brief(problem: DesignProblem) -> DesignBrief:
    return DesignBrief.model_validate(problem.model_dump(exclude={"hints", "worked_design"}))


def summaries() -> list[DesignSummary]:
    return [
        DesignSummary.model_validate(problem.model_dump())
        for problem in [*PROBLEMS.values(), *_installed_designs()]
    ]


def _installed_designs() -> list[DesignProblem]:
    from server.distribution.packs import active_manifests

    result = []
    for pack in active_manifests():
        for problem in pack.design:
            serialized = json.dumps(problem.model_dump(exclude={"revision"}), sort_keys=True)
            problem.revision = hashlib.sha256(serialized.encode()).hexdigest()
            result.append(problem)
    return result
