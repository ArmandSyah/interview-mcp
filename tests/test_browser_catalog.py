"""The browser index includes every published question. Details load on demand."""

import json
import re

import pytest

from tools.browser_catalog import OUTPUT, public_question, source_paths


def test_browser_export_matches_the_public_exercises() -> None:
    index = json.loads(OUTPUT.read_text(encoding="utf-8"))
    sources = source_paths()
    assigned = json.loads((OUTPUT.parents[2] / "problems/access.json").read_text())["coding"]
    assert len(index) == len(assigned) and {p.stem for p in sources} == set(assigned)
    assert [row["id"] for row in index] == [path.stem for path in sources]
    details = OUTPUT.parent / "questions"
    assert sorted(p.name for p in details.glob("*.json")) == [p.name for p in sources]
    for entry, path in zip(index, sources, strict=True):
        source = json.loads(path.read_text(encoding="utf-8"))
        row = json.loads((details / path.name).read_text(encoding="utf-8"))
        expected = public_question(source)
        assert row == json.loads(json.dumps(expected)), (
            f"Export for {path.stem} differs from its source. Run python -m tools.browser_catalog."
        )
        assert entry == {
            **{key: row[key] for key in ("id", "title", "difficulty", "topics")},
            "pattern": source["pattern_tags"][0],
            "caseCount": len(source["examples"]),
        }
        assert "canonical_solution_md" not in row
        assert "test_cases" not in row


def test_large_numeric_bounds_use_separators_or_superscripts() -> None:
    unformatted = re.compile(r"\b[1-9]\d{3,}\b|\b(?:2|10)(?:\^|\*\*)\d+")
    for path in source_paths():
        source = json.loads(path.read_text(encoding="utf-8"))
        for limit in source["constraints"]:
            assert not unformatted.search(limit), f"{path.stem} has an unformatted limit: {limit}"


@pytest.mark.parametrize(
    ("arguments", "answer", "reason"),
    [
        ("values=[True]", "1", "no matching grading case"),
        ("values=[1]", "true", "no matching grading case"),
        ("[1], 99", "1", "too many positional arguments"),
        ("values=[1], extra=99", "1", "unexpected keyword"),
        ("values=[1], values=[1]", "1", "repeated or expanded keyword"),
    ],
)
def test_export_rejects_an_example_the_grader_cannot_match(
    arguments: str, answer: str, reason: str
) -> None:
    question = {
        "id": "count-values",
        "starter_code": {"python": "def count_values(values: list[int]) -> int:\n    pass"},
        "examples": [{"input": arguments, "output": answer}],
        "test_cases": {"python": [{"input": [[1]], "expected": 1}]},
    }
    with pytest.raises(ValueError, match=f"count-values example 1: .*{reason}"):
        public_question(question)
