import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { ManagedSandbox } from '../src/main/sandbox';
import { isLanguage, solutionFile, type Language } from '../src/shared/languages';
import { pistonPackages } from '../src/shared/piston-runtimes';
import type { SandboxStatus } from '../src/shared/sandbox';

const smokePrograms: Record<Language, string> = {
  python: 'print(42)',
  cpp: '#include <iostream>\nint main() { std::cout << 42; }',
  go: 'package main\nimport "fmt"\nfunc main() { fmt.Println(42) }',
  java: 'class Main { public static void main(String[] args) { System.out.println(42); } }',
  csharp: 'class Program { static void Main() { System.Console.WriteLine(42); } }',
  rust: 'fn main() { println!("42"); }',
  javascript: 'console.log(42)',
  typescript: 'const answer: number = 42; console.log(answer);',
};
const selected = (process.env.INTERVIEW_DESKTOP_TEST_SANDBOX_LANGUAGES ?? '')
  .split(',')
  .filter(Boolean);

// Opt-in CI integration. Never starts Docker during ordinary unit tests.
it.skipIf(process.env.INTERVIEW_DESKTOP_TEST_MANAGED_SANDBOX !== '1')(
  'real app-managed Piston: setup, isolated execution, stop, and cached-runtime restart',
  async () => {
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
      for (const language of selected) {
        if (!isLanguage(language)) throw new Error(`Unknown smoke-test language: ${language}`);
        const payload = {
          language,
          version: pistonPackages[language].version,
          files: [{ name: solutionFile(language), content: smokePrograms[language] }],
        };
        await manager.withExecution(async () => {
          const response = await fetch('http://127.0.0.1:2000/api/v2/execute', {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(45_000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const result = await response.json();
          expect(response.status, JSON.stringify({ payload, result })).toBe(200);
          expect(result.run?.code, JSON.stringify({ payload, result })).toBe(0);
          expect(result.run.stdout.trim(), JSON.stringify({ payload, result })).toBe('42');
        }, language);
      }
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
  360_000 + selected.length * 650_000,
);
