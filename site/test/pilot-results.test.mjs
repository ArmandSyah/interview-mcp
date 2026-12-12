import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { pilotResults } from '../scripts/pilot-results.mjs';

const guide = readFileSync(new URL('../../docs/friends-pilot.md', import.meta.url), 'utf8');
const header = guide.match(/^\| Volunteer code .*\n\| --- .*$/m)[0];
const table = (...rows) => [header, ...rows].join('\n');
const date = '2027-01-07';

test('count one volunteer per row and distinguish reopening from further work', () => {
  const coding = table(
    '| A | | | yes | 2026-12-31 | 2027-01-07 | Ran code | | yes |',
    '| B | | | no | 2026-12-31 | 2027-01-01 | no | | no |',
    '| C | | | | no | | | | |',
    '| D | | | | | | | | |',
  );
  const design = table(
    '| E | | | yes | 2026-12-30 | 2026-12-31 | Revised design | | |',
    '| F | | | yes | 2026-12-31 | no | | | |',
  );
  const report = pilotResults(date, coding, design);
  assert.equal(report.coding.volunteers, 4);
  assert.equal(report.design.volunteers, 2);
  assert.deepEqual(report.total, {
    volunteers: 6,
    foundIn60Seconds: { count: 3, denominator: 4, percent: 75, unknown: 2 },
    savedAttempts: { count: 4, denominator: 6, percent: 400 / 6, unknown: 1 },
    pendingWindows: 0,
    sevenDayReturns: { count: 3, denominator: 4, percent: 75, unknown: 0 },
    returnsWithAction: { count: 2, denominator: 4, percent: 50, unknown: 0 },
    independentFollowup: { count: 1, denominator: 2, percent: 50, unknown: 4 },
  });
});

test('wait seven full days even for early returns and leave missing observations unknown', () => {
  const coding = table(
    '| A | | | | 2027-01-01 | 2027-01-02 | Edited code | | |',
    '| B | | | | 2027-01-01 | | | | |',
    '| C | | | | 2026-12-31 | | | | |',
    '| D | | | | 2026-12-31 | 2027-01-03 | | | |',
  );
  const { total, design } = pilotResults(date, coding, header);
  assert.equal(total.pendingWindows, 2);
  assert.deepEqual(total.sevenDayReturns, { count: 1, denominator: 1, percent: 100, unknown: 1 });
  assert.deepEqual(total.returnsWithAction, { count: 0, denominator: 0, percent: null, unknown: 2 });
  assert.equal(design.savedAttempts.percent, null);
  const later = pilotResults('2027-01-08', coding, header).total;
  assert.equal(later.pendingWindows, 0);
  assert.equal(later.sevenDayReturns.count, 2);
  assert.equal(later.returnsWithAction.count, 1);
});

test('exclude row contents from output and errors, and reject duplicates across tasks', () => {
  const notes = table('| PRIVATE | PRIVATE | PRIVATE | yes | | | | PRIVATE | |');
  assert.doesNotMatch(JSON.stringify(pilotResults(date, notes, header)), /PRIVATE/);
  assert.throws(() => pilotResults(date, notes, notes), /^Error: design line 3 requires a unique volunteer code$/);
});

test('reject invalid dates, impossible outcomes and premature negatives', () => {
  for (const [values, reason] of [
    ['2026-11-31 | |', /valid YYYY/],
    ['2027-01-08 | |', /save follows/],
    ['2027-01-01 | no |', /before day 7/],
    ['2027-01-01 | 2027-01-08 |', /cutoff/],
    ['2026-12-31 | 2026-12-31 |', /day 1–7/],
    ['2026-12-30 | 2027-01-07 |', /day 1–7/],
    [' | 2027-01-01 |', /save before/],
    ['2026-12-31 | | Ran code', /return date/],
    ['2026-12-31 | 2027-01-01 | Revised design', /coding return action/],
  ]) {
    const notes = table(`| A | | | yes | ${values} | | |`);
    assert.throws(() => pilotResults(date, notes, header), reason, notes);
  }
});
