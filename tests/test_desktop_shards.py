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


def test_discovery_rejects_duplicate_ids(tmp_path):
    first, second = score(1, 51, []), score(2, 49, [])
    write_inventory(tmp_path, first, second, first)
    for item in first, second:
        (tmp_path / f"installed-{item['current']}.json").write_text(json.dumps(item))
    with pytest.raises(ValueError, match="Duplicate test ID"):
        check(tmp_path, "installed", 2)


@pytest.mark.parametrize("total", [0, -1])
def test_empty_suite_cannot_pass(tmp_path, total):
    with pytest.raises(ValueError, match="at least one installed shard"):
        check(tmp_path, "installed", total)


@pytest.mark.parametrize("source_shards", [2, 3])
def test_each_platform_gates_installed_and_source_independently(tmp_path, source_shards):
    import subprocess
    import sys

    script = Path(__file__).resolve().parents[1] / ".github/scripts/check-desktop-shards.py"
    # A perfect installed run cannot hide a source failure below 99%.
    entries = []
    for index in range(1, source_shards + 1):
        item = score(index, 20, ["failed source case"] if index == 1 else [])
        item.update(suite="source", total=source_shards)
        entries.append(item)
        (tmp_path / f"source-{index}.json").write_text(json.dumps(item))
    write_inventory(tmp_path, *entries)
    (tmp_path / "installed-inventory.json").rename(tmp_path / "source-inventory.json")
    first, second = score(1, 100, []), score(2, 100, [])
    write_inventory(tmp_path, first, second)
    for item in first, second:
        (tmp_path / f"installed-{item['current']}.json").write_text(json.dumps(item))
    cmd = [sys.executable, str(script), str(tmp_path), "--installed", "2"]
    subprocess.run(cmd, check=True)
    result = subprocess.run(
        [*cmd, "--source", str(source_shards)], capture_output=True, text=True, check=False
    )
    assert result.returncode == 1 and "failed source case" in result.stdout, result
    assert "Gate **passed**" in result.stdout and "Gate **failed**" in result.stdout


@pytest.mark.parametrize(("other", "expected"), [(51, 0), (50, 1)])
def test_ordinary_mac_checks_installed_and_combined_coverage(tmp_path, other, expected):
    import subprocess
    import sys

    script = Path(__file__).resolve().parents[1] / ".github/scripts/check-desktop-shards.py"
    for suite in ("combined", "installed"):
        entries = [
            score(1, 48, ["one source failure"] if suite == "combined" else []),
            score(2, other, []),
        ]
        for entry in entries:
            entry["suite"] = suite
            (tmp_path / f"{suite}-{entry['current']}.json").write_text(json.dumps(entry))
        write_inventory(tmp_path, *entries)
        if suite == "combined":
            (tmp_path / "installed-inventory.json").rename(tmp_path / "combined-inventory.json")
    cmd = [sys.executable, str(script), str(tmp_path), "--installed", "2", "--combined"]
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    assert result.returncode == expected, result
    assert (
        "one source failure" in result.stdout and "Installed and remaining source" in result.stdout
    )
    (tmp_path / "combined-1.json").unlink()
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    assert result.returncode and "combined-1.json" in result.stderr
