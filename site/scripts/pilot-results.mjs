// Offline summary of the two observer tables in docs/friends-pilot.md.
import { readFileSync } from 'node:fs';

const columns = [
  'Volunteer code', 'Channel', 'Build and platform', 'Found in 60 seconds',
  'Saved attempt date', 'Return date', 'Return action', 'First help needed', 'Independent follow-up',
];

function day(value, field) {
  const time = Date.parse(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 10) !== value)
    throw Error(`${field} requires a valid YYYY-MM-DD date`);
  return time / 86_400_000;
}

function rows(table, task, cutoff, codes) {
  const lines = table.trim().split(/\r?\n/);
  function cells(line = '') {
    const fields = line.trim().split('|');
    if (fields.length !== columns.length + 2 || fields[0] || fields.at(-1)) return [];
    return fields.slice(1, -1).map(cell => cell.trim());
  }
  const separator = cells(lines[1]);
  if (cells(lines[0]).join('|') !== columns.join('|') || !separator.length ||
      !separator.every(cell => /^:?-{3,}:?$/.test(cell)))
    throw Error(`${task} requires the observer table header and separator`);

  return lines.slice(2).map((line, index) => {
    const where = `${task} line ${index + 3}`;
    const fields = cells(line);
    if (!fields.length)
      throw Error(`${where} requires nine cells between pipes`);
    const [code, , , found, saved, returned, action, , followup] = fields;
    if (!code || codes.has(code)) throw Error(`${where} requires a unique volunteer code`);
    codes.add(code);
    for (const [value, field] of [[found, columns[3]], [followup, columns[8]]]) {
      if (!['yes', 'no', ''].includes(value)) throw Error(`${where} ${field} requires yes, no or blank`);
    }
    const row = { found, followup, saved };
    if (!saved || saved === 'no') {
      if (returned || action) throw Error(`${where} requires a save before a return`);
      return row;
    }
    const start = day(saved, where + ' saved attempt');
    if (start > cutoff) throw Error(`${where} save follows the cutoff`);
    row.pending = start + 7 > cutoff;
    if (returned && returned !== 'no') {
      const end = day(returned, where + ' return');
      if (end <= start || end > start + 7 || end > cutoff)
        throw Error(`${where} return must be on day 1–7 and by the cutoff`);
      const actions = task === 'coding' ? ['Ran code', 'Edited code'] : ['Revised design'];
      if (action && action !== 'no' && !actions.includes(action))
        throw Error(`${where} requires a valid ${task} return action`);
    } else if (action) throw Error(`${where} action requires a return date`);
    if (row.pending && (returned === 'no' || action === 'no'))
      throw Error(`${where} cannot confirm a missing return or action before day 7 ends`);
    return { ...row, returned, action: returned === 'no' ? 'no' : action };
  });
}

function rate(count, denominator) {
  return { count, denominator, percent: denominator ? 100 * count / denominator : null };
}

function observed(rows, field) {
  const known = rows.filter(row => row[field]);
  return { ...rate(known.filter(row => row[field] !== 'no').length, known.length),
    unknown: rows.length - known.length };
}

function summarize(rows) {
  const saves = rows.filter(row => row.saved && row.saved !== 'no');
  const complete = saves.filter(row => !row.pending);
  return {
    volunteers: rows.length,
    foundIn60Seconds: observed(rows, 'found'),
    savedAttempts: { ...rate(saves.length, rows.length), unknown: rows.filter(row => !row.saved).length },
    pendingWindows: saves.length - complete.length,
    sevenDayReturns: observed(complete, 'returned'),
    returnsWithAction: observed(complete, 'action'),
    independentFollowup: observed(rows, 'followup'),
  };
}

export function pilotResults(asOf, codingTable, designTable) {
  const codes = new Set();
  const cutoff = day(asOf, 'Cutoff');
  const coding = rows(codingTable, 'coding', cutoff, codes);
  const design = rows(designTable, 'design', cutoff, codes);
  return { asOf, total: summarize([...coding, ...design]), coding: summarize(coding), design: summarize(design) };
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 5)
      throw Error('Usage: node site/scripts/pilot-results.mjs YYYY-MM-DD coding.md design.md');
    const [, , asOf, coding, design] = process.argv;
    const report = pilotResults(asOf, readFileSync(coding, 'utf8'), readFileSync(design, 'utf8'));
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(error.code ? 'Could not read the observer tables' : error.message);
    process.exitCode = 1;
  }
}
