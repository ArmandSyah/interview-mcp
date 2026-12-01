import { readFile, writeFile } from 'node:fs/promises';

const [installedPath, sourcePath, listPath] = process.argv.slice(2);
const installed = JSON.parse(await readFile(installedPath, 'utf8'));
const source = JSON.parse(await readFile(sourcePath, 'utf8'));

function* specs(suites, groups = []) {
  for (const suite of suites) {
    for (const spec of suite.specs ?? []) yield { spec, groups };
    for (const child of suite.suites ?? []) yield* specs([child], [...groups, child.title]);
  }
}

const passed = new Set();
for (const { spec } of specs(installed.suites)) {
  for (const test of spec.tests) {
    if (test.results.at(-1)?.status === 'passed')
      passed.add(JSON.stringify([spec.id, test.projectId]));
  }
}

// Start with the source inventory so a case registered only from source is also selected.
const remaining = new Set();
for (const { spec, groups } of specs(source.suites)) {
  if (spec.tests.every((test) => passed.has(JSON.stringify([spec.id, test.projectId])))) continue;
  const titles = [...groups, spec.title];
  // If a title cannot fit on one Playwright list line, retest its whole file.
  const fileOnly = titles.some(
    (title) => !title.trim() || /[›\r\n]/u.test(title) || title !== title.trim(),
  );
  remaining.add(fileOnly ? spec.file : [spec.file, ...titles].join(' › '));
}
await writeFile(listPath, [...remaining].join('\n') + '\n');
console.log(
  `Selected ${remaining.size} source test entries after ${passed.size} installed passes.`,
);
