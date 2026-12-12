import json
import runpy
from pathlib import Path

import pytest

check = runpy.run_path(
    str(Path(__file__).resolve().parents[1] / ".github/scripts/check-desktop-shards.py")
)["check"]


def score(index, passed, failures):
    return {
        "suite": "installed",
        "current": index,
        "total": 2,
        "tests": [f"{index}-{i}" for i in range(passed + 10 + len(failures))],
        "passed": passed,
        "skipped": 10,
        "failures": failures,
    }


def write_inventory(directory, *scores):
    specs = [
        {"id": name, "title": name, "file": "gate.spec.ts"}
        for item in scores
        for name in item["tests"]
    ]
    listing = {"suites": [{"suites": [{"specs": specs}]}]}
    (directory / "installed-inventory.json").write_text(json.dumps(listing))


def test_reject_missing_case_even_when_all_shards_pass(tmp_path):
    first = score(1, 100, [])
    second = score(2, 100, [])
    write_inventory(tmp_path, first, second)
    first["tests"].pop()
    first["passed"] -= 1
    (tmp_path / "installed-1.json").write_text(json.dumps(first))
    (tmp_path / "installed-2.json").write_text(json.dumps(second))
    with pytest.raises(ValueError, match=r"Missing .*gate.spec.ts - 1-109"):
        check(tmp_path, "installed", 2)


@pytest.mark.parametrize(("other", "expected"), [(51, True), (50, False)])
def test_aggregate_excludes_skips_and_displays_failures(tmp_path, monkeypatch, other, expected):
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    (tmp_path / "installed-1.json").write_text(json.dumps(score(1, 48, ["Failed test"])))
    (tmp_path / "installed-2.json").write_text(json.dumps(score(2, other, [])))
    write_inventory(tmp_path, score(1, 48, ["Failed test"]), score(2, other, []))
    assert check(tmp_path, "installed", 2) is expected
    report = summary.read_text(encoding="utf-8")
    assert f"{48 + other}/{49 + other} passed" in report
    assert "20 skipped" in report
    assert "Failed test" in report


def test_reject_missing_shard(tmp_path):
    (tmp_path / "installed-1.json").write_text(json.dumps(score(1, 100, [])))
    with pytest.raises(FileNotFoundError):
        check(tmp_path, "installed", 2)


@pytest.mark.parametrize("field", ["tests", "suite", "total", "current", "passed"])
def test_reject_inconsistent_shards(tmp_path, field):
    first = score(1, 100, [])
    second = score(2, 100, [])
    second[field] = {"tests": first["tests"], "suite": "source"}.get(field, 1)
    (tmp_path / "installed-1.json").write_text(json.dumps(first))
    (tmp_path / "installed-2.json").write_text(json.dumps(second))
    with pytest.raises(ValueError):
        check(tmp_path, "installed", 2)
