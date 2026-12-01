"""Run one Python test inside a fresh WebAssembly instance in this child process."""

import errno
import json
import os
import sys
from pathlib import Path
from threading import Timer

from wasmtime import Engine, ExitTrap, Func, Linker, Module, Store, Trap, WasiConfig

GUEST_LIMIT_SECONDS = 3
GUEST_MEMORY = 128 * 1024 * 1024
OUTPUT_BYTES = 64 * 1024


def run(root: Path, code: str) -> tuple[str, str, int]:
    engine = Engine()
    # Only deserialize the module built into this installation. The guest cannot mount it.
    module = Module.deserialize_file(engine, str(root / "python.cwasm"))
    store = Store(engine)
    store.set_limits(memory_size=GUEST_MEMORY)
    wasi = WasiConfig()
    wasi.argv = ["python", "-P", "-B", "-S", "-c", code]
    wasi.env = [("PYTHONHOME", "/usr/local")]
    wasi.preopen_dir(str(root / "stdlib"), "/usr/local/lib", fs_mutable=False)
    stdout = bytearray()
    stderr = bytearray()
    exceeded = False

    def write(target: bytearray, data: bytes) -> int:
        nonlocal exceeded
        if len(target) + len(data) > OUTPUT_BYTES:
            exceeded = True
            return -errno.EFBIG
        target.extend(data)
        return len(data)

    wasi.stdout_custom = lambda data: write(stdout, data)
    wasi.stderr_custom = lambda data: write(stderr, data)
    store.set_wasi(wasi)
    linker = Linker(engine)
    linker.define_wasi()
    instance = linker.instantiate(store, module)
    start = instance.exports(store)["_start"]
    assert isinstance(start, Func)
    timer = Timer(GUEST_LIMIT_SECONDS, os._exit, args=(124,))
    timer.daemon = True
    timer.start()
    status = 0
    try:
        start(store)
    except ExitTrap as exc:
        status = exc.code
    except Trap:
        status = 1
        stderr.extend(b"\nPython exceeded a runtime limit.")
    finally:
        timer.cancel()
        store.close()
    if exceeded:
        return "", "Python output exceeds the 64 KiB limit.", 1
    return stdout.decode("utf-8", "replace"), stderr.decode("utf-8", "replace"), status


def main(root: Path) -> None:
    # This child runs one synchronous guest. WASI needs one Tokio thread for I/O.
    os.environ["TOKIO_WORKER_THREADS"] = "1"
    code = sys.stdin.buffer.read().decode("utf-8")
    result = run(root, code)
    sys.stdout.buffer.write(json.dumps(result).encode("ascii"))
    sys.stdout.buffer.flush()
    # Native WASI threads can still release Python output callbacks. End this one-case
    # process before CPython finalizes those callbacks.
    os._exit(0)
