import subprocess
import sys
from io import StringIO
from pathlib import Path

import pytest

from tools.check_hosted_migrations import MIGRATIONS, compare


def test_december_12_history_finds_the_gap_before_the_latest_version() -> None:
    # Reproduce the same starting history as test_cloud_store's upgrade test.
    files = sorted(MIGRATIONS.glob("*.sql"))
    versions = [file.name[:14] for file in files]
    hosted = [v for v in versions if v <= "20261202145618" and v != "20261202141856"]
    assert len(hosted) == 24
    result = subprocess.run(
        [sys.executable, "-m", "tools.check_hosted_migrations", "-"],
        input="version\n" + "\n".join(reversed(hosted)),
        text=True,
        capture_output=True,
    )
    assert result.returncode == 1, result.stderr
    assert "24 matched" in result.stdout
    assert f"{len(files) - 24} missing" in result.stdout
    assert "Out of order: 20261202141856_interview_debriefs_and_run_allowance.sql" in result.stdout
    for file in files:
        assert (file.name in result.stdout) == (file.name[:14] not in hosted), file.name


def test_full_csv_export_matches_in_any_order(tmp_path: Path) -> None:
    versions = sorted((file.name[:14] for file in MIGRATIONS.glob("*.sql")), reverse=True)
    export = tmp_path / "versions.csv"
    export.write_text('\ufeff"version"\n' + "".join(f'"{version}"\n' for version in versions))
    result = subprocess.run(
        [sys.executable, "-m", "tools.check_hosted_migrations", str(export)],
        text=True,
        capture_output=True,
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert f"{len(versions)} matched, 0 missing" in result.stdout


def test_duplicate_and_unknown_versions_do_not_cancel_out(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    for name in ["20260101000000_first.sql", "20260101000000_second.sql", "20260102000000_new.sql"]:
        (tmp_path / name).touch()
    history = StringIO("20260101000000\n20260101000000\n20260103000000\n")
    assert compare(history, tmp_path) == 1
    output = capsys.readouterr().out
    assert "Duplicate local version: 20260101000000" in output
    assert "Duplicate exported version: 20260101000000" in output
    assert "Unknown exported version: 20260103000000" in output
    assert "Out of order: 20260102000000_new.sql" in output


@pytest.mark.parametrize(
    "contents", ["", "version,name\n", "version\n123\n", "20260101000000,extra"]
)
def test_invalid_exports_stop_the_check(contents: str) -> None:
    with pytest.raises(ValueError):
        compare(StringIO(contents), MIGRATIONS)


def test_empty_project_and_invalid_local_migration(tmp_path: Path) -> None:
    (tmp_path / "20260101000000_first.sql").touch()
    assert compare(StringIO("version\n"), tmp_path) == 1
    (tmp_path / "unversioned.sql").touch()
    with pytest.raises(ValueError, match=r"unversioned\.sql"):
        compare(StringIO("20260101000000\n"), tmp_path)


@pytest.mark.parametrize("duplicate", ["local", "exported"])
def test_duplicate_alone_blocks_a_match(tmp_path: Path, duplicate: str) -> None:
    (tmp_path / "20260101000000_first.sql").touch()
    history = "20260101000000\n"
    if duplicate == "local":
        (tmp_path / "20260101000000_second.sql").touch()
    else:
        history += history
    assert compare(StringIO(history), tmp_path) == 1


def test_malformed_csv_returns_an_input_error() -> None:
    result = subprocess.run(
        [sys.executable, "-m", "tools.check_hosted_migrations", "-"],
        input='version\n"20260101000000',
        text=True,
        capture_output=True,
    )
    assert result.returncode == 2, result.stderr
    assert "error:" in result.stderr
    assert result.stdout == ""
