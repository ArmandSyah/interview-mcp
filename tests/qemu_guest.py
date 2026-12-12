"""Boot a disposable QEMU guest for a fixed repository test program."""

import json
import os
import subprocess
from pathlib import Path

from server.sandbox.runner import parse_result


def guest_response(language: str, program: str):
    rootfs = Path(os.environ["IWB_QEMU_ROOTFS"]).resolve(strict=True)
    boot = Path(__file__).resolve().parents[1] / "services/code_judge/firecracker/boot.sh"
    result = subprocess.run(
        [
            "docker",
            "run",
            "-i",
            "--rm",
            "--pull=never",
            "--read-only",
            "--cap-drop=ALL",
            "--security-opt",
            "no-new-privileges",
            "--network",
            "none",
            "--cpus",
            "1",
            "--memory",
            "1536m",
            "--pids-limit",
            "48",
            "--tmpfs",
            "/tmp:rw,nosuid,nodev,size=8m",
            "--mount",
            f"type=bind,src={rootfs},dst=/rootfs,readonly",
            "--mount",
            f"type=bind,src={boot},dst=/boot.sh,readonly",
            "iw-qemu:local",
        ],
        input=json.dumps({"language": language, "program": program}) + "\n",
        capture_output=True,
        text=True,
        timeout=75,
    )
    evidence = (language, program, result.returncode, result.stdout[-500:], result.stderr[-500:])
    assert result.returncode == 0 and result.stdout.strip(), evidence
    line = result.stdout.strip().splitlines()[-1]
    assert line.startswith("{"), evidence
    return json.loads(line)


def execute(language: str, program: str):
    response = guest_response(language, program)
    evidence = (language, program, response)
    assert response.get("status") == "ok", evidence
    _, value, error = parse_result(response["stdout"])
    assert error is None, evidence
    return value
