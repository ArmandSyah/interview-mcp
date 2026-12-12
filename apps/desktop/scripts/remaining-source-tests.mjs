import { readFile, writeFile } from 'node:fs/promises';

const [installedPath, sourcePath, listPath, scorePath] = process.argv.slice(2);
const installed = JSON.parse(await readFile(installedPath, 'utf8'));
const source = JSON.parse(await readFile(sourcePath, 'utf8'));

function* specs(suites, groups = []) {
  for (const suite of suites) {
    for (const spec of suite.specs ?? []) yield { spec, groups };
    for (const child of suite.suites ?? []) yield* specs([child], [...groups, child.title]);
  }
}

const shard = source.config.shard;
if (
  !shard ||
  installed.config.shard?.current !== shard.current ||
  installed.config.shard.total !== shard.total
) {
  throw new Error('Source and installed discovery must use the same shard.');
}

const passed = new Set();
for (const { spec } of specs(installed.suites)) {
  for (const test of spec.tests) {
    if (test.expectedStatus === 'passed' && test.results.at(-1)?.status === 'passed')
      passed.add(JSON.stringify([spec.id, test.projectId]));
  }
}

// Start with the source inventory so a case registered only from source is also selected.
// These files check different controls when Python ships with the installed app.
const checkBoth = new Set(['editor-languages.spec.ts', 'offline-controls.spec.ts']);
const remaining = new Set();
const reused = [];
for (const { spec, groups } of specs(source.suites)) {
  if (
    !checkBoth.has(spec.file) &&
    spec.tests.length &&
    spec.tests.every((test) => passed.has(JSON.stringify([spec.id, test.projectId])))
  ) {
    reused.push(spec.id);
    continue;
  }
  const titles = [...groups, spec.title];
  // If a title cannot fit on one Playwright list line, retest its whole file.
  const fileOnly = titles.some(
    (title) => !title.trim() || /[›\r\n]/u.test(title) || title !== title.trim(),
  );
  remaining.add(fileOnly ? spec.file : [spec.file, ...titles].join(' › '));
}
await writeFile(listPath, [...remaining].join('\n') + '\n');
// With no remaining tests, the installed passes already account for this shard.
// Otherwise the reporter adds the actual source results before the gate checks coverage.
await writeFile(
  scorePath,
  JSON.stringify({
    suite: 'combined',
    ...shard,
    tests: reused,
    passed: reused.length,
    skipped: 0,
    failures: [],
  }),
);
console.log(
  `Selected ${remaining.size} source test entries after ${reused.length} matching installed passes.`,
);
