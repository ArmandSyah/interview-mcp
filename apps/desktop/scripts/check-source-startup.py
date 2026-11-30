"""Measure real desktop MCP connections with independent local workspaces."""

import asyncio
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main() -> None:
    root = Path(__file__).resolve().parents[3]
    for attempt in (1, 2):
        with TemporaryDirectory(prefix="desktop-mcp-startup-") as database:
            server = StdioServerParameters(
                command=sys.executable,
                args=["-m", "server.desktop"],
                cwd=root,
                env={
                    "INTERVIEW_MCP_DB_DIR": database,
                    "INTERVIEW_MCP_PROBLEMS_DIR": str(root / "problems" / "examples"),
                },
            )
            started = perf_counter()
            async with (
                asyncio.timeout(60),
                stdio_client(server) as (reader, writer),
                ClientSession(reader, writer) as session,
            ):
                hello = await session.initialize()
                if hello.serverInfo.name != "interview-mcp":
                    raise RuntimeError(f"Unexpected MCP server: {hello.serverInfo.name}")
                print(f"Desktop MCP connection {attempt} took {perf_counter() - started:.3f}s")


if __name__ == "__main__":
    asyncio.run(main())
