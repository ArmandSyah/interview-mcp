"""Apply the pass rate to each complete desktop suite, independently of shard size."""

import argparse
import json
import os
import sys
from pathlib import Path


def inventory(suites):
    for group in suites:
        for spec in group.get("specs", []):
            yield spec["id"], f"{spec['file']} - {spec['title']}"
        yield from inventory(group.get("suites", []))


def check(directory: Path, suite: str, total: int) -> bool:
    if total < 1:
        raise ValueError(f"Expected at least one {suite} shard")
    seen = set()
    passed = skipped = 0
    failures = []
    for current in range(1, total + 1):
        path = directory / f"{suite}-{current}.json"
        score = json.loads(path.read_text(encoding="utf-8"))
        if (score["suite"], score["current"], score["total"]) != (suite, current, total):
            raise ValueError(f"Unexpected suite or shard in {path}")
        tests = score["tests"]
        if seen.intersection(tests) or len(set(tests)) != len(tests):
            raise ValueError(f"Repeated test in {path}")
        seen.update(tests)
        count = score["passed"] + len(score["failures"])
        if count <= 0 or count + score["skipped"] != len(tests):
            raise ValueError(f"Incomplete test counts in {path}")
        passed += score["passed"]
        skipped += score["skipped"]
        failures.extend(score["failures"])

    listing = json.loads((directory / f"{suite}-inventory.json").read_text(encoding="utf-8"))
    discovered = list(inventory(listing["suites"]))
    expected = dict(discovered)
    if len(expected) != len(discovered):
        raise ValueError(f"Duplicate test ID in {suite} discovery")
    missing = sorted(expected[test] for test in expected.keys() - seen)
    extra = sorted(seen - expected.keys())
    if missing or extra:
        raise ValueError(f"{suite} tests differ from discovery. Missing {missing}. Extra {extra}.")

    executed = passed + len(failures)
    success = passed * 100 >= executed * 99
    label = (
        "Installed and remaining source cases"
        if suite == "combined"
        else f"{suite.capitalize()} app"
    )
    summary = (
        f"### {label}\n\n"
        f"Gate **{'passed' if success else 'failed'}** · {passed}/{executed} passed · "
        f"{len(failures)} failed · {skipped} skipped. Required pass rate is 99%.\n\n"
    )
    summary += "".join(f"    {name}\n" for name in failures)
    print(summary)
    if destination := os.environ.get("GITHUB_STEP_SUMMARY"):
        with Path(destination).open("a", encoding="utf-8") as output:
            output.write(summary)
    return success


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--installed", type=int, required=True)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--source", type=int)
    modes.add_argument("--combined", action="store_true")
    args = parser.parse_args()
    results = [check(args.folder, "installed", args.installed)]
    if args.source is not None:
        results.append(check(args.folder, "source", args.source))
    if args.combined:
        results.append(check(args.folder, "combined", args.installed))
    sys.exit(0 if all(results) else 1)
