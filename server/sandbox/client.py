"""
Piston HTTP client.

This module owns only the transport boundary: send a program to Piston's
execute endpoint and normalize the nested response into a flat result model.
"""

from __future__ import annotations

import httpx
from pydantic import BaseModel

# The Piston TypeScript 5.0.3 package compiles all files and runs the first.
# Generate the map inside that same sandbox before the draft runs. Attach it
# only if the compiler produced exactly the same JavaScript. Keep the source
# and map inline so Node needs no separate map file when an error occurs.
_TYPESCRIPT_MAP_DRIVER = """// @ts-nocheck
(() => {
    try {
        const fs = require("node:fs");
        const ts = require("/piston/packages/typescript/5.0.3/lib/node_modules/typescript");
        const source = fs.readFileSync("file0.code.ts", "utf8");
        const js = fs.readFileSync("file0.code.js", "utf8");
        const emitted = ts.transpileModule(source, {
            fileName: "file0.code.ts",
            compilerOptions: {sourceMap: true, inlineSources: true}
        });
        if (emitted.outputText === js + "//# sourceMappingURL=file0.code.js.map") {
            const map = Buffer.from(emitted.sourceMapText).toString("base64");
            process.setSourceMapsEnabled(true);
            const prefix = "//# sourceMappingURL=data:application/json;base64,";
            fs.appendFileSync("file0.code.js", prefix + map);
        }
    } catch {
        // The original compiled program still runs if maps are unavailable.
    }
    process.argv[1] = require.resolve("./file0.code.js");
    require("node:module").runMain();
})();
"""


class ExecutionResult(BaseModel):
    """Flat execution result independent of Piston's nested JSON shape."""

    stdout: str
    stderr: str
    exit_code: int
    timed_out: bool
    wall_time_ms: int
    transport_error: str | None = None


class PistonClient:
    """HTTP wrapper over Piston's /api/v2/execute endpoint."""

    def __init__(
        self,
        base_url: str = "http://localhost:2000",
        *,
        timeout_s: float = 10.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._client = httpx.Client(timeout=timeout_s, transport=transport)

    @property
    def is_local(self) -> bool:
        return httpx.URL(self._base_url).host in {"localhost", "127.0.0.1", "::1"}

    def execute(
        self,
        *,
        language: str,
        version: str,
        code: str,
        stdin: str = "",
        run_timeout_ms: int = 3_000,
        memory_limit_bytes: int = 256 * 1024 * 1024,
        typescript_source_map: bool = False,
    ) -> ExecutionResult:
        """Execute one program. Local custom runs can request a TypeScript source map."""
        files = [{"content": code}]
        if (
            typescript_source_map
            and language == "typescript"
            and version == "5.0.3"
            and self.is_local
        ):
            files = [
                {"name": "workbench-map", "content": _TYPESCRIPT_MAP_DRIVER},
                {"name": "file0.code", "content": code},
            ]
        payload = {
            "language": language,
            "version": version,
            "stdin": stdin,
            "run_timeout": run_timeout_ms,
            "run_memory_limit": memory_limit_bytes,
            "files": files,
        }

        try:
            response = self._client.post(
                f"{self._base_url}/api/v2/execute",
                json=payload,
            )
        except httpx.RequestError as exc:
            return ExecutionResult(
                stdout="",
                stderr="",
                exit_code=-1,
                timed_out=False,
                wall_time_ms=0,
                transport_error=f"piston unreachable: {exc}",
            )

        if response.status_code >= 500:
            return ExecutionResult(
                stdout="",
                stderr=response.text,
                exit_code=-1,
                timed_out=False,
                wall_time_ms=0,
                transport_error=f"piston server error: {response.status_code}",
            )

        if response.status_code >= 400:
            return ExecutionResult(
                stdout="",
                stderr=response.text,
                exit_code=-1,
                timed_out=False,
                wall_time_ms=0,
                transport_error=f"piston rejected request: {response.status_code}",
            )

        try:
            body = response.json()
            compile_stage = body.get("compile")
            if compile_stage and (compile_stage.get("code") != 0 or compile_stage.get("signal")):
                # TypeScript and C# compilers write diagnostics to stdout. The draft never ran.
                run = compile_stage
                stdout = ""
                stderr = "\n".join(filter(None, (run.get("stderr"), run.get("stdout"))))
            else:
                run = body["run"]
                stdout = run.get("stdout", "")
                stderr = run.get("stderr", "")
            raw_code = run.get("code")
            exit_code = int(raw_code) if raw_code is not None else -1
            return ExecutionResult(
                stdout=stdout,
                stderr=stderr,
                exit_code=exit_code,
                timed_out=run.get("signal") == "SIGKILL",
                wall_time_ms=int(run.get("wall_time", 0) or 0),
            )
        except (ValueError, KeyError, TypeError, AttributeError):
            return ExecutionResult(
                stdout="",
                stderr="",
                exit_code=-1,
                timed_out=False,
                wall_time_ms=0,
                transport_error="piston returned an invalid execution response",
            )

    def close(self) -> None:
        """Close the underlying HTTP client."""
        self._client.close()
