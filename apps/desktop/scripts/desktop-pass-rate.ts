import { appendFileSync } from 'node:fs';
import type { FullConfig, FullResult, Reporter, Suite } from '@playwright/test/reporter';

export default class DesktopPassRate implements Reporter {
  private suite?: Suite;
  private runnerError = false;

  onBegin(_config: FullConfig, suite: Suite) {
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
      } else if (outcome === 'unexpected') {
        failures.push(name);
      } else {
        passed++;
      }
    }

    const executed = passed + failures.length;
    let status = result.status;
    const complete = !this.runnerError && unfinished.length === 0 && executed > 0;
    if (status === 'passed' || status === 'failed') {
      const scoredRun = status === 'passed' || failures.length > 0;
      status = complete && scoredRun && passed * 100 >= executed * 99 ? 'passed' : 'failed';
    }

    const phase = process.env.INTERVIEW_DESKTOP_EXECUTABLE ? 'installed app' : 'source app';
    const lines = [
      `### Desktop UI tests (${phase})`,
      '',
      `Gate **${status}** · ${passed}/${executed} passed · ${failures.length} failed · ${skipped} skipped · ${unfinished.length} unfinished. Required pass rate is 99%.`,
    ];
    if (this.runnerError) lines.push('', 'Playwright reported a runner error.');
    for (const [label, names] of [
      ['Failed tests', failures],
      ['Unfinished tests', unfinished],
    ] as const) {
      if (names.length) lines.push('', label, '', ...names.map((name) => '    ' + name));
    }
    const summary = lines.join('\n') + '\n';
    console.log(summary);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    return { status };
  }
}
