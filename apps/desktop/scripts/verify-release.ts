import { readFile, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { matchesInstaller, verifyReleaseManifest } from '../src/main/updates.ts';

export async function verifyRelease(
  directory: string,
  keyFile: string,
  channel: string,
  tag: string,
) {
  if (!directory || !keyFile || (channel !== 'stable' && channel !== 'beta') || !tag)
    throw new Error('Usage: npm run verify:release -- DIRECTORY PUBLIC_KEY.pem stable|beta TAG');

  const envelope = await readFile(join(directory, 'signed-release.json'));
  if (envelope.length > 400_000) throw new Error('Release metadata is too large');
  const manifest = verifyReleaseManifest(
    JSON.parse(envelope.toString('utf8')),
    await readFile(keyFile, 'utf8'),
    channel,
  );
  if (tag !== 'v' + manifest.version)
    throw new Error('Signed version does not match the release tag');

  const checksums = new Map<string, string>();
  const lines = await readFile(join(directory, 'SHA256SUMS.txt'), 'utf8');
  for (const line of lines.trimEnd().split(/\r?\n/)) {
    const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
    if (!match || checksums.has(match[2]))
      throw new Error(`Invalid or duplicate checksum: ${line}`);
    checksums.set(match[2], match[1]);
  }

  const files = await readdir(directory, { withFileTypes: true });
  const names = new Set<string>();
  for (const artifact of manifest.artifacts) {
    const name = basename(new URL(artifact.url).pathname);
    names.add(name);
    if (!files.some((entry) => entry.name === name && entry.isFile()))
      throw new Error(`Missing regular installer file: ${name}`);
    if (checksums.get(name) !== artifact.sha256)
      throw new Error(`SHA256SUMS.txt disagrees with the signed manifest for ${name}`);
    if (!(await matchesInstaller(join(directory, name), artifact)))
      throw new Error(`Installer size or checksum mismatch: ${name}`);
  }
  for (const name of [...checksums.keys(), ...files.map((entry) => entry.name)]) {
    if (/\.(exe|deb|AppImage|dmg)$/i.test(name) && !names.has(name))
      throw new Error(`Installer missing from signed manifest: ${name}`);
  }
  return names.size;
}

if (import.meta.main) {
  const [directory, keyFile, channel, tag] = process.argv.slice(2);
  const count = await verifyRelease(directory, keyFile, channel, tag);
  console.log(
    `Verified ${count} ${count === 1 ? 'installer' : 'installers'} for ${channel} ${tag}.`,
  );
}
