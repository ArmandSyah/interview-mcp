import runpy
from fnmatch import fnmatchcase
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


@pytest.mark.parametrize("event", ["push", "pull_request"])
def test_windows_preview_tracks_external_installer_inputs(event: str) -> None:
    root = Path(__file__).resolve().parents[1]
    workflow = root / ".github/workflows/windows-installer.yml"
    events = yaml.load(workflow.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)["on"]
    paths = events[event]["paths"]
    # The desktop build imports these files from outside apps/desktop.
    inputs = [
        "tools/__init__.py",
        "tools/question_access.py",
        "LICENSE",
        "site/src/config.js",
        "site/src/config.d.ts",
        "site/public/config.json",
        "site/public/appearance.css",
        "site/public/appearance.js",
        "site/public/fonts/Roboto-LICENSE.txt",
        "site/public/fonts/roboto-latin-wght-normal.woff2",
        "site/practice/choice.css",
        "site/practice/provider-chat.css",
        "site/practice/provider-chat.d.mts",
        "site/practice/provider-chat.mjs",
        "site/practice/catalog.json",
        "site/practice/design/briefs.json",
        "docs/windows-install.md",
    ]
    missing = [name for name in inputs if not any(fnmatchcase(name, path) for path in paths)]
    assert not missing, f"Windows preview skips {event} changes to {missing}"
