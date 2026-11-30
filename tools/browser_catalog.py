"""Export the public worked examples and coaching material for browser practice."""

from __future__ import annotations

import argparse
import ast
import json
from pathlib import Path
from typing import Any

from server.sandbox.languages import (
    EXTENSIONS,
    PUBLIC_PROBLEMS,
    batch_program_parts,
    build_starter,
    signature_from_python,
)

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "site/practice/catalog.json"


def public_question(source: dict[str, Any]) -> dict[str, Any]:
    """Return the public brief, examples, and starters. Keep private grading cases off the site."""
    signature = signature_from_python(source["starter_code"]["python"])
    names = [name for name, _kind in signature.parameters]
    cases = []
    for example in source["examples"]:
        call = ast.parse(f"f({example['input']})", mode="eval").body
        if not isinstance(call, ast.Call):
            raise ValueError(f"Expected example arguments for {source['id']}")
        values = dict(zip(names, (ast.literal_eval(arg) for arg in call.args), strict=False))
        values.update({arg.arg: ast.literal_eval(arg.value) for arg in call.keywords if arg.arg})
        args = [values[name] for name in names]
        expected = ast.literal_eval(example["output"])
        if not any(
            case["input"] == args and case["expected"] == expected
            for case in source["test_cases"]["python"]
        ):
            raise ValueError(f"Example in {source['id']} has no matching test: {example}")
        cases.append({"input": args, "expected": expected})
    return {
        "id": source["id"],
        "title": source["title"],
        "difficulty": source["difficulty"].capitalize(),
        "topics": list(dict.fromkeys(source["tags"] + source["pattern_tags"])),
        "description": source["description_md"],
        "constraints": source["constraints"],
        "examples": source["examples"],
        "entrypoint": signature.name,
        "params": [{"name": name, "type": kind} for name, kind in signature.parameters],
        "returns": signature.result,
        "starters": {
            lang: build_starter(signature, lang, cases[0]["input"], cases[0]["expected"])
            for lang in EXTENSIONS
        },
        "cases": cases,
        "programs": {
            lang: batch_program_parts(signature, lang, [case["input"] for case in cases])
            for lang in ("cpp", "go", "java", "csharp", "rust")
        },
        "hints": source["fallback_hints"],
        "followups": source["follow_up_questions"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare with the checked-in catalog.")
    args = parser.parse_args()
    questions = []
    for problem_id in sorted(PUBLIC_PROBLEMS):
        source = json.loads((ROOT / "problems/examples" / f"{problem_id}.json").read_text())
        questions.append(public_question(source))
    text = json.dumps(questions, ensure_ascii=False, indent=2) + "\n"
    if args.check:
        if OUTPUT.read_text() != text:
            raise SystemExit("Browser catalog has changed. Run python -m tools.browser_catalog.")
    else:
        OUTPUT.write_text(text)


if __name__ == "__main__":
    main()
