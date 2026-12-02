"""Generate the public system design catalog or export one starter diagram."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[2]))

from server.design.catalog import PROBLEMS  # noqa: E402

PUBLIC_FIELDS = {
    "id",
    "revision",
    "title",
    "difficulty",
    "tags",
    "brief_md",
    "requirements",
    "constraints",
    "scenarios",
    "rubric",
    "time_budget_minutes",
    "hints",
    "starter_diagram",
    "worked_design",
}


def export_diagram(question_id: str) -> str:
    diagram = PROBLEMS[question_id].starter_diagram
    if diagram is None:
        raise ValueError(f"{question_id} has no authored starter diagram")
    links = [diagram, *diagram.connections]
    labels = dict.fromkeys(name for link in links for name in (link.source, link.target))
    aliases = {name: f"n{index}" for index, name in enumerate(labels)}

    def label(text: str) -> str:
        return re.sub(r"[^\w ./,:()?-]", " ", text)

    lines = ["@startuml", "!pragma layout smetana", "left to right direction"]
    lines.extend(f'component "{label(name)}" as {alias}' for name, alias in aliases.items())
    lines.extend(
        f"{aliases[link.source]} --> {aliases[link.target]} : {label(link.label)}" for link in links
    )
    return "\n".join([*lines, "@enduml"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plantuml", metavar="QUESTION_ID", choices=PROBLEMS)
    args = parser.parse_args()
    if args.plantuml:
        try:
            print(export_diagram(args.plantuml))
        except ValueError as error:
            parser.error(str(error))
        sys.exit(0)
    briefs = [problem.model_dump(include=PUBLIC_FIELDS) for problem in PROBLEMS.values()]
    (HERE / "briefs.json").write_text(json.dumps(briefs, ensure_ascii=False, indent=2) + "\n")
