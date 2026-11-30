"""Keep the published browser exercises in sync with their reviewed worked examples."""

import json

from tools.browser_catalog import OUTPUT, PUBLIC_PROBLEMS, ROOT, public_question


def test_browser_export_matches_the_public_exercises() -> None:
    exported = json.loads(OUTPUT.read_text())
    assert [row["id"] for row in exported] == sorted(PUBLIC_PROBLEMS)
    for row in exported:
        path = ROOT / "problems/examples" / f"{row['id']}.json"
        source = json.loads(path.read_text())
        expected = public_question(source)
        # JSON converts tuples in the native harnesses to lists.
        assert row == json.loads(json.dumps(expected)), (
            f"Export for {row['id']} differs from the current brief or runner. "
            "Regenerate it with python -m tools.browser_catalog."
        )
        assert len(row["cases"]) == len(source["examples"])
        assert "canonical_solution_md" not in row
        assert "test_cases" not in row
