import asyncio
import os
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path
from fastmcp import Client
from fastmcp.client.transports import StdioTransport

root = Path(__file__).resolve().parents[1]
exe = root / 'apps/desktop/backend' / ('interview-mcp.exe' if os.name == 'nt' else 'interview-mcp')
module = exe.parent / 'python-runner/python.cwasm'
held = module.with_name('python.cwasm.withdrawn-for-test')
question = '0002-peak-signal-window'
solution = 'def peak_signal_window(signals, size): return max(sum(signals[i:i+size]) for i in range(len(signals)-size+1))'
async def main():
    with tempfile.TemporaryDirectory() as data:
        transport = StdioTransport(command=str(exe), args=[], env={'INTERVIEW_MCP_DB_DIR': data, 'LLM_PROVIDER':'fallback'}, cwd=str(root), keep_alive=False)
        async with Client(transport, timeout=30, init_timeout=20) as client:
            print('Connected to packaged MCP', flush=True)
            start = await client.call_tool('start_problem', {'problem_id':question})
            attempt = start.data.attempt_id
            args = {'attempt_id':attempt, 'code':solution}
            print('Started question', flush=True)
            first = await client.call_tool('run_tests', args)
            assert first.data.all_passed, first.data
            db = Path(data)/'interview_mcp.sqlite'
            def events():
                with closing(sqlite3.connect(db)) as conn:
                    return conn.execute('SELECT kind, payload FROM events WHERE attempt_id = ? ORDER BY created_at, id',(attempt,)).fetchall()
            earlier = events()
            assert not held.exists()
            module.rename(held)
            try:
                failed = await client.call_tool('submit_solution', args, raise_on_error=False)
                detail = '\n'.join(block.text for block in failed.content if block.type == 'text')
                assert failed.is_error and 'stopped unexpectedly (exit code 1)' in detail and 'No score was saved' in detail, detail
                assert events() == earlier
                print(f"{question}: before interruption {first.data.tests_passed}/{first.data.tests_total}; MCP reported {detail}; previous grade preserved.")
            finally:
                held.rename(module)
            retry = await client.call_tool('submit_solution',args)
            assert retry.data.completed and retry.data.test_run.all_passed
            print(f"Same attempt after restoring the scratch installation: {retry.data.test_run.tests_passed}/{retry.data.test_run.tests_total}, completed.")
asyncio.run(main())
