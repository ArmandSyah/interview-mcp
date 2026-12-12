import shlex
from pathlib import Path

import yaml

WORKFLOW = Path(__file__).resolve().parents[1] / ".github/workflows/desktop-linux.yml"


def test_linux_builds_one_backend_and_tests_it_in_the_package_job():
    jobs = yaml.load(WORKFLOW.read_text(), Loader=yaml.BaseLoader)["jobs"]
    builds = [
        job
        for job, config in jobs.items()
        for step in config["steps"]
        if step.get("run") == "npm run backend"
    ]
    assert builds == ["linux-package"]

    bundled = {"tests/bundled-python.test.ts", "tests/packaged-mcp.test.ts"}
    services = jobs["linux-services"]["steps"]
    service = next(s for s in services if s.get("run", "").startswith("npm test"))
    args = shlex.split(service["run"])
    assert args[:3] == ["npm", "test", "--"]
    assert args[3::2] == ["--exclude", "--exclude"]
    assert set(args[4::2]) == bundled
    assert any(s.get("env", {}).get("INTERVIEW_DESKTOP_TEST_MANAGED_SANDBOX") for s in services)

    package = jobs["linux-package"]["steps"]
    checks = [s for s in package if s.get("run", "").startswith("npm test")]
    assert len(checks) == 1
    check = checks[0]
    assert set(shlex.split(check["run"])[3:]) == {"--maxWorkers=1", *bundled}
    assert "continue-on-error" not in check
    assert check["if"] == "!cancelled() && steps.backend.outcome == 'success'"
    backend = next(s for s in package if s.get("id") == "backend")
    assert backend["run"] == "npm run backend"
    assert package.index(backend) < package.index(check)


def test_linux_backend_failure_keeps_uploaded_packages_testable_but_fails_the_gate():
    jobs = yaml.load(WORKFLOW.read_text(), Loader=yaml.BaseLoader)["jobs"]
    package = jobs["linux-package"]
    assert package["outputs"]["uploaded"] == "${{ steps.upload.outcome }}"
    upload = next(s for s in package["steps"] if s.get("id") == "upload")
    assert upload["uses"].startswith("actions/upload-artifact@")
    assert upload["with"]["name"] == "interview-workbench-linux"
    for name in ("linux-installed", "linux-offline"):
        assert jobs[name]["needs"] == "linux-package"
        assert (
            jobs[name]["if"] == "!cancelled() && needs.linux-package.outputs.uploaded == 'success'"
        )
    gate = jobs["linux"]
    assert gate["if"] == "!cancelled()"
    assert "linux-package" in gate["needs"]
    assert any(
        'test "${{ needs.linux-package.result }}" = success' in s.get("run", "")
        for s in gate["steps"]
    )
