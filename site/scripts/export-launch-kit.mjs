import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { publicOrigin } from '../production/settings.mjs';

const drafts = ['launch/organizer.md', 'launch/dev-url-shortener.md', 'launch/product-hunt.md'];
const assets = [
  'launch/workbench-mark.png',
  'launch/reopened-checkpoint.png',
  'launch/coding-draft.png',
  'media/design-checkpoint.png',
  'media/design-checkpoint.gif',
];

const previous = 'https://armandsyah.github.io/interview-mcp';
const repositoryDocs = 'https://github.com/ArmandSyah/interview-mcp/blob/main/docs/';
const appPaths = [
  '/practice/',
  '/practice/#0002-peak-signal-window/python',
  '/practice/design/#design-link-aliases',
];

// The invitation and maker comment use Markdown links. The product URL is plain text.
export function updateAppLinks(text, origin) {
  return text.replace(/(?<=^|\s|\]\()https:\/\/[^\s)]+/g, (url) => {
    const path = appPaths.find((path) => url === previous + path);
    return path ? origin + path : url;
  });
}

export async function exportKit(output, address) {
  const origin = publicOrigin(address);
  const files = [];
  for (const path of [...drafts, ...assets]) {
    const data = await readFile(new URL('../../docs/' + path, import.meta.url));
    const copy = drafts.includes(path)
      ? updateAppLinks(data.toString(), origin).replace(
          /\]\(\.\.\/(friends-pilot|launch-plan|media\/README)\.md\)/g,
          '](' + repositoryDocs + '$1.md)',
        )
      : data;
    files.push([path, copy]);
  }
  // Reserve a new directory before writing. An existing directory may contain personal edits.
  await mkdir(output);
  await mkdir(join(output, 'launch'));
  await mkdir(join(output, 'media'));
  for (const [path, data] of files) await writeFile(join(output, path), data, { flag: 'wx' });
  return origin;
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 3 || !process.argv[2])
      throw Error('Usage: node site/scripts/export-launch-kit.mjs NEW_DIRECTORY');
    const origin = await exportKit(process.argv[2], process.env.IWB_PUBLIC_URL);
    console.log(`Saved three drafts and five images for ${origin} in ${process.argv[2]}.`);
  } catch (error) {
    console.error(
      error.code === 'EEXIST'
        ? 'Choose a new directory. The destination already exists.'
        : error.message,
    );
    process.exitCode = 1;
  }
}
