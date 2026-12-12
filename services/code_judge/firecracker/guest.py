#!/usr/bin/python3 -I
"""PID 1 inside a disposable guest with a read-only root and no network interface."""

import json
import os
import resource
import subprocess
from pathlib import Path

# All names and shell commands are fixed by the guest image.
COMMANDS = {
    "python": ("solution.py", "python3 -I solution.py"),
    "cpp": ("solution.cpp", "g++ -std=c++17 solution.cpp -o app && ./app"),
    "go": ("solution.go", "go run solution.go"),
    # Redirect C# and TypeScript compiler diagnostics. Only program output belongs on stdout.
    "csharp": (
        "solution.cs",
        "mcs -debug -r:System.Numerics solution.cs >&2 && "
        "mono --debug --optimize=-inline solution.exe",
    ),
    "java": ("Main.java", "javac Main.java && java -Xmx256m Main"),
    "rust": ("solution.rs", "rustc --edition=2021 solution.rs -o app && ./app"),
    "javascript": ("solution.js", "node solution.js"),
    "typescript": (
        "solution.ts",
        "node --jitless /usr/bin/tsc --target es2020 --lib es2020 --skipLibCheck "
        "--sourceMap console.d.ts solution.ts >&2 && node --enable-source-maps solution.js",
    ),
}


def limits():
    for key, value in (
        (resource.RLIMIT_FSIZE, 16 << 20),
        (resource.RLIMIT_CPU, 12),
        (resource.RLIMIT_NOFILE, 128),
        (resource.RLIMIT_NPROC, 96),
        (resource.RLIMIT_CORE, 0),
    ):
        resource.setrlimit(key, (value, value))


def run():
    with open("/dev/vdb", "rb") as request:
        payload = json.loads(request.readline(512 * 1024))
    filename, command = COMMANDS[payload["language"]]
    os.chdir("/tmp")
    Path(filename).write_text(payload["program"])
    if payload["language"] == "typescript":
        # Load the server runtime types without the browser DOM library.
        Path("console.d.ts").write_text(
            "declare const console: { log(...args: unknown[]): void; "
            "warn(...args: unknown[]): void; error(...args: unknown[]): void };"
        )
    with open("stdout", "w+b") as out, open("stderr", "w+b") as err:
        try:
            proc = subprocess.run(
                ["/bin/sh", "-c", command],
                stdin=subprocess.DEVNULL,
                stdout=out,
                stderr=err,
                user=65534,
                group=65534,
                extra_groups=(),
                preexec_fn=limits,
                timeout=16,
                env={
                    "HOME": "/tmp",
                    "PATH": "/usr/local/bin:/usr/bin:/bin",
                    "GOCACHE": "/tmp/go-cache",
                    "GOPROXY": "off",
                    "LANG": "C.UTF-8",
                },
            )
        except subprocess.TimeoutExpired:
            return {"status": "timeout"}
        out.seek(0)
        err.seek(0)
        if proc.returncode:
            return {"status": "error", "message": err.read(2500).decode(errors="replace")}
        data = out.read(100001)
        if len(data) > 100000:
            return {"status": "error", "message": "The result exceeded the output limit."}
        return {"status": "ok", "stdout": data.decode(errors="replace")}


if __name__ == "__main__":
    try:
        for fs, target, opts in [
            ("devtmpfs", "/dev", "nosuid"),
            ("proc", "/proc", "nosuid,nodev,noexec"),
            ("tmpfs", "/tmp", "nosuid,nodev,size=384m,mode=1777"),
        ]:
            if target != "/tmp" and os.path.ismount(target):
                continue
            subprocess.run(["/bin/mount", "-t", fs, "-o", opts, fs, target], check=True)
        result = run()
        with open("/dev/vdc", "wb", buffering=0) as response:
            encoded = json.dumps(result, ensure_ascii=False).encode() + b"\n"
            if len(encoded) <= 512 * 1024:
                response.write(encoded)
                os.fsync(response.fileno())
    finally:
        subprocess.run(["/sbin/reboot", "-f"], check=True)
