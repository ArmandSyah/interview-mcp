"""Run the judge for a local Playwright interview with QEMU or Piston."""

import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from services.code_judge import smoke, worker
from tests.qemu_guest import execute


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("language", choices=worker.PROBES)
    parser.add_argument("runner", choices=["qemu", "piston"])
    parser.add_argument("--drafts", action="store_true")
    args = parser.parse_args()
    if args.drafts:
        print(json.dumps(smoke.drafts(args.language)))
        return
    project = urlsplit(os.environ["SUPABASE_URL"])
    if project.hostname != "127.0.0.1" or project.scheme != "http":
        raise ValueError("The local test requires a loopback database.")
    worker.EXTENSIONS = {args.language: worker.EXTENSIONS[args.language]}
    if args.runner == "qemu":
        Path(os.environ["IWB_QEMU_ROOTFS"]).resolve(strict=True)
        worker.run_program = lambda language, program: {"actual": execute(language, program)}
    else:
        from server.main import PYTHON_VERSION
        from server.sandbox.client import PistonClient
        from server.sandbox.languages import PISTON_VERSIONS
        from server.sandbox.runner import parse_result

        client = PistonClient("http://127.0.0.1:2000", timeout_s=25)

        def piston(language: str, program: str):
            response = client.execute(
                language=language,
                version=PISTON_VERSIONS.get(language, PYTHON_VERSION),
                code=program,
            )
            _, value, error = parse_result(response.stdout)
            if response.exit_code or error:
                raise RuntimeError(error or response.stderr)
            return {"actual": value}

        worker.run_program = piston
    grader = {**worker.installed_grader(), "runtime": args.runner}
    worker.installed_grader = lambda: grader
    worker.main()


if __name__ == "__main__":
    main()
