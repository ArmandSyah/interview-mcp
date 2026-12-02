"""Generate the design studio's built-in public brief catalog."""

from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[2]))

from server.design.catalog import PROBLEMS  # noqa: E402

PUBLIC_FIELDS = {
    "id",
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

if __name__ == "__main__":
    briefs = [problem.model_dump(include=PUBLIC_FIELDS) for problem in PROBLEMS.values()]
    (HERE / "briefs.json").write_text(json.dumps(briefs, ensure_ascii=False, indent=2) + "\n")
