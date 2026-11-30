"""The first page lists every published question. Details load on demand."""

import json

from tools.browser_catalog import OUTPUT, public_question, source_paths


def test_browser_export_matches_the_public_exercises() -> None:
    index = json.loads(OUTPUT.read_text(encoding="utf-8"))
    sources = source_paths()
    assert len(index) == len({p.stem for p in sources}) == 370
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
            "caseCount": len(source["examples"]),
        }
        assert "canonical_solution_md" not in row
        assert "test_cases" not in row
