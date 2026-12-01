import { execFile, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

const executable = resolve(
  'backend',
  process.platform === 'win32' ? 'interview-mcp.exe' : 'interview-mcp',
);
function run(code: string, cwd?: string) {
  return spawnSync(executable, ['--run-python-case'], {
    cwd,
    input: code,
    encoding: 'utf8',
    timeout: 15_000,
    env: { ...process.env, INTERVIEW_PRIVATE_TEST_MARKER: 'host-only' },
  });
}

it('the installed guest uses only its read-only standard library', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'interview-guest-boundary-'));
  writeFileSync(join(workspace, 'sample-draft.txt'), 'private fixture');
  const result = run(
    [
      'import os',
      'assert os.getenv("INTERVIEW_PRIVATE_TEST_MARKER") is None',
      'assert not os.path.exists("sample-draft.txt")',
      'try: open("/usr/local/lib/example.txt", "w")',
      'except OSError: pass',
      'else: raise AssertionError("standard library must be read-only")',
      'print("isolated")',
    ].join('\n'),
    workspace,
  );
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual(['isolated\n', '', 0]);
});

it('exits cleanly after reporting each case under concurrent execution', async () => {
  let command = executable;
  let args = ['--run-python-case'];
  if (process.platform === 'linux') {
    const affinity = readFileSync('/proc/self/status', 'utf8').match(
      /^Cpus_allowed_list:\s*(\d+)/m,
    );
    if (!affinity) throw new Error('Cannot read the available CPU list for this worker test.');
    // Sharing a CPU reproduces the native shutdown race on Linux.
    command = 'taskset';
    args = ['-c', affinity[1], executable, ...args];
  }
  function runCase() {
    return new Promise<string>((resolve, reject) => {
      const child = execFile(command, args, { timeout: 15_000 }, (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      });
      child.stdin!.end('print(42)');
    });
  }
  for (let pair = 0; pair < 8; pair++) {
    const outputs = await Promise.all([runCase(), runCase()]);
    for (const output of outputs) expect(JSON.parse(output)).toEqual(['42\n', '', 0]);
  }
});

it('stops a long case, bounds guest output, then runs a fresh case', () => {
  expect(run('while True: pass').status).toBe(124);
  const large = run('print("x" * 70000)');
  expect(large.status).toBe(0);
  expect(JSON.parse(large.stdout)).toEqual(['', 'Python output exceeds the 64 KiB limit.', 1]);
  const next = run('print(42)');
  expect(JSON.parse(next.stdout)).toEqual(['42\n', '', 0]);
});

it.skipIf(process.platform !== 'linux')(
  'grades with a five GiB process address-space limit',
  () => {
    const trial = spawnSync(
      'prlimit',
      ['--as=5368709120', '--core=0', '--', executable, '--run-python-case'],
      {
        env: { ...process.env, TOKIO_WORKER_THREADS: '32' },
        input: 'print(42)',
        encoding: 'utf8',
        timeout: 15_000,
      },
    );
    expect(trial.error).toBeUndefined();
    expect(trial.status, trial.stderr).toBe(0);
    expect(JSON.parse(trial.stdout)).toEqual(['42\n', '', 0]);
  },
);
