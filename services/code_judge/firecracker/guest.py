#!/usr/bin/python3 -I
"""PID 1 inside a disposable guest with a read-only root and no network interface."""

import json
import os
import resource
import subprocess
from pathlib import Path

# Keep this handler in a separate translation unit so it cannot shift solution lines.
CPP_TRACE = r"""
#include <backtrace.h>
#include <cstring>
#include <exception>

namespace {
void ignore_error(void*, const char*, int) {}

int frame(void*, uintptr_t, const char* file, int line, const char*) {
    if (!file || line <= 0) return 0;
    if (strcmp(file, "solution.cpp") && strcmp(file, "/tmp/solution.cpp")) return 0;
    fprintf(stderr, "solution.cpp:%d: program terminated\n", line);
    return 1;
}

void trace();
const auto previous = std::set_terminate(trace);
void trace() {
    auto state = backtrace_create_state(nullptr, 0, ignore_error, nullptr);
    if (state) backtrace_full(state, 0, frame, ignore_error, nullptr);
    previous();
}
}
"""


def compiled(compiler, program):
    # Successful builds can emit warnings that obscure or displace the runtime error.
    return f"{compiler} >build.log 2>&1 || {{ cat build.log >&2; exit 1; }}; {program}"


# All names and shell commands are fixed by the guest image.
COMMANDS = {
    "python": ("solution.py", "python3 -I solution.py"),
    "cpp": (
        "solution.cpp",
        compiled("g++ -std=c++17 -g1 trace.cpp solution.cpp -lbacktrace -o app", "./app"),
    ),
    "go": ("solution.go", "go run solution.go"),
    "csharp": (
        "solution.cs",
        compiled(
            "mcs -debug -r:System.Numerics solution.cs",
            "mono --debug --optimize=-inline solution.exe",
        ),
    ),
    "java": ("Main.java", compiled("javac Main.java", "java -Xmx256m Main")),
    "rust": ("solution.rs", compiled("rustc --edition=2021 solution.rs -o app", "./app")),
    "javascript": ("solution.js", "node solution.js"),
    "typescript": (
        "solution.ts",
        compiled(
            "node --jitless /usr/bin/tsc --target es2020 --lib es2020 --skipLibCheck "
            "--sourceMap console.d.ts solution.ts",
            "node --enable-source-maps solution.js",
        ),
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
    if payload["language"] == "cpp":
        Path("trace.cpp").write_text(CPP_TRACE)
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
            out.seek(0)
            return {"status": "timeout", "stdout": out.read(2500).decode(errors="replace")}
        out.seek(0)
        err.seek(0)
        diagnostic = err.read(2500).decode(errors="replace")
        if proc.returncode:
            return {
                "status": "error",
                "message": diagnostic,
                "stdout": out.read(2500).decode(errors="replace"),
            }
        data = out.read(100001)
        if len(data) > 100000:
            return {"status": "error", "message": "The result exceeded the output limit."}
        return {"status": "ok", "stdout": data.decode(errors="replace"), "stderr": diagnostic}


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
