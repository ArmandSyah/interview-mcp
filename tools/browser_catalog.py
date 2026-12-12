"""Export the public worked examples and coaching material for browser practice."""

from __future__ import annotations

import argparse
import ast
import inspect
import json
from pathlib import Path
from typing import Any

from server.sandbox.languages import (
    EXTENSIONS,
    JS_BIGINT_PARAMETERS,
    batch_program_parts,
    build_starter,
    signature_from_python,
)
from server.sandbox.runner import same_json_result

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "site/practice/catalog.json"
FIGURES = json.loads((ROOT / "problems/figures/index.json").read_text(encoding="utf-8"))


def source_paths() -> list[Path]:
    """List only the two public question directories used by the app."""
    return sorted(
        (
            path
            for folder in ("examples", "catalog")
            for path in (ROOT / "problems" / folder).glob("*.json")
        ),
        key=lambda path: path.stem,
    )


def example_value(node: ast.AST) -> Any:
    """Worked examples can use JSON or Python literals."""

    class JsonNames(ast.NodeTransformer):
        def visit_Name(self, name: ast.Name) -> ast.AST:
            constants = {"true": True, "false": False, "null": None}
            return ast.Constant(constants[name.id]) if name.id in constants else name

    return ast.literal_eval(JsonNames().visit(node))


def public_question(source: dict[str, Any]) -> dict[str, Any]:
    """Export the question, examples, and starters. Omit private grading cases."""
    signature = signature_from_python(source["starter_code"]["python"])
    names = [name for name, _kind in signature.parameters]
    parameters = inspect.Signature(
        [inspect.Parameter(name, inspect.Parameter.POSITIONAL_OR_KEYWORD) for name in names]
    )
    cases = []
    for number, example in enumerate(source["examples"], start=1):
        label = f"{source['id']} example {number}"
        call = ast.parse(f"f({example['input']})", mode="eval").body
        if not isinstance(call, ast.Call):
            raise ValueError(f"{label}: expected example arguments: {example['input']}")
        keywords = {arg.arg: example_value(arg.value) for arg in call.keywords if arg.arg}
        if len(keywords) != len(call.keywords):
            raise ValueError(f"{label}: repeated or expanded keyword: {example['input']}")
        try:
            bound = parameters.bind(*(example_value(arg) for arg in call.args), **keywords)
        except TypeError as exc:
            raise ValueError(f"{label}: {example['input']}: {exc}") from exc
        args = list(bound.arguments.values())
        expected = example_value(ast.parse(example["output"], mode="eval").body)
        if not any(
            same_json_result(case["input"], args) and same_json_result(case["expected"], expected)
            for case in source["test_cases"]["python"]
        ):
            raise ValueError(f"{label}: no matching grading case for {args!r} -> {expected!r}")
        cases.append({"input": args, "expected": expected})
    return {
        "id": source["id"],
        **({"diagram": FIGURES[source["id"]]} if source["id"] in FIGURES else {}),
        "title": source["title"],
        "difficulty": source["difficulty"].capitalize(),
        "topics": list(dict.fromkeys(source["tags"] + source["pattern_tags"])),
        "description": source["description_md"],
        "constraints": source["constraints"],
        "examples": source["examples"],
        "entrypoint": signature.name,
        "params": [{"name": name, "type": kind} for name, kind in signature.parameters],
        "returns": signature.result,
        **(
            {
                "bigintParameters": [
                    i
                    for i, name in enumerate(names)
                    if name in JS_BIGINT_PARAMETERS[signature.name]
                ]
            }
            if signature.name in JS_BIGINT_PARAMETERS
            else {}
        ),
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
    details = OUTPUT.parent / "questions"
    if not args.check:
        details.mkdir(exist_ok=True)
    expected_files = set()

    def publish(path: Path, value: object) -> None:
        text = json.dumps(value, ensure_ascii=False, indent=2) + "\n"
        if args.check:
            if not path.is_file() or path.read_text(encoding="utf-8") != text:
                raise SystemExit(f"Regenerate {path.name} with python -m tools.browser_catalog.")
        else:
            path.write_text(text, encoding="utf-8")

    index = []
    for path in source_paths():
        source = json.loads(path.read_text(encoding="utf-8"))
        row = public_question(source)
        expected_files.add(path.name)
        publish(details / path.name, row)
        index.append(
            {
                **{key: row[key] for key in ("id", "title", "difficulty", "topics")},
                "pattern": source["pattern_tags"][0],
                "caseCount": len(row["cases"]),
            }
        )
    for path in details.glob("*.json"):
        if path.name not in expected_files:
            if args.check:
                raise SystemExit(f"Unexpected question file: {path.name}")
            path.unlink()
    publish(OUTPUT, index)


if __name__ == "__main__":
    main()
