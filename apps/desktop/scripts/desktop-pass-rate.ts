import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import type { FullConfig, FullResult, Reporter, Suite } from '@playwright/test/reporter';

export default class DesktopPassRate implements Reporter {
  private suite?: Suite;
  private runnerError = false;

  private shard?: FullConfig['shard'];

  onBegin(config: FullConfig, suite: Suite) {
    // File-based selection has no native Playwright shard. The suite gate still checks every ID.
    this.shard = config.shard ?? config.metadata.desktopFileShard;
    this.suite = suite;
  }

  onError() {
    this.runnerError = true;
  }

  async onEnd(result: FullResult): Promise<{ status: FullResult['status'] }> {
    let passed = 0;
    let skipped = 0;
    const failures: string[] = [];
    const unfinished: string[] = [];
    const flaky: string[] = [];
    const timings: { name: string; ms: number }[] = [];

    for (const test of this.suite?.allTests() ?? []) {
      const outcome = test.outcome();
      if (outcome === 'skipped' && test.expectedStatus === 'skipped') {
        skipped++;
        continue;
      }
      const last = test.results.at(-1);
      const name = test
        .titlePath()
        .filter(Boolean)
        .join(' › ')
        .replace(/[\r\n]+/g, ' ');
      if (!last || last.status === 'interrupted' || outcome === 'skipped' || last.workerIndex < 0) {
        unfinished.push(name);
        continue;
      }
      const ms = test.results.reduce((sum, attempt) => sum + attempt.duration, 0);
      timings.push({ name, ms });
      if (outcome === 'unexpected') {
        failures.push(name);
      } else {
        if (outcome === 'flaky') flaky.push(name);
        passed++;
      }
    }

    const combined = process.env.DESKTOP_COMBINED_SCORE;
    const score = combined || process.env.DESKTOP_SHARD_SCORE;
    const tests = this.suite?.allTests().map((test) => test.id) ?? [];
    let suite = process.env.INTERVIEW_DESKTOP_EXECUTABLE ? 'installed' : 'source';
    let reused = 0;
    if (combined) {
      const prior = JSON.parse(readFileSync(combined, 'utf8'));
      if (suite !== 'source' || this.shard || prior.suite !== 'combined' || !tests.length) {
        throw new Error('Expected the remaining source tests for one installed shard.');
      }
      suite = 'combined';
      this.shard = { current: prior.current, total: prior.total };
      // A title with a newline selects the whole file. Count each rerun only once.
      const rerun = new Set(tests);
      const matches = prior.tests.filter((id: string) => !rerun.has(id));
      tests.push(...matches);
      reused = matches.length;
      passed += reused;
    }
    const executed = passed + failures.length;
    let status = result.status;
    const complete = !this.runnerError && unfinished.length === 0 && executed > 0;
    if (status === 'passed' || status === 'failed') {
      const scoredRun = status === 'passed' || failures.length > 0;
      // Only a complete shard can defer the threshold to the suite gate.
      if (score && complete && scoredRun && this.shard) {
        writeFileSync(
          score,
          JSON.stringify({
            suite,
            ...this.shard,
            passed,
            skipped,
            failures,
            tests,
          }),
        );
        status = 'passed';
      } else {
        status =
          !score && complete && scoredRun && passed * 100 >= executed * 99 ? 'passed' : 'failed';
      }
    }

    const phase = combined ? 'installed and remaining source cases' : suite + ' app';
    const verdict =
      score && status === 'passed' ? 'Shard complete. Suite gate pending' : `Gate **${status}**`;
    const lines = [
      `### Desktop UI tests (${phase})`,
      '',
      `${verdict} · ${passed}/${executed} passed · ${failures.length} failed · ${skipped} skipped · ${unfinished.length} unfinished. Required pass rate is 99%.`,
    ];
    lines.push('', `Playwright took ${(result.duration / 1000).toFixed(1)} seconds.`);
    if (combined) lines.push('', 'Reused ' + reused + ' matching installed passes.');
    if (this.runnerError) lines.push('', 'Playwright reported a runner error.');
    for (const [label, names] of [
      ['Failed tests', failures],
      ['Unfinished tests', unfinished],
      ['Passed after retry', flaky],
      [
        'Slowest tests including retries',
        timings
          .sort((a, b) => b.ms - a.ms)
          .slice(0, 5)
          .map(({ name, ms }) => `${(ms / 1000).toFixed(2)}s  ${name}`),
      ],
    ] as const) {
      if (names.length) lines.push('', label, '', ...names.map((name) => '    ' + name));
      // A completed shard can contain failures while the overall pass rate is pending.
      if (process.env.GITHUB_ACTIONS === 'true' && !label.startsWith('Slowest')) {
        for (const name of names)
          console.log(`::warning title=${phase} · ${label}::${name.replaceAll('%', '%25')}`);
      }
    }
    const summary = lines.join('\n') + '\n';
    console.log(summary);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    return { status };
  }
}
