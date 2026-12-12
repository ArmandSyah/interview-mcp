import hashlib
import json
import os
import runpy
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

mode = runpy.run_path(
    str(Path(__file__).resolve().parents[1] / ".github/scripts/desktop-test-mode.py")
)["mode"]


@pytest.mark.parametrize(
    ("paths", "expected"),
    [
        (["README.md", "docs/windows-install.md", "docs/media/demo.gif"], "docs"),
        (["apps/desktop/README.md", "docs/system-design.md"], "docs"),
        (["problems/catalog/example.json", "site/practice/catalog.json"], "ordinary"),
        (
            ["apps/desktop/src/renderer/Editor.tsx", "apps/desktop/tests/e2e/editor.spec.ts"],
            "ordinary",
        ),
        (["apps/desktop/src/renderer/App.tsx", "docs/notes.md"], "full"),
        (["shared/editor/languages.ts"], "full"),
        (["server/desktop.py", "problems/catalog/example.json"], "full"),
        (["apps/desktop/tests/installers/windows-installer.spec.ts"], "full"),
        (["apps/desktop/tests/e2e/startup-recovery.spec.ts"], "full"),
        ([".github/workflows/desktop.yml", "README.md"], "full"),
        (["apps/desktop/package-lock.json"], "full"),
        (["docs/deployments/migration.sql"], "full"),
        (["docs/notes.md", "shared/coaching/turn.ts"], "full"),
        (["docs/media/video.mp4", "apps/desktop/src/main/service.ts"], "full"),
        (["apps/desktop/resources/README.md"], "full"),
        (["README.md", "site/practice/practice.mjs"], "ordinary"),
        (["reports/review.md", "docs/media/sample.png"], "docs"),
        ([], "full"),
    ],
)
def test_desktop_coverage_for_changed_paths(paths: list[str], expected: str) -> None:
    assert mode(paths) == expected


def workflow(name):
    path = Path(__file__).resolve().parents[1] / ".github/workflows" / f"{name}.yml"
    return yaml.load(path.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def test_windows_preview_uses_the_tested_installer():
    manual = workflow("windows-installer")
    assert set(manual["on"]) == {"workflow_dispatch"}
    call = manual["jobs"]["windows-installer"]
    assert call["uses"] == "./.github/workflows/desktop-windows.yml"
    assert call["with"] == {"preview_only": "true"}
    windows = workflow("desktop-windows")["jobs"]
    build = windows["windows-build"]
    assert [
        job
        for job, spec in windows.items()
        for step in spec["steps"]
        if "electron-builder" in step.get("run", "")
    ] == ["windows-build"]
    assert build["outputs"]["sha256"] == "${{ steps.installer.outputs.sha256 }}"
    assert any(
        s.get("id") == "installer" and s["run"] == "node scripts/windows-artifacts.mjs"
        for s in build["steps"]
    )
    upload = next(
        s["with"]
        for s in build["steps"]
        if s.get("with", {}).get("name") == "interview-workbench-windows"
    )
    assert "apps/desktop/release/*.exe" in upload["path"]
    for job, command in [
        ("windows-packaged", "windows-installer-action.ps1"),
        ("windows-installer", "playwright.installer.config.ts"),
    ]:
        spec = windows[job]
        assert spec["needs"] == "windows-build"
        steps = spec["steps"]
        download = next(
            i for i, s in enumerate(steps) if s.get("uses") == "actions/download-artifact@v4"
        )
        assert steps[download]["with"]["name"] == upload["name"]
        verify = next(
            i for i, s in enumerate(steps) if s.get("name") == "Verify the shared installer"
        )
        assert (
            steps[verify]["env"]["EXPECTED_INSTALLER_SHA256"]
            == "${{ needs.windows-build.outputs.sha256 }}"
        )
        # The install script rejects any executable outside the temporary test directory.
        assert "$installer = $setup[0].FullName" in steps[verify]["run"]
        assert "Get-FileHash -LiteralPath $installer -Algorithm SHA256" in steps[verify]["run"]
        assert "$actual -ne $env:EXPECTED_INSTALLER_SHA256" in steps[verify]["run"]
        execute = next(i for i, s in enumerate(steps) if command in s.get("run", ""))
        assert download < verify < execute
    preview = next(
        i
        for i, s in enumerate(steps)
        if s.get("with", {}).get("name") == "interview-workbench-windows-preview"
    )
    assert execute < preview
    assert "if" not in steps[preview]
    assert any(
        s.get("run") == "node scripts/windows-artifacts.mjs"
        and s.get("env") == steps[verify]["env"]
        for s in steps[execute + 1 : preview]
    )
    assert "windows-installer" in windows["windows"]["needs"]
    assert "needs.windows-installer.result" in windows["windows"]["steps"][0]["run"]


@pytest.mark.skipif(not shutil.which("node"), reason="The desktop script requires Node")
def test_windows_checksum_rejects_replaced_or_missing_build_output(tmp_path):
    root = Path(__file__).resolve().parents[1] / "apps/desktop"
    setup = tmp_path / "Workbench setup.exe"
    setup.write_bytes(b"preview fixture")
    digest = hashlib.sha256(setup.read_bytes()).hexdigest()
    output = tmp_path / "outputs"
    env = {**os.environ, "GITHUB_OUTPUT": str(output), "GITHUB_SHA": "1" * 40}
    cmd = ["node", "scripts/windows-artifacts.mjs", str(tmp_path)]
    subprocess.run(cmd, cwd=root, env=env, check=True)
    assert f"sha256={digest}" in output.read_text().splitlines()
    env["EXPECTED_INSTALLER_SHA256"] = digest
    subprocess.run(cmd, cwd=root, env=env, check=True)
    manifest = tmp_path / "build-info.json"
    assert json.loads(manifest.read_text())["sha256"] == digest
    assert (tmp_path / "SHA256SUMS.txt").read_text() == f"{digest}  {setup.name}\n"
    setup.write_bytes(b"changed after testing")
    for expected in (digest, ""):
        env["EXPECTED_INSTALLER_SHA256"] = expected
        result = subprocess.run(cmd, cwd=root, env=env, capture_output=True, text=True)
        assert result.returncode and "checksum" in result.stderr
        assert json.loads(manifest.read_text())["sha256"] == digest


def test_guide_changes_request_a_preview_without_the_other_platforms(tmp_path):
    jobs = workflow("desktop")["jobs"]
    select = next(s for s in jobs["desktop-scope"]["steps"] if s.get("id") == "select")
    assert (
        jobs["desktop-scope"]["outputs"]["preview_only"]
        == "${{ steps.select.outputs.preview_only }}"
    )
    assert (
        jobs["windows-tests"]["with"]["preview_only"]
        == "${{ needs.desktop-scope.outputs.preview_only == 'true' }}"
    )
    assert jobs["windows-tests"]["if"].endswith(
        "|| needs.desktop-scope.outputs.preview_only == 'true'"
    )
    assert jobs["windows"]["steps"][0]["env"]["MODE"].startswith(
        "${{ needs.desktop-scope.outputs.preview_only == 'true'"
    )
    for path in (
        "docs/windows-install.md",
        "apps/desktop/README.md",
        "docs/notes.md",
        "site/public/config.json",
        "server/main.py",
    ):
        output = tmp_path / "outputs"
        output.write_text("")
        env = {
            **os.environ,
            "GITHUB_EVENT_NAME": "pull_request",
            "HEAD_BRANCH": "feature",
            "GITHUB_OUTPUT": str(output),
            "GITHUB_STEP_SUMMARY": str(tmp_path / "summary"),
            "CHANGED": path,
            "MODE": mode([path]),
        }
        shell = 'python3() { echo "$MODE"; }\ngit() { echo "$CHANGED"; }\n'
        subprocess.run(
            ["bash", "-eo", "pipefail", "-c", shell + select["run"]], env=env, check=True
        )
        lines = output.read_text().splitlines()
        assert f"mode={env['MODE']}" in lines
        assert ("preview_only=true" in lines) == (
            path in {"docs/windows-install.md", "apps/desktop/README.md"}
        )
