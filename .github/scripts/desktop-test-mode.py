"""Choose the desktop suites for the full pull request diff. Unknown paths get full coverage."""

import os
import subprocess
import sys
from pathlib import PurePosixPath


def mode(paths: list[str]) -> str:
    result = "docs"
    for name in paths:
        path = PurePosixPath(name)
        if (
            (len(path.parts) == 1 and path.suffix == ".md")
            or name in {"apps/desktop/README.md", "apps/desktop/tests/README.md"}
            or (name.startswith(("docs/", "reports/")) and path.suffix == ".md")
        ):
            continue
        if name.startswith("docs/media/") and path.suffix in {".png", ".gif", ".mp4"}:
            continue
        if name in {"apps/desktop/src/renderer/index.tsx", "apps/desktop/src/renderer/App.tsx"}:
            return "full"
        if name.startswith("apps/desktop/tests/") and any(
            word in path.name
            for word in (
                "startup",
                "credential",
                "installer",
                "backend",
                "signed-update",
                "bundled-python",
            )
        ):
            return "full"
        # UI changes normally include their specs. Keep harness, installer and
        # diagnostics changes on the full path, along with all backend code.
        ordinary_spec = (
            name.startswith("apps/desktop/tests/e2e/") and name.endswith(".spec.ts")
        ) or (path.parent == PurePosixPath("apps/desktop/tests") and name.endswith(".test.ts"))
        if ordinary_spec or name.startswith(
            ("apps/desktop/src/renderer/", "problems/", "site/practice/")
        ):
            result = "ordinary"
        else:
            return "full"
    return result if paths else "full"


if __name__ == "__main__":
    base, head = sys.argv[1:]
    names = subprocess.check_output(
        ["git", "diff", "--no-renames", "--name-only", "-z", base, head, "--"]
    )
    print(mode([os.fsdecode(path) for path in names.split(b"\0") if path]))
