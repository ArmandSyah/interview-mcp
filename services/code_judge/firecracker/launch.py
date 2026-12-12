"""One socket-activated jailer per case on a dedicated KVM host."""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

BASE = Path("/srv/iw-firecracker")
LIMIT = 512 * 1024
LANGUAGES = {"python", "java", "cpp", "csharp", "go", "rust", "javascript", "typescript"}


def configuration():
    return {
        "boot-source": {
            "kernel_image_path": "vmlinux",
            "boot_args": "console=ttyS0 reboot=k panic=1 pci=off root=/dev/vda ro init=/init",
        },
        "machine-config": {"vcpu_count": 1, "mem_size_mib": 1024},
        "drives": [
            {
                "drive_id": name,
                "path_on_host": name,
                "is_root_device": name == "rootfs",
                "is_read_only": name != "output",
            }
            for name in ("rootfs", "input", "output")
        ],
    }


def launch(packet: bytes) -> bytes:
    if len(packet) > LIMIT or not packet.endswith(b"\n"):
        raise ValueError("Invalid packet")
    body = json.loads(packet)
    if body["language"] not in LANGUAGES or not isinstance(body["program"], str):
        raise ValueError("Invalid program")
    # The host serializes cases under one reserved jail UID. Never use uid 0 for Firecracker.
    uid = int(os.environ["IWB_JAIL_UID"])
    if uid < 1000:
        raise ValueError("Invalid jail user")
    with tempfile.TemporaryDirectory(dir=BASE / "jails", prefix="case-") as folder:
        root = Path(folder) / "firecracker" / "vm" / "root"
        root.mkdir(parents=True)
        for name in ("vmlinux", "rootfs"):
            os.link(BASE / name, root / name)
        (root / "config.json").write_text(json.dumps(configuration()))
        (root / "input").write_bytes(packet.ljust(LIMIT, b"\0"))
        (root / "output").write_bytes(bytes(LIMIT))
        for name in ("input", "config.json", "output"):
            path = root / name
            os.chmod(path, 0o600 if name == "output" else 0o400)
            os.chown(path, uid, uid)
        args = [
            "/usr/local/bin/jailer",
            "--id",
            "vm",
            "--exec-file",
            "/usr/local/bin/firecracker",
            "--uid",
            str(uid),
            "--gid",
            str(uid),
            "--chroot-base-dir",
            folder,
            "--",
            "--no-api",
            "--config-file",
            "config.json",
        ]
        subprocess.run(
            args,
            check=True,
            timeout=24,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env={},
        )
        # Keep the reply bounded and never follow links from a writable jail.
        fd = os.open(root / "output", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as stream:
            reply = stream.readline(LIMIT)
        if not reply.endswith(b"\n"):
            raise ValueError("No guest reply")
        return reply


if __name__ == "__main__":
    try:
        sys.stdout.buffer.write(launch(sys.stdin.buffer.readline(LIMIT + 1)))
    except Exception:
        print('{"status":"unavailable"}')
