import json
import runpy
import subprocess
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


@pytest.mark.parametrize(("suite", "total"), [("installed", 2), ("source", 3)])
def test_reject_missing_shard(tmp_path, suite, total):
    entries = [score(i, 100, []) for i in range(1, total + 1)]
    for entry in entries:
        entry.update(suite=suite, total=total)
        (tmp_path / f"{suite}-{entry['current']}.json").write_text(json.dumps(entry))
    write_inventory(tmp_path, *entries)
    if suite == "source":
        (tmp_path / "installed-inventory.json").rename(tmp_path / "source-inventory.json")
    assert check(tmp_path, suite, total)
    (tmp_path / f"{suite}-2.json").unlink()
    with pytest.raises(FileNotFoundError, match=f"{suite}-2.json"):
        check(tmp_path, suite, total)


@pytest.mark.parametrize(
    ("platform", "suite", "job", "gate"),
    [
        ("macos", "source", "source", "gate"),
        ("macos", "installed", "installed", "gate"),
        ("linux", "source", "linux-source", "linux"),
        ("linux", "installed", "linux-installed", "linux"),
        ("windows", "source", "windows-source", "windows"),
        ("windows", "installed", "windows-packaged", "windows"),
    ],
)
def test_retries_only_a_failed_score_upload(platform, suite, job, gate):
    jobs = workflow_config("desktop-" + platform)["jobs"]
    steps = jobs[job]["steps"]
    uploads = [s for s in steps if s.get("with", {}).get("name", "").startswith("desktop-score-")]
    first, retry = uploads
    assert first["uses"] == retry["uses"] == "actions/upload-artifact@v4"
    assert [s for s in steps if s.get("continue-on-error") == "true"] == [first]
    assert retry["if"] == f"steps.{first['id']}.outcome == 'failure'"
    assert "continue-on-error" not in retry
    assert retry["with"] == {**first["with"], "overwrite": "true"}
    assert first["with"]["if-no-files-found"] == "error"
    suite_env = jobs[job].get("env", {}).get("SUITE", "")
    files = first["with"]["path"].replace("${{ env.SUITE }}", suite_env)
    assert "apps/desktop/" + suite + "-${{ matrix.shard }}.json" in files
    assert "apps/desktop/" + suite + "-inventory.json" in files
    name = first["with"]["name"].replace("${{ env.SUITE }}", suite_env)
    assert name.endswith("-" + suite + "-${{ matrix.shard }}")
    assert job in jobs[gate]["needs"]
    if platform == "macos":
        assert jobs[gate]["needs"] == ["source", "installed"]


def test_mac_source_reports_use_the_upload_directory_for_both_config_locations():
    jobs = workflow_config("desktop-macos")["jobs"]
    steps = jobs["source"]["steps"]
    run = next(step for step in steps if step.get("name") == "Run source tests")
    upload = next(
        s["with"] for s in steps if "desktop-ui-results" in s.get("with", {}).get("name", "")
    )
    expected = "${{ github.workspace }}/" + upload["path"] + "/timings.json"
    assert run["env"]["PLAYWRIGHT_JSON_OUTPUT_NAME"] == expected
    for job, condition in [
        ("source", "matrix.shard == 1"),
        ("installed", "inputs.mode == 'ordinary' && matrix.shard == 1"),
    ]:
        startup = [s for s in jobs[job]["steps"] if "check-source-startup.py" in s.get("run", "")]
        assert [s.get("if") for s in startup] == [condition]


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


@pytest.mark.parametrize(
    ("workflow", "source_job", "build_job"),
    [
        ("desktop-windows.yml", "windows-source", "windows-build"),
        ("desktop-macos.yml", "source", "package"),
    ],
)
def test_service_shards_cover_every_file_except_the_two_package_checks(
    workflow, source_job, build_job
):
    import shlex

    import yaml

    root = Path(__file__).resolve().parents[1]
    jobs = yaml.load((root / ".github/workflows" / workflow).read_text(), Loader=yaml.BaseLoader)[
        "jobs"
    ]
    source = jobs[source_job]
    build = jobs[build_job]
    shards = source["strategy"]["matrix"]["shard"]
    assert shards == [str(i) for i in range(1, len(shards) + 1)]
    assert source["strategy"]["fail-fast"] == "false"
    source_tests = [s for s in source["steps"] if s.get("run", "").startswith("npm test ")]
    assert len(source_tests) == 1
    source_test = source_tests[0]
    assert source_test["if"] == "!cancelled() && steps.build.outcome == 'success'"
    assert any(s.get("id") == "build" for s in source["steps"])
    assert "continue-on-error" not in source_test
    command = source_test["run"].replace("${{ matrix.shard }}", "1")
    args = shlex.split(command)
    assert f"--shard=1/{len(shards)}" in args
    assert "--maxWorkers=1" in args
    excluded = {args[i + 1] for i, arg in enumerate(args) if arg == "--exclude"}
    assert excluded == {"tests/bundled-python.test.ts", "tests/packaged-mcp.test.ts"}
    assert all((root / "apps/desktop" / case).is_file() for case in excluded)

    # Only the package jobs build the backend used by these two tests.
    package_tests = [s for s in build["steps"] if s.get("run", "").startswith("npm test ")]
    bundled = [s for s in package_tests if "tests/" in s["run"]]
    assert len(bundled) == 1
    packaged = shlex.split(bundled[0]["run"])
    assert {arg for arg in packaged if arg.startswith("tests/")} == excluded
    assert "--maxWorkers=1" in packaged
    if workflow == "desktop-macos.yml":
        # Ordinary Mac runs have no source jobs, so the build runs all service tests once.
        assert source["if"] == "inputs.mode == 'full'"
        assert bundled[0]["if"] == source["if"]
        assert [s.get("if") for s in package_tests if s["run"] == "npm test -- --maxWorkers=1"] == [
            "inputs.mode == 'ordinary'"
        ]
    else:
        assert len(package_tests) == 1


def test_linux_offline_failure_cannot_skip_installed_shards_or_pass_the_gate():
    import yaml

    workflow = Path(__file__).resolve().parents[1] / ".github/workflows/desktop-linux.yml"
    jobs = yaml.load(workflow.read_text(), Loader=yaml.BaseLoader)["jobs"]
    offline = jobs["linux-offline"]
    installed = jobs["linux-installed"]
    assert offline["needs"] == installed["needs"] == "linux-package"
    assert "linux-offline" in jobs["linux"]["needs"]
    assert any("needs.linux-offline.result" in s.get("run", "") for s in jobs["linux"]["steps"])
    assert any("test-offline-linux.sh" in s.get("run", "") for s in offline["steps"])
    assert not any("test-offline-linux.sh" in s.get("run", "") for s in installed["steps"])
    for job in (offline, installed):
        assert any("dpkg-deb --extract" in s.get("run", "") for s in job["steps"])


def test_linux_coverage_uses_every_shard_and_runs_interviews_after_ui_failures():
    import yaml

    workflow = Path(__file__).resolve().parents[1] / ".github/workflows/desktop-linux.yml"
    jobs = yaml.load(workflow.read_text(), Loader=yaml.BaseLoader)["jobs"]
    gate = next(
        step["run"]
        for step in jobs["linux"]["steps"]
        if "check-desktop-shards.py" in step.get("run", "")
    )
    for suite in ("source", "installed"):
        job = jobs["linux-" + suite]
        assert job["strategy"]["fail-fast"] == "false"
        assert job["strategy"]["matrix"]["shard"] == ["1", "2", "3"]
        assert f"--{suite} 3" in gate
        ui = next(step for step in job["steps"] if "test:desktop:ci" in step.get("run", ""))
        assert "--shard=${{ matrix.shard }}/3 " in ui["run"]
    installed = jobs["linux-installed"]["steps"]
    resume = [step for step in installed if "check-local-interview" in step.get("run", "")]
    assert len(resume) == 1
    assert (
        resume[0]["if"] == "!cancelled() && matrix.shard == 3 && steps.runtime.outcome == 'success'"
    )
    assert any(step.get("id") == "runtime" for step in installed)
    for args in (
        "",
        " --mock",
        " --debrief",
        " --coding python --runner piston",
        " --mock --coding python --runner piston",
    ):
        assert f"node scripts/check-local-interview.mjs{args} || failed=1" in resume[0]["run"]


def workflow_config(name):
    import yaml

    workflow = Path(__file__).resolve().parents[1] / ".github/workflows" / f"{name}.yml"
    return yaml.load(workflow.read_text(), Loader=yaml.BaseLoader)


def assert_queue(config):
    assert config["cancel-in-progress"] == "false"
    assert config.get("queue", "single") == "single"
    assert "github.workflow" in config["group"]
    assert "github.event.pull_request.number || github.run_id" in config["group"]


def test_platforms_queue_independently_without_canceling_active_suites():
    desktop = workflow_config("desktop")
    assert "concurrency" not in desktop
    jobs = desktop["jobs"]
    groups = set()
    for platform in ("linux", "windows", "macos-arm64", "macos-x64"):
        suite = jobs[f"{platform}-tests"]
        assert suite["needs"] == "desktop-scope"
        condition = "needs.desktop-scope.outputs.mode != 'docs'"
        if platform == "windows":
            condition += " || needs.desktop-scope.outputs.preview_only == 'true'"
        assert suite["if"] == condition
        assert_queue(suite["concurrency"])
        groups.add(suite["concurrency"]["group"])
        name = "desktop-" + platform.split("-")[0]
        assert suite["uses"] == f"./.github/workflows/{name}.yml"
        workflow = workflow_config(name)
        assert "workflow_call" in workflow["on"]
        assert all("concurrency" not in job for job in workflow["jobs"].values())
        probe = f"{platform}-cancellation"
        gate = jobs[platform]
        assert gate["needs"] == ["desktop-scope", f"{platform}-tests", probe]
        assert jobs[probe]["needs"] == ["desktop-scope", f"{platform}-tests"]
        assert jobs[probe]["permissions"] == {"pull-requests": "read"}
        assert jobs[probe]["if"] == (
            "!cancelled() && github.event_name == 'pull_request' && "
            "needs.desktop-scope.result == 'success' && "
            f"needs.{platform}-tests.result == 'cancelled'"
        )
        assert jobs[probe]["outputs"] == {"superseded": "${{ steps.head.outputs.superseded }}"}
        assert jobs[probe]["steps"] == jobs["linux-cancellation"]["steps"]
        assert gate["if"] == (
            "!cancelled() && (github.event_name != 'workflow_dispatch' || !inputs.piston_languages)"
            f" && !(needs.{probe}.result == 'success' && "
            f"needs.{probe}.outputs.superseded == 'true')"
        )
        step = gate["steps"][0]
        assert step["env"]["TEST_RESULT"] == "${{ needs." + platform + "-tests.result }}"
        assert step["run"] == jobs["linux"]["steps"][0]["run"]
    assert len(groups) == 4


@pytest.mark.parametrize(
    ("tested", "current", "api_exit", "lookup_ok", "superseded"),
    [
        ("a" * 40, "b" * 40, 0, True, True),
        ("a" * 40, "a" * 40, 0, True, False),
        ("a" * 40, "", 0, False, False),
        ("a" * 40, "x" * 40, 0, False, False),
        ("a" * 40, "b" * 40, 1, False, False),
        ("", "b" * 40, 0, False, False),
    ],
)
def test_only_a_verified_new_pr_head_can_skip_a_cancelled_gate(
    tmp_path, tested, current, api_exit, lookup_ok, superseded
):
    jobs = workflow_config("desktop")["jobs"]
    step = jobs["linux-cancellation"]["steps"][0]
    assert step["env"]["TESTED_HEAD"] == "${{ github.event.pull_request.head.sha }}"
    assert step["env"]["PR_NUMBER"] == "${{ github.event.pull_request.number }}"
    output = tmp_path / "output"
    output.touch()
    mock = """
    gh() {
      [[ "$*" == 'api repos/owner/repo/pulls/97 --jq .head.sha' ]] || return 2
      echo "$CURRENT"
      return "$API_EXIT"
    }
    """
    result = subprocess.run(
        ["bash", "-e", "-c", mock + step["run"]],
        env={
            "GITHUB_OUTPUT": str(output),
            "GITHUB_REPOSITORY": "owner/repo",
            "PR_NUMBER": "97",
            "TESTED_HEAD": tested,
            "CURRENT": current,
            "API_EXIT": str(api_exit),
        },
        capture_output=True,
        text=True,
    )
    assert output.read_text().splitlines() == (["superseded=true"] if superseded else []), result
    assert (result.returncode == 0) == lookup_ok, result


@pytest.mark.parametrize(
    ("scope", "mode", "tests", "passed"),
    [
        ("success", "full", "success", True),
        ("success", "docs", "skipped", True),
        ("success", "ordinary", "skipped", False),
        ("success", "full", "failure", False),
        ("success", "ordinary", "cancelled", False),
        ("success", "full", "cancelled", False),
        ("failure", "docs", "skipped", False),
    ],
)
def test_platform_gate_rejects_incomplete_results(scope, mode, tests, passed):
    gate = workflow_config("desktop")["jobs"]["linux"]["steps"][0]
    result = subprocess.run(
        ["bash", "-e", "-c", gate["run"]],
        env={"SCOPE_RESULT": scope, "MODE": mode, "TEST_RESULT": tests},
    )
    assert (result.returncode == 0) == passed, result


def test_recordings_queue_by_os_and_installer_has_its_own_queue():
    recordings = workflow_config("frontend-evidence")
    assert "concurrency" not in recordings
    job = recordings["jobs"]["walkthroughs"]
    queue = job["concurrency"]
    assert_queue(queue)
    assert "matrix.os" in queue["group"] and "matrix.shard" in queue["group"]
    matrix = job["strategy"]["matrix"]
    assert matrix["shard"] == ["1", "2"]
    assert matrix["include"] == [
        {"shard": "1", "selection": "--test-list-invert"},
        {"shard": "2", "selection": "--test-list"},
    ]
    assert job["strategy"]["fail-fast"] == "false"
    commands = [s["run"] for s in job["steps"] if s.get("name", "").startswith("Record ")]
    assert len(commands) == 2
    manifest = "scripts/long-walkthroughs.txt"
    assert all(cmd.endswith("${{ matrix.selection }} " + manifest) for cmd in commands)
    desktop = Path(__file__).resolve().parents[1] / "apps/desktop"
    longest = set((desktop / manifest).read_text().splitlines())
    assert longest == {"practice-queue.spec.ts", "whiteboard.spec.ts"}
    assert longest < {p.name for p in (desktop / "tests/evidence").glob("*.spec.ts")}
    setup = [s.get("run", "") for s in job["steps"]]
    assert any(cmd.startswith("uv sync --frozen") for cmd in setup)
    assert "npm run build" in setup and "npm run backend" not in setup
    uploads = [s for s in job["steps"] if s.get("uses", "").startswith("actions/upload-artifact")]
    assert len(uploads) == 2
    for step in uploads:
        assert "${{ runner.os }}-${{ matrix.shard }}" in step["with"]["name"]
    assert_queue(workflow_config("windows-installer")["concurrency"])


def test_linux_selects_the_sandbox_from_the_same_ui_group_without_filtering_tests():
    jobs = workflow_config("desktop-linux")["jobs"]
    for suite in ("source", "installed"):
        job = jobs[f"linux-{suite}"]
        assert job["env"]["SUITE"] == suite
        steps = job["steps"]
        ids = {step["id"]: step for step in steps if "id" in step}
        selection = ids["selection"]
        assert "--list --shard=${{ matrix.shard }}/3 --reporter=json" in selection["run"]
        assert "scripts/needs-piston.mjs" in selection["run"]
        assert ids["sandbox"]["if"] == "steps.selection.outputs.piston != 'false'"
        assert ids["runtime"]["if"] == "steps.sandbox.outcome == 'success'"
        ui = next(step for step in steps if "test:desktop:ci" in step.get("run", ""))
        assert "if" not in ui
        assert ui["env"]["INTERVIEW_DESKTOP_TEST_PISTON"] == "1"
        assert selection["env"]["INTERVIEW_DESKTOP_TEST_PISTON"] == "1"


def test_optional_piston_debugger_jobs_build_the_editor_and_cover_each_language_once():
    job = workflow_config("desktop")["jobs"]["piston-languages"]
    groups = job["strategy"]["matrix"]["languages"]
    languages = [lang for group in groups for lang in group.split(",")]
    assert sorted(languages) == [
        "cpp",
        "csharp",
        "go",
        "java",
        "javascript",
        "python",
        "rust",
        "typescript",
    ]
    steps = job["steps"]
    setup = next(s for s in steps if "npm run build" in s.get("run", ""))
    tests = next(s for s in steps if "managed-sandbox.integration" in s.get("run", ""))
    assert steps.index(setup) < steps.index(tests)
    assert "npm run install:electron" in setup["run"]
    assert "xvfb-run" in tests["run"]
    assert tests["env"]["INTERVIEW_TEST_DEBUGGER_UI"] == "1"
    assert tests["env"]["INTERVIEW_DESKTOP_TEST_SANDBOX_LANGUAGES"] == "${{ matrix.languages }}"
