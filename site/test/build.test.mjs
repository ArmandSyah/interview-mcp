import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const buildScript = fileURLToPath(new URL('../build.mjs', import.meta.url));
const publicSource = fileURLToPath(new URL('../public/', import.meta.url));
test('build excludes unlisted public files and removes stale output', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'interview-site-build-'));
  try {
    await cp(publicSource, join(directory, 'public'), { recursive: true });
    await symlink(fileURLToPath(new URL('../src/', import.meta.url)), join(directory, 'src'), 'dir');
    await writeFile(join(directory, 'public', 'private-notes.txt'), 'DO_NOT_PUBLISH');
    await mkdir(join(directory, 'dist'));
    await writeFile(join(directory, 'dist', 'old-settings.json'), 'DO_NOT_PUBLISH');
    await writeFile(join(directory, 'public/fonts', 'unlisted.txt'), 'not for publishing');
    const result = spawnSync(process.execPath, [buildScript], { cwd: directory, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual((await readdir(join(directory, 'dist'))).sort(), ['app.js', 'appearance.css', 'appearance.js', 'auth-callback.html', 'auth-callback.js', 'coding-workbench.png', 'config.json', 'demos', 'design-workbench.png', 'fonts', 'index.html', 'styles.css']);
    assert.deepEqual((await readdir(join(directory, 'dist/fonts'))).sort(), ['Roboto-LICENSE.txt', 'roboto-latin-wght-normal.woff2']);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
test('invalid configuration cannot replace a previously safe build', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'interview-site-build-'));
  try {
    await cp(publicSource, join(directory, 'public'), { recursive: true });
    await symlink(fileURLToPath(new URL('../src/', import.meta.url)), join(directory, 'src'), 'dir');
    await writeFile(join(directory, 'public', 'config.json'), JSON.stringify({ paymentMode: 'sandbox', paddleClientToken: 'pdl_sdbx_apikey_example' }));
    await mkdir(join(directory, 'dist'));
    await writeFile(join(directory, 'dist', 'config.json'), '{}');
    const result = spawnSync(process.execPath, [buildScript], { cwd: directory, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.equal(await readFile(join(directory, 'dist', 'config.json'), 'utf8'), '{}');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('retiring a question also removes the screenshot, debrief, recordings and captions', async () => {
  const { publishSamples } = await import('../publish-samples.mjs');
  const { readCatalog } = await import('../../shared/question-plans.mjs');
  const output = await mkdtemp(join(tmpdir(), 'interview-sample-access-'));
  try {
    const catalog = readCatalog();
    const coding = catalog.coding.find(q => q.id === '0002-peak-signal-window');
    const design = catalog.design.find(q => q.id === 'design-link-aliases');
    const screen = catalog.coding.find(q => q.id === '0001-category-burst-window');
    coding.tier = design.tier = screen.tier = 'free';
    await publishSamples(output, catalog);
    assert.equal((await readdir(join(output, 'demos'))).length, 12);
    const home = () => readFile(join(output, 'index.html'), 'utf8');
    assert.match(await home(), /id="sample-comparison"/);
    design.tier = 'pro';
    await publishSamples(output, catalog);
    assert.doesNotMatch(await home(), /sample-comparison|opens .*summer|design-link-aliases/);
    assert.match(await home(), /id="sample-debrief"/);
    design.tier = 'free';
    screen.tier = coding.tier = 'pro';
    await publishSamples(output, catalog);
    assert.match(await home(), /id="sample-comparison"/);
    assert.doesNotMatch(await home(), /coding-workbench|sample-debrief|coding-prediction|show-coding/);
    assert.deepEqual((await readdir(output)).sort(), ['demos', 'index.html']);
    assert.deepEqual((await readdir(join(output, 'demos'))).sort(), ['design-checkpoint.gif', 'design-checkpoint.mp4', 'design-checkpoint.png', 'design-revision.vtt', 'design-revision.webm', 'index.html', 'timestamps.js']);
    design.tier = 'pro';
    await publishSamples(output, catalog);
    assert.deepEqual(await readdir(output), ['index.html']);
    assert.doesNotMatch(await home(), /sample-sessions|design-revision|workspace-image|sample-comparison|design-link-aliases/);
  } finally { await rm(output, { recursive: true, force: true }); }
});
