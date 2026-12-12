import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { exportKit, updateAppLinks } from '../scripts/export-launch-kit.mjs';

const origin = 'https://workbench.example.org';
const previous = 'https://armandsyah.github.io/interview-mcp';

test('the launch kit changes only the exact app links and preserves the relative image paths', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'iw-launch-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const output = join(temp, 'review copy');
  const draftNames = ['organizer.md', 'dev-url-shortener.md', 'product-hunt.md'];
  const source = (name) => readFile(new URL('../../docs/launch/' + name, import.meta.url), 'utf8');
  const before = await Promise.all(draftNames.map(source));
  assert.equal(await exportKit(output, origin + '/'), origin);
  assert.deepEqual((await readdir(output)).sort(), ['launch', 'media']);
  const images = new Set();
  for (const [i, name] of draftNames.entries()) {
    const copy = await readFile(join(output, 'launch', name), 'utf8');
    assert.ok(copy.includes(origin + '/practice/'), name);
    const restored = copy.replaceAll(
      'https://github.com/ArmandSyah/interview-mcp/blob/main/docs/',
      '../',
    );
    assert.doesNotMatch(copy, /\]\(\.\.\/[^)]+\.md\)/);
    assert.equal(
      restored,
      before[i].replaceAll(previous + '/practice/', origin + '/practice/'),
      name,
    );
    assert.equal(await source(name), before[i], name);
    for (const [, path] of copy.matchAll(/\]\(([^)]+\.(?:png|gif))\)/g)) {
      images.add(path);
      assert.deepEqual(
        await readFile(join(output, 'launch', path)),
        await readFile(new URL('../../docs/launch/' + path, import.meta.url)),
        path,
      );
    }
  }
  assert.equal(images.size, 5);
  assert.equal((await readdir(output, { recursive: true })).length, 10);
  const personal = join(output, 'launch', 'organizer.md');
  await writeFile(personal, 'Personal edits');
  await assert.rejects(exportKit(output, origin), { code: 'EEXIST' });
  assert.equal(await readFile(personal, 'utf8'), 'Personal edits');
});

test('a redirect target, another project, an unrelated path and a similar question ID remain unchanged', () => {
  for (const url of [
    'https://example.org/?to=' + previous + '/practice/',
    previous + '-copy/practice/',
    previous + '/practice/other/',
    previous + '/practice/design/#design-link-aliases-copy',
  ]) {
    const link = `[source](${url})`;
    assert.equal(updateAppLinks(link, origin), link);
  }
});

test('an invalid production address creates no directory', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'iw-launch-invalid-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  await assert.rejects(exportKit(join(temp, 'kit'), origin + '/practice/'), /IWB_PUBLIC_URL/);
  assert.deepEqual(await readdir(temp), []);
});
