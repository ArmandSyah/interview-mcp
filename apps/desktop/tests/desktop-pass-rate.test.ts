import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

it.each([
  { name: 'retried test', passes: 1, failures: 0, skips: 1, exit: 0 },
  { name: 'defer a file shard', passes: 2, failures: 1, skips: 1, exit: 0 },
  { name: 'defer a complete shard', passes: 40, failures: 1, skips: 4, exit: 0 },
  { name: 'shard teardown error', passes: 40, failures: 1, skips: 4, exit: 1 },
  { name: 'exactly 99%', passes: 99, failures: 1, skips: 3, exit: 0 },
  { name: 'below 99%', passes: 98, failures: 2, skips: 0, exit: 1 },
  { name: 'small suite with many skips', passes: 98, failures: 1, skips: 100, exit: 1 },
  { name: 'all skipped', passes: 0, failures: 0, skips: 3, exit: 1 },
  { name: 'runner teardown error at 99%', passes: 99, failures: 1, skips: 0, exit: 1 },
])('uses the Playwright exit code for $name', ({ name, passes, failures, skips, exit }) => {
  const dir = mkdtempSync(join(tmpdir(), 'desktop-pass-rate-'));
  try {
    const summary = join(dir, 'summary.md');
    const score = join(dir, 'score.json');
    const sharded = name.includes('shard');
    const config = {
      workers: 1,
      retries: name === 'retried test' ? 1 : 0,
      ...(name === 'defer a file shard'
        ? { metadata: { desktopFileShard: { current: 1, total: 2 } } }
        : sharded && { shard: { current: 1, total: 2 } }),
      reporter: [[resolve('scripts/desktop-pass-rate.ts')]],
      ...(name.includes('teardown') && { globalTeardown: './teardown.cjs' }),
    };
    writeFileSync(join(dir, 'playwright.config.cjs'), 'module.exports = ' + JSON.stringify(config));
    writeFileSync(
      join(dir, 'teardown.cjs'),
      "module.exports = () => { throw Error('teardown failed') }",
    );
    writeFileSync(
      join(dir, 'gate.spec.cjs'),
      `const { test } = require(${JSON.stringify(require.resolve('@playwright/test'))});
       for (let i = 0; i < ${passes}; i++) test('success ' + i, ({}, info) => {
         if (${name === 'retried test'} && !info.retry) throw Error('fails once');
       });
       for (let i = 0; i < ${failures}; i++) test('failure ' + i, () => { throw Error('fixture failed'); });
       for (let i = 0; i < ${skips}; i++) test.skip('skip ' + i, () => {});`,
    );
    const run = spawnSync(process.execPath, [require.resolve('@playwright/test/cli'), 'test'], {
      cwd: dir,
      env: {
        ...process.env,
        GITHUB_STEP_SUMMARY: summary,
        GITHUB_ACTIONS: 'true',
        DESKTOP_SHARD_SCORE: sharded ? score : '',
      },
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(run.error).toBeUndefined();
    expect(run.status, run.stdout + run.stderr).toBe(exit);
    const report = readFileSync(summary, 'utf8');
    expect(report).toContain(`${passes}/${passes + failures} passed`);
    expect(report).toContain(`${skips} skipped`);
    expect(report).toMatch(/Playwright took [0-9.]+ seconds/);
    const slowest = report.split('Slowest tests including retries')[1];
    if (passes + failures) {
      expect(slowest.match(/s  gate\.spec\.cjs/g)).toHaveLength(Math.min(5, passes + failures));
      expect(slowest).not.toContain('skip 0');
    } else {
      expect(slowest).toBeUndefined();
    }
    if (name === 'retried test') {
      expect(report).toContain('Passed after retry');
      expect(report).toContain('gate.spec.cjs › success 0');
    } else {
      expect(report).not.toContain('Passed after retry');
    }
    const warnings = run.stdout.split(/\r?\n/).filter((line) => line.startsWith('::warning '));
    expect(warnings).toHaveLength(failures + Number(name === 'retried test'));
    if (name === 'retried test')
      expect(warnings[0]).toContain('Passed after retry::gate.spec.cjs › success 0');
    if (failures) {
      expect(report).toContain('gate.spec.cjs › failure 0');
      expect(warnings[0]).toContain('Failed tests::gate.spec.cjs › failure 0');
    }
    if (name.includes('teardown')) {
      expect(report).toContain('runner error');
      expect(() => readFileSync(score)).toThrow();
    } else if (sharded) {
      const result = JSON.parse(readFileSync(score, 'utf8'));
      expect(result).toMatchObject({ current: 1, total: 2, passed: passes, skipped: skips });
      expect(result.tests).toHaveLength(passes + failures + skips);
      expect(result.failures).toHaveLength(failures);
      expect(report).toContain('Suite gate pending');
    }
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

it('assigns every desktop spec to exactly one Intel source shard', async () => {
  const files = readdirSync('tests/e2e').filter((file) => file.endsWith('.spec.ts'));
  const selected: string[] = [];
  try {
    for (const current of [1, 2, 3]) {
      vi.stubEnv('DESKTOP_SOURCE_SHARD', String(current));
      vi.resetModules();
      const { default: config } = await import('../scripts/intel-source.config');
      expect(config.metadata?.desktopFileShard).toEqual({ current, total: 3 });
      const ignored = new Set([config.testIgnore].flat());
      const group = files.filter((file) => !ignored.has(resolve('tests/e2e', file)));
      expect(group.length).toBeGreaterThan(0);
      selected.push(...group);
    }
    expect(selected.sort()).toEqual(files.sort());
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});

it('requires local Piston for tagged tests and both commands outside Playwright', () => {
  const dir = mkdtempSync(join(tmpdir(), 'desktop-piston-'));
  try {
    const file = join(dir, 'group.json');
    function select(suite: string, current: number, tags: string[], errors: string[] = []) {
      const report = {
        config: { shard: { current, total: 3 } },
        suites: [{ suites: [{ specs: [{ tags }] }] }],
        errors,
      };
      writeFileSync(file, JSON.stringify(report));
      const result = spawnSync(process.execPath, [resolve('scripts/needs-piston.mjs'), file], {
        env: { ...process.env, SUITE: suite },
        encoding: 'utf8',
      });
      expect(result.error).toBeUndefined();
      if (!errors.length) expect(result.status, result.stderr).toBe(0);
      return result;
    }
    for (const suite of ['source', 'installed']) {
      for (const group of [1, 2, 3]) {
        const otherCommand = suite === 'source' ? group === 1 : group === 3;
        expect(select(suite, group, []).stdout.trim()).toBe('piston=' + otherCommand);
        expect(select(suite, group, ['piston']).stdout.trim()).toBe('piston=true');
      }
      const failed = select(suite, 2, [], ['Could not list tests']);
      expect(failed.status).not.toBe(0);
      expect(failed.stdout).toBe('');
    }
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
