"""Check the Python judge transport for each published grading case and worked example."""

from __future__ import annotations

import argparse
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from services.code_judge.worker import grade
from tools.browser_catalog import public_question, source_paths


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, default=2)
    args = parser.parse_args()
    runtime = Path(os.environ["IWB_JUDGE_RUNTIME_DIR"])

    def check(path: Path) -> tuple[int, int]:
        source = json.loads(path.read_text())
        public = public_question(source)
        cases = source["test_cases"]["python"]
        job = {
            "starter": source["starter_code"]["python"],
            "cases": cases,
            "examples": public["cases"],
        }
        # Known outputs qualify the transport and the comparator. This does not solve the exercise.
        code = f"def {public['entrypoint']}(*args):\n" + "".join(
            f"    if args == {tuple(case['input'])!r}: return {case['expected']!r}\n"
            for case in cases
        )
        report = grade(job, code, runtime, lambda _: True)
        if (
            report is None
            or not report["allPassed"]
            or len(report["cases"]) != len(public["cases"])
        ):
            raise AssertionError(f"{path.stem}: expected all {len(cases)} cases, got {report!r}")
        return len(cases), len(public["cases"])

    questions = cases = examples = 0
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for tested, worked in pool.map(check, source_paths()):
            questions += 1
            cases += tested
            examples += worked
    print(
        f"Passed fixture transport for {questions} questions, {cases} cases "
        f"and {examples} worked examples."
    )


if __name__ == "__main__":
    main()
