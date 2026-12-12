import { readFileSync } from 'node:fs';

const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { current, total } = report.config.shard;
const suite = process.env.SUITE;
if (!['installed', 'source'].includes(suite) || total !== 3 || ![1, 2, 3].includes(current))
  throw new Error('Expected one of three Linux desktop groups.');
if (report.errors.length || !report.suites.length)
  throw new Error('The desktop test list is incomplete.');

function hasPistonTest(groups) {
  return groups.some(
    (group) =>
      group.specs?.some((spec) => spec.tags.includes('piston')) ||
      hasPistonTest(group.suites ?? []),
  );
}

// Two commands outside Playwright also use Piston. See desktop-linux.yml.
const remoteAttempts = suite === 'source' && current === 1;
const resumeInterviews = suite === 'installed' && current === 3;
console.log('piston=' + (remoteAttempts || resumeInterviews || hasPistonTest(report.suites)));
