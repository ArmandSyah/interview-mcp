"""Compare an exported Supabase version column with local SQL filenames, offline."""

import argparse
import csv
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import TextIO

MIGRATIONS = Path(__file__).resolve().parents[1] / "supabase/migrations"


def compare(history: TextIO, directory: Path) -> int:
    """Print differences and return 1 for a mismatch or 0 for identical, unique versions."""
    local: dict[str, list[str]] = defaultdict(list)
    for path in sorted(directory.glob("*.sql")):
        match = re.fullmatch(r"([0-9]{14})_.+\.sql", path.name)
        if not match or not path.is_file():
            raise ValueError(f"Invalid migration filename: {path.name}")
        local[match[1]].append(path.name)
    if not local:
        raise ValueError(f"No SQL migrations found in {directory}")

    exported: Counter[str] = Counter()
    reader = csv.reader(history, strict=True)
    for row in reader:
        if reader.line_num == 1 and row == ["version"]:
            continue
        if len(row) != 1 or not re.fullmatch("[0-9]{14}", row[0]):
            raise ValueError(f"Expected one 14-digit version on line {reader.line_num}")
        exported[row[0]] += 1
    if reader.line_num == 0:
        raise ValueError("Empty export. For a new project, supply the version header.")

    missing = local.keys() - exported.keys()
    unknown = exported.keys() - local.keys()
    latest = max(exported, default="")
    print(
        f"{sum(map(len, local.values()))} local files, {exported.total()} exported rows. "
        f"{len(local) - len(missing)} matched, {len(missing)} missing, {len(unknown)} unknown."
    )
    duplicates = False
    for version, files in local.items():
        if len(files) > 1:
            print(f"Duplicate local version: {version} ({', '.join(files)})")
            duplicates = True
    for version, count in sorted(exported.items()):
        if count > 1:
            print(f"Duplicate exported version: {version} ({count} rows)")
            duplicates = True
    for version in sorted(unknown):
        print(f"Unknown exported version: {version}")
    for version in sorted(missing):
        label = "Out of order" if version < latest else "Missing"
        for name in local[version]:
            print(f"{label}: {name}")
    return int(bool(missing or unknown or duplicates))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "history", help="One-column version CSV or one version per line. Use - for stdin."
    )
    args = parser.parse_args()
    try:
        if args.history == "-":
            return compare(sys.stdin, MIGRATIONS)
        with Path(args.history).open(encoding="utf-8-sig", newline="") as history:
            return compare(history, MIGRATIONS)
    except (OSError, ValueError, csv.Error) as error:
        parser.error(str(error))


if __name__ == "__main__":
    sys.exit(main())
