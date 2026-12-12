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


_CASES = json.loads(Path(__file__).with_name("basics.json").read_text(encoding="utf-8"))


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
