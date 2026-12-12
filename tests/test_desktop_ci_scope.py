import runpy
from pathlib import Path

import pytest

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
