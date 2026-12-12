"""Compare the public browser app with the local release build."""

from __future__ import annotations

import argparse
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote, urljoin
from urllib.request import Request, urlopen

BUILD = Path(__file__).resolve().parents[1] / "site/dist/practice"
PUBLIC_URL = "https://armandsyah.github.io/interview-mcp/practice/"


def compare(path: Path, base: str) -> str | None:
    relative = path.relative_to(BUILD).as_posix()
    request = Request(
        urljoin(base, quote(relative)), headers={"User-Agent": "Workbench-release-check"}
    )
    try:
        with urlopen(request, timeout=30) as response:
            received = hashlib.file_digest(response, "sha256").hexdigest()
    except OSError as exc:
        return f"{relative}: {exc}"
    with path.open("rb") as source:
        expected = hashlib.file_digest(source, "sha256").hexdigest()
    if received != expected:
        return f"{relative}: expected SHA-256 {expected}, received {received}"
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default=PUBLIC_URL, help="URL of the practice directory")
    base = parser.parse_args().url.rstrip("/") + "/"
    if not (BUILD / "catalog.json").is_file():
        parser.exit(1, "Run npm run build from site before verifying the release.\n")

    files = sorted(path for path in BUILD.rglob("*") if path.is_file())
    with ThreadPoolExecutor(max_workers=5) as pool:
        failures = [error for error in pool.map(lambda path: compare(path, base), files) if error]
    if failures:
        parser.exit(1, "\n".join(failures) + "\n")

    catalog = json.loads((BUILD / "catalog.json").read_text())
    examples = sum(
        len(json.loads((BUILD / "questions" / (row["id"] + ".json")).read_text())["cases"])
        for row in catalog
        if row["tier"] == "free"
    )
    designs = json.loads((BUILD / "design/briefs.json").read_text())
    print(
        f"Verified {len(files)} deployed files at {base}\n"
        f"{len(catalog)} coding questions, {examples} worked examples, "
        f"and {len(designs)} system design questions."
    )


if __name__ == "__main__":
    main()
