from pathlib import Path
from PyInstaller.utils.hooks import collect_dynamic_libs

root = Path(SPECPATH).resolve().parents[1]
import sys
sys.path.insert(0, str(root))
from tools.question_access import desktop_data

a = Analysis(
    [str(root / "server/desktop.py")],
    pathex=[str(root)],
    binaries=collect_dynamic_libs("wasmtime", search_patterns=["*.so", "*.dylib", "*.dll"]),
    datas=[
        *desktop_data(root, root / "build/desktop/free-questions"),
        (str(root / "server/hints/*.txt"), "server/hints"),
        (str(root / "server/distribution/trust.json"), "server/distribution"),
    ],
    hiddenimports=["server.main", "server.db.models"],
    hookspath=[], hooksconfig={}, runtime_hooks=[], excludes=[], noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz, a.scripts, [], exclude_binaries=True, name="interview-mcp",
    debug=False, bootloader_ignore_signals=False, strip=False, upx=False,
    console=True, disable_windowed_traceback=False,
)
coll = COLLECT(
    exe, a.binaries, a.datas, strip=False, upx=False,
    name="backend",
)
