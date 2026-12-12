"""The desktop bundle and the website respect the same per-question decisions."""

import base64
import json
from shutil import copytree

import pytest

from tools.question_access import ROOT, access_sql, desktop_data, registry


def test_mixed_catalog_build_excludes_pro_and_preserves_other_questions(tmp_path):
    coding = "0001-category-burst-window"
    design = "design-request-admission"
    choices = registry(ROOT)
    choices["coding"][coding] = "pro"
    choices["design"][design] = "pro"
    (tmp_path / "problems").mkdir()
    for folder in [
        "server/design",
        "shared/design",
        "site/practice",
        "problems/catalog",
        "problems/examples",
        "problems/figures",
    ]:
        copytree(ROOT / folder, tmp_path / folder)
    registry_path = tmp_path / "problems/access.json"
    registry_path.write_text(json.dumps(choices))
    entries = desktop_data(tmp_path, tmp_path / "stage")
    assert not any(coding in path for path, _ in entries)
    assert any("0002-peak-signal-window" in path for path, _ in entries)
    content = (tmp_path / "stage/basics.json").read_text()
    assert design not in content
    assert "design-link-aliases" in content
    sql = access_sql(tmp_path)
    assert coding in sql and design in sql and "cases" in sql and "brief_md" in sql
    assert "canonical_solution_md" not in sql and "test_cases" not in sql
    rows = json.loads(sql.split("jsonb_to_recordset('")[1].split("'::jsonb)")[0].replace("''", "'"))
    private = {row["problem_id"]: row["browser_payload"] for row in rows if row["browser_payload"]}
    assert set(private) == {coding, design}
    svg = base64.b64decode(private[coding]["diagram"]["svgBase64"])
    assert svg == (ROOT / "problems/figures" / f"{coding}.svg").read_bytes()
    for key, file in [
        ("check", "interview-checks"),
        ("example", "stage-examples"),
        ("prediction", "predictions"),
        ("trace", "original-traces"),
    ]:
        records = json.loads((ROOT / "shared/design" / f"{file}.json").read_text())
        assert private[design]["guidance"][key] == records[design]
    del choices["coding"][coding]
    registry_path.write_text(json.dumps(choices))
    with pytest.raises(ValueError, match="Check coding question IDs"):
        desktop_data(tmp_path, tmp_path / "stage")
