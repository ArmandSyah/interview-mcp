"""Build the Python guest once for the CPU architecture of this installer."""

import hashlib
import platform
import shutil
import sys
import urllib.request
from importlib.metadata import distribution
from pathlib import Path
from zipfile import ZipFile

from wasmtime import Config, Engine, Module

ARCHIVE = "python-3.12.12-wasi_sdk-20.zip"
SOURCE = f"https://github.com/brettcannon/cpython-wasi-build/releases/download/v3.12.12/{ARCHIVE}"
DIGEST = "e40dac3ae68c988b9dcbf2ff6a1fb1b84435aa05b20defcd155801339f35feb2"


def prepare(root: Path) -> None:
    cache = root / "build" / "desktop-python"
    cache.mkdir(parents=True, exist_ok=True)
    archive = cache / ARCHIVE
    if not archive.exists():
        with urllib.request.urlopen(SOURCE, timeout=60) as response, archive.open("wb") as output:
            shutil.copyfileobj(response, output)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != DIGEST:
        archive.unlink()
        raise ValueError("CPython archive checksum mismatch. Build again to download it.")

    dest = root / "apps/desktop/backend/python-runner"
    stdlib = dest / "stdlib"
    stdlib.mkdir(parents=True, exist_ok=True)
    # Set the target explicitly. A release must also run on older CPUs of this architecture.
    arch = {"amd64": "x86_64", "arm64": "aarch64"}.get(
        platform.machine().lower(), platform.machine().lower()
    )
    target = {"win32": "pc-windows-msvc", "darwin": "apple-darwin", "linux": "unknown-linux-gnu"}
    config = Config()
    config.target = f"{arch}-{target[sys.platform]}"
    with ZipFile(archive) as source:
        engine = Engine(config)
        module = Module(engine, source.read("python.wasm"))
        (dest / "python.cwasm").write_bytes(module.serialize())
        # The WASI build lacks zlib. The outer installer compresses this stored ZIP.
        with ZipFile(stdlib / "python312.zip", "w") as library:
            for item in source.infolist():
                if not item.is_dir() and item.filename.startswith("lib/python3.12/"):
                    name = item.filename.removeprefix("lib/python3.12/")
                    library.writestr(name, source.read(item))
    shutil.copyfile(root / "apps/desktop/licenses/cpython-3.12.12.txt", dest / "CPython-LICENSE")
    for package in (
        "wasmtime",
        "tree-sitter",
        "tree-sitter-cpp",
        "tree-sitter-c-sharp",
        "tree-sitter-go",
        "tree-sitter-java",
        "tree-sitter-javascript",
        "tree-sitter-rust",
        "tree-sitter-typescript",
    ):
        dependency = distribution(package)
        license_path = next(p for p in dependency.files or () if p.name == "LICENSE")
        label = "Wasmtime" if package == "wasmtime" else package
        shutil.copyfile(dependency.locate_file(license_path), dest / f"{label}-LICENSE")


if __name__ == "__main__":
    prepare(Path(__file__).resolve().parents[3])
