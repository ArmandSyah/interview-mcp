"""Check the process exit and result of ordinary grades from an installed Windows binary."""

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

executable = Path(sys.argv[1]).resolve(strict=True)


def grade(number: int) -> None:
    code = f"print(sum([{number}, 2, -1]))"
    expected = [f"{number + 1}\n", "", 0]
    result = subprocess.run(
        [str(executable), "--run-python-case"],
        input=code,
        text=True,
        capture_output=True,
        timeout=15,
        check=False,
    )
    if result.returncode or json.loads(result.stdout) != expected:
        raise AssertionError(
            f"{code}: expected exit 0 and {expected!r}, got exit {result.returncode}, "
            f"stdout={result.stdout!r}, stderr={result.stderr!r}"
        )


with ThreadPoolExecutor(max_workers=2) as executor:
    list(executor.map(grade, range(96)))
print("All 96 grades returned the expected result and exited successfully.")
