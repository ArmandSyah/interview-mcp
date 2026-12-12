import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

const require = createRequire(import.meta.url);

it('counts matching installed passes once and checks the entire remaining source inventory', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'desktop-coverage-'));
  try {
    const cli = require.resolve('@playwright/test/cli');
    const reporter = resolve('scripts/desktop-pass-rate.ts');
    const select = resolve('scripts/remaining-source-tests.mjs');
    const run = (args: string[], env: Record<string, string> = {}, expected = 0) => {
      const result = spawnSync(process.execPath, args, {
        cwd,
        env: {
          ...process.env,
          INTERVIEW_DESKTOP_EXECUTABLE: '',
          DESKTOP_SHARD_SCORE: '',
          DESKTOP_COMBINED_SCORE: '',
          GITHUB_STEP_SUMMARY: '',
          ...env,
        },
        encoding: 'utf8',
        timeout: 20_000,
      });
      expect(result.status, result.stdout + result.stderr).toBe(expected);
    };
    writeFileSync(join(cwd, 'playwright.config.cjs'), 'module.exports = {workers:1}');
    writeFileSync(
      join(cwd, 'gate.spec.cjs'),
      `const { test } = require(${JSON.stringify(require.resolve('@playwright/test'))});
       for (let i=0;i<97;i++) test('both ' + i, () => {});
       test('source only', () => {
         test.skip(!!process.env.INTERVIEW_DESKTOP_EXECUTABLE, 'Source only');
         throw Error('failed in source');
       });
       test.skip('unavailable', () => {});`,
    );
    const variants = ['editor-languages.spec.ts', 'offline-controls.spec.ts'];
    const windowsFiles = readFileSync('tests/windows-source.txt', 'utf8').split(/\r?\n/);
    for (const file of variants) {
      expect(windowsFiles).toContain(file);
      writeFileSync(
        join(cwd, file),
        `const { test } = require(${JSON.stringify(require.resolve('@playwright/test'))});
         test('runner availability', () => {});`,
      );
    }
    const shard = [cli, 'test', '--shard=1/1', '--reporter=json'];
    run(shard, {
      INTERVIEW_DESKTOP_EXECUTABLE: 'fixture',
      PLAYWRIGHT_JSON_OUTPUT_NAME: 'installed.json',
    });
    run([...shard, '--list'], { PLAYWRIGHT_JSON_OUTPUT_NAME: 'source.json' });
    const score = join(cwd, 'combined-1.json');
    run([select, 'installed.json', 'source.json', 'remaining.txt', score]);
    const list = readFileSync(join(cwd, 'remaining.txt'), 'utf8');
    expect(list).toContain('source only');
    expect(list).toContain('unavailable');
    for (const file of variants) expect(list).toContain(file + ' › runner availability');
    expect(list).not.toContain('both ');
    run([cli, 'test', '--test-list', 'remaining.txt', '--reporter=' + reporter], {
      DESKTOP_COMBINED_SCORE: score,
    });
    const result = JSON.parse(readFileSync(score, 'utf8'));
    expect(result).toMatchObject({
      suite: 'combined',
      current: 1,
      total: 1,
      passed: 99,
      skipped: 1,
    });
    expect(result.failures).toEqual([expect.stringContaining('source only')]);
    expect(new Set(result.tests).size).toBe(101);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 60_000);
