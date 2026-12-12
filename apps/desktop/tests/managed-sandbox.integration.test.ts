import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { ManagedSandbox } from '../src/main/sandbox';
import { isLanguage, languages, type Language } from '../src/shared/languages';
import type { SandboxStatus } from '../src/shared/sandbox';

const execute = promisify(execFile);
const selection = process.env.INTERVIEW_DESKTOP_TEST_SANDBOX_LANGUAGES ?? '';
const selected =
  selection === 'all' ? Object.keys(languages) : selection.split(',').filter(Boolean);
const debuggerUI = process.env.INTERVIEW_TEST_DEBUGGER_UI === '1';

function traceTests(language: Language) {
  if (language === 'python') return [];
  if (language === 'cpp' || language === 'rust') {
    return ['200-False', '201-False', '300-True'].map(
      (size) =>
        `tests/test_trace_native.py::test_native_trace_limits_and_borrowed_values[${size}-${language}]`,
    );
  }
  const name =
    language === 'java' || language === 'csharp'
      ? 'tests/test_trace_managed.py::test_managed_trace'
      : 'tests/test_trace_script.py::test_trace_script';
  const tests = [1, 200].map((size) => `${name}[${size}-${language}]`);
  if (language === 'go')
    tests.push('tests/test_trace_script.py::test_go_trace_large_array_and_empty_string');
  return tests;
}

// Opt-in CI integration. Never starts Docker during ordinary unit tests.
it.skipIf(process.env.INTERVIEW_DESKTOP_TEST_MANAGED_SANDBOX !== '1')(
  'real app-managed Piston: setup, isolated execution, stop, and cached-runtime restart',
  async () => {
    if (debuggerUI && !selected.length) throw new Error('Select languages for the debugger tests.');
    const directory = await mkdtemp(join(tmpdir(), 'interview-managed-piston-'));
    const statuses: SandboxStatus[] = [];
    const manager = new ManagedSandbox(directory, resolve('resources/compose.sandbox.yml'), {
      emit: (status) => statuses.push(status),
    });
    try {
      expect(await manager.enable()).toMatchObject({ phase: 'ready', managed: true });
      const installationCount = statuses.filter((status) => status.phase === 'installing').length;
      expect(installationCount).toBe(1);
      const result = await manager.withExecution(async () => {
        const payload = {
          language: 'python',
          version: '3.12.0',
          run_timeout: 3000,
          run_memory_limit: 64 * 1024 ** 2,
          files: [
            {
              content: `import socket\nprint(6 * 7)\ntry:\n    socket.create_connection(('1.1.1.1', 443), timeout=1)\nexcept OSError:\n    print('network-disabled')\nelse:\n    raise AssertionError('solution networking is enabled')\n`,
            },
          ],
        };
        const response = await fetch('http://127.0.0.1:2000/api/v2/execute', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(15_000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const body = await response.text();
        expect(
          response.status,
          `POST /api/v2/execute after setup: arguments=${JSON.stringify(payload)}, expected HTTP 200, actual HTTP ${response.status}: ${body}`,
        ).toBe(200);
        return JSON.parse(body);
      });
      expect(result.run).toMatchObject({ code: 0, stdout: '42\nnetwork-disabled\n', signal: null });
      const root = resolve('../..');
      const python = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python';
      const failures: string[] = [];
      for (const language of selected) {
        if (!isLanguage(language)) throw new Error(`Unknown smoke-test language: ${language}`);
        try {
          await manager.withExecution(async () => {
            const env = {
              ...process.env,
              INTERVIEW_TEST_REAL_PISTON_LANGUAGES: '1',
              INTERVIEW_DESKTOP_TEST_SANDBOX_LANGUAGES: language,
            };
            // Run both checks even when the first one fails. Keep the runtime active for both.
            const check = async (program: string, args: string[], cwd = process.cwd()) => {
              try {
                const result = await execute(program, args, { cwd, timeout: 300_000, env });
                console.info(result.stdout);
              } catch (error) {
                const details = error as { message: string; stdout?: string; stderr?: string };
                failures.push(
                  `${language}: ${details.message} ${details.stdout ?? ''} ${details.stderr ?? ''}`,
                );
              }
            };
            await check(
              resolve(root, python),
              [
                '-m',
                'pytest',
                '-qs',
                `tests/test_piston_languages.py::test_public_diagnostic[${language}]`,
                `tests/test_piston_languages.py::test_workbench_runner_against_piston[${language}]`,
                `tests/test_piston_languages.py::test_desktop_diagnostic_location[compile-${language}]`,
                `tests/test_piston_languages.py::test_desktop_diagnostic_location[runtime-${language}]`,
                ...traceTests(language),
              ],
              root,
            );
            if (debuggerUI) {
              await check(process.execPath, [
                createRequire(import.meta.url).resolve('@playwright/test/cli'),
                'test',
                '--config=playwright.debug.config.ts',
                `--output=test-results/piston-debugger/${language}`,
                '--reporter=dot,./scripts/desktop-pass-rate.ts',
              ]);
            }
          }, language);
        } catch (error) {
          failures.push(`${language}: ${error}`);
        }
      }
      expect(failures).toEqual([]);
      const installedBeforeStop = statuses.filter((status) => status.phase === 'installing').length;
      expect((await manager.stop()).phase).toBe('stopped');
      expect((await manager.enable()).phase).toBe('ready');
      expect(statuses.filter((status) => status.phase === 'installing')).toHaveLength(
        installedBeforeStop,
      );
    } finally {
      await manager.close();
    }
    expect(manager.status().phase).toBe('stopped');
  },
  360_000 + selected.length * 900_000,
);
