"""Build offline files and a private SQL import from one access choice per question."""

from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]


def read(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def registry(root: Path) -> dict[str, dict[str, str]]:
    choices: dict[str, dict[str, str]] = read(root / "problems/access.json")
    for kind, source in (("coding", "catalog.json"), ("design", "design/briefs.json")):
        items = read(root / "site/practice" / source)
        ids = {item["id"] for item in items}
        if set(choices[kind]) != ids or len(items) != len(ids):
            raise ValueError(f"Check {kind} question IDs in problems/access.json")
        if not set(choices[kind].values()) <= {"free", "pro"}:
            raise ValueError(f"Choose free or pro for each {kind} question")
    return choices


def desktop_data(root: Path, stage: Path) -> list[tuple[str, str]]:
    """Select Free files for PyInstaller, including each record in mixed design packs."""
    choices = registry(root)
    entries = []
    for folder in ("examples", "catalog"):
        for path in sorted((root / "problems" / folder).glob("*.json")):
            if path.stem != read(path)["id"]:
                raise ValueError(f"Unexpected ID in {path}")
            if choices["coding"][path.stem] == "free":
                entries.append((str(path), f"problems/{folder}"))
    stage.mkdir(parents=True, exist_ok=True)
    design = root / "server/design"
    for source in [design / "basics.json", *sorted((design / "curriculum").glob("*.json"))]:
        items = [q for q in read(source) if choices["design"][q["id"]] == "free"]
        output = stage / source.name
        output.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")
        entries.append((str(output), source.parent.relative_to(root).as_posix()))
    return entries


def access_sql(root: Path) -> str:
    """Generate a private import for a trusted operator. Never publish this output."""
    choices = registry(root)
    practice = root / "site/practice"
    designs = {d["id"]: d for d in read(practice / "design/briefs.json")}
    guidance = {
        key: read(root / "shared/design" / f"{file}.json")
        for key, file in (
            ("check", "interview-checks"),
            ("example", "stage-examples"),
            ("prediction", "predictions"),
            ("trace", "original-traces"),
        )
    }
    rows = []
    for kind, questions in choices.items():
        for question, tier in questions.items():
            payload = None
            if tier == "pro":
                payload = (
                    read(practice / "questions" / f"{question}.json")
                    if kind == "coding"
                    else designs[question]
                )
                if kind == "coding" and payload.get("diagram"):
                    svg = (root / "problems/figures" / f"{question}.svg").read_bytes()
                    payload["diagram"]["svgBase64"] = base64.b64encode(svg).decode("ascii")
                if kind == "design":
                    payload["guidance"] = {
                        key: values[question]
                        for key, values in guidance.items()
                        if key != "trace" or question in values
                    }
                if payload["id"] != question:
                    raise ValueError(f"Question ID mismatch for {question}")
            rows.append(dict(kind=kind, problem_id=question, tier=tier, browser_payload=payload))
    data = json.dumps(rows).replace("'", "''")
    return f"""insert into iwb_private.question_access(kind,problem_id,tier,browser_payload)
select kind,problem_id,tier,browser_payload from jsonb_to_recordset('{data}'::jsonb)
as q(kind text,problem_id text,tier text,browser_payload jsonb)
on conflict(kind,problem_id) do update set
tier=excluded.tier,browser_payload=excluded.browser_payload;
"""


if __name__ == "__main__":
    print(access_sql(ROOT))
