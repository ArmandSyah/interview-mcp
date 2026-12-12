import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { verifyRelease } from '../scripts/verify-release';
import { compareVersions, ReleaseUpdates, verifyReleaseManifest } from '../src/main/updates';

const keys = generateKeyPairSync('ed25519');
const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const bytes = Buffer.from('fixture installer, never executed');

it.each(['check', 'download'] as const)('permits retry after cancellation of %s', async (stage) => {
  const root = await mkdtemp(join(tmpdir(), 'interview-update-cancel-'));
  let hold = true;
  let entered!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const request = async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input);
    const metadata = url.includes('api.github.com');
    if (
      hold &&
      ((stage === 'check' && metadata) || (stage === 'download' && url.endsWith('.AppImage')))
    ) {
      return new Promise<Response>((_resolve, reject) => {
        options!.signal!.addEventListener(
          'abort',
          () => reject(new Error('Fixture request cancelled')),
          { once: true },
        );
        entered();
      });
    }
    if (metadata) return Response.json(releaseMetadata());
    if (url.endsWith('signed-release.json')) return Response.json(envelope());
    return new Response(bytes);
  };
  const updates = new ReleaseUpdates(root, '0.2.0', publicKey, 'linux', 'x64', request);
  if (stage === 'download') await updates.check('stable');
  const rejected = expect(
    stage === 'check' ? updates.check('stable') : updates.download(),
  ).rejects.toThrow('cancelled');
  await started;
  updates.cancelPending();
  await rejected;
  hold = false;
  expect((await updates.check('stable')).state).toBe('available');
  expect((await updates.download()).state).toBe('ready');
  const launch = vi.fn();
  await updates.openInstaller(async () => true, launch);
  expect(launch).toHaveBeenCalledWith(expect.stringMatching(/fixture\.AppImage$/));
});

function manifest() {
  return {
    formatVersion: 1,
    version: '0.3.0',
    engineVersion: '0.3.0',
    channel: 'stable',
    minSchemaVersion: 4,
    maxSchemaVersion: 4,
    releasedAt: '2026-10-01T00:00:00Z',
    notes: 'Fixture release',
    artifacts: [
      {
        platform: 'linux',
        arch: 'x64',
        url: 'https://github.com/ArmandSyah/interview-mcp/releases/download/v0.3.0/fixture.AppImage',
        size: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      },
    ],
  };
}

function releaseMetadata(release = manifest()) {
  const tag = 'v' + release.version;
  return {
    draft: false,
    prerelease: release.channel === 'beta',
    tag_name: tag,
    assets: [
      {
        name: 'signed-release.json',
        size: Buffer.byteLength(JSON.stringify(envelope(release))),
        digest: null,
        browser_download_url: `https://github.com/ArmandSyah/interview-mcp/releases/download/${tag}/signed-release.json`,
      },
      ...release.artifacts.map((item) => ({
        name: item.url.split('/').at(-1)!,
        browser_download_url: item.url,
        size: item.size,
        digest: 'sha256:' + item.sha256,
      })),
    ],
  };
}

it.each(['absent', 'wrong URL', 'wrong size', 'wrong checksum'])(
  'does not offer a signed installer when the release asset has a problem (%s)',
  async (issue) => {
    const metadata = releaseMetadata();
    const installer = metadata.assets[1];
    if (issue === 'absent') metadata.assets.pop();
    if (issue === 'wrong URL') installer.browser_download_url += '.old';
    if (issue === 'wrong size') installer.size = bytes.length + 1;
    if (issue === 'wrong checksum') installer.digest = 'sha256:' + '0'.repeat(64);
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json(metadata))
      .mockResolvedValueOnce(Response.json(envelope()));
    const updates = new ReleaseUpdates('/tmp/unused', '0.2.0', publicKey, 'linux', 'x64', request);
    await expect(updates.check('stable')).rejects.toThrow('release asset');
    expect(updates.info().state).toBe('idle');
    await expect(updates.download()).rejects.toThrow('Check for an available');
    expect(request).toHaveBeenCalledTimes(2);
  },
);

it('finds a signed beta after an unrelated desktop preview', async () => {
  const beta = manifest();
  beta.version = beta.engineVersion = '0.3.0-beta.1';
  beta.channel = 'beta';
  beta.artifacts[0].url = beta.artifacts[0].url.replace('v0.3.0', 'v' + beta.version);
  const preview = {
    draft: false,
    prerelease: true,
    tag_name: 'desktop-v0.2.0-preview.e9f2c5f',
    assets: [],
  };
  const data = releaseMetadata(beta);
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json([preview, data]))
    .mockResolvedValueOnce(Response.json(envelope(beta)));
  const updates = new ReleaseUpdates('/tmp/unused', '0.2.0', publicKey, 'linux', 'x64', request);
  expect(await updates.check('beta')).toMatchObject({ state: 'available', version: beta.version });
  expect(request).toHaveBeenLastCalledWith(data.assets[0].browser_download_url, expect.anything());
});

it('cancels the response body if creating the download file fails', async () => {
  const root = await mkdtemp(join(tmpdir(), 'interview-update-open-failure-'));
  let cancelled = false;
  const request = async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('api.github.com')) return Response.json(releaseMetadata());
    if (url.endsWith('signed-release.json')) return Response.json(envelope());
    const directory = join(root, 'updates', '0.3.0');
    await rm(directory, { recursive: true });
    await writeFile(directory, 'Fixture obstruction');
    return new Response(
      new ReadableStream({
        cancel() {
          cancelled = true;
        },
      }),
    );
  };
  const updates = new ReleaseUpdates(root, '0.2.0', publicKey, 'linux', 'x64', request);
  await updates.check('stable');
  await expect(updates.download()).rejects.toThrow();
  expect(cancelled).toBe(true);
  expect(updates.info().state).toBe('available');
});
function envelope(value = manifest()) {
  const payload = Buffer.from(JSON.stringify(value));
  return {
    payload: payload.toString('base64'),
    signature: sign(null, payload, keys.privateKey).toString('base64'),
  };
}

it('orders beta and stable versions without lexicographic mistakes', () => {
  expect(compareVersions('0.10.0', '0.9.0')).toBe(1);
  expect(compareVersions('0.3.0-beta.11', '0.3.0-beta.2')).toBe(1);
  expect(compareVersions('0.3.0', '0.3.0-beta.11')).toBe(1);
  expect(compareVersions('0.2.0', '0.3.0')).toBe(-1);
});
it('rejects unsigned/tampered releases, channel mixing, foreign URLs, and engine/schema mismatch', () => {
  expect(verifyReleaseManifest(envelope(), publicKey, 'stable').version).toBe('0.3.0');
  const tampered = envelope();
  tampered.payload = Buffer.from('{}').toString('base64');
  expect(() => verifyReleaseManifest(tampered, publicKey, 'stable')).toThrow('signature');
  expect(() => verifyReleaseManifest(envelope(), publicKey, 'beta')).toThrow('channel');
  expect(() =>
    verifyReleaseManifest(envelope({ ...manifest(), engineVersion: '0.4.0' }), publicKey, 'stable'),
  ).toThrow('together');
  expect(() =>
    verifyReleaseManifest(envelope({ ...manifest(), minSchemaVersion: 5 }), publicKey, 'stable'),
  ).toThrow('schema');
  const external = manifest();
  external.artifacts[0].url = 'https://untrusted.invalid/fixture.AppImage';
  expect(() => verifyReleaseManifest(envelope(external), publicKey, 'stable')).toThrow(
    'repository',
  );
});
it('never calls the network when signing is unconfigured', async () => {
  const request = vi.fn();
  const updates = new ReleaseUpdates('/tmp/unused', '0.2.0', '', 'linux', 'x64', request);
  expect((await updates.check('stable')).state).toBe('unconfigured');
  expect(request).not.toHaveBeenCalled();
});
it('verifies metadata and downloaded bytes, and catches post-download tampering before opening', async () => {
  const root = await mkdtemp(join(tmpdir(), 'interview-update-'));
  const request = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('api.github.com')) return Response.json(releaseMetadata());
    if (url.endsWith('signed-release.json')) return Response.json(envelope());
    return new Response(bytes);
  });
  const updates = new ReleaseUpdates(root, '0.2.0', publicKey, 'linux', 'x64', request);
  expect((await updates.check('stable')).state).toBe('available');
  expect((await updates.download()).state).toBe('ready');
  const launch = vi.fn();
  const path = join(root, 'updates', '0.3.0', 'fixture.AppImage');
  await expect(
    updates.openInstaller(async () => {
      await expect(updates.check('stable')).rejects.toThrow('already running');
      await expect(updates.download()).rejects.toThrow('Check for an available');
      const replacement = Buffer.from(bytes);
      replacement[0] ^= 1;
      await writeFile(path, replacement);
      return true;
    }, launch),
  ).rejects.toThrow('changed');
  expect(launch).not.toHaveBeenCalled();
  expect((await updates.check('stable')).state).toBe('available');
  await updates.download();
  await updates.openInstaller(async () => true, launch);
  expect(launch).toHaveBeenCalledExactlyOnceWith(path);
});
it('rejects corrupted downloads and redirects to loopback or another host', async () => {
  const root = await mkdtemp(join(tmpdir(), 'interview-update-'));
  let redirect = false;
  const request = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('api.github.com')) return Response.json(releaseMetadata());
    if (url.endsWith('signed-release.json')) return Response.json(envelope());
    return redirect
      ? new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/private' } })
      : new Response(Buffer.from('damaged'));
  });
  const updates = new ReleaseUpdates(root, '0.2.0', publicKey, 'linux', 'x64', request);
  await updates.check('stable');
  await expect(updates.download()).rejects.toThrow('checksum');
  expect(updates.info().state).toBe('available');
  redirect = true;
  await expect(updates.download()).rejects.toThrow('redirect');
});

it.each([
  ['fixture.exe', 'platform'],
  ['nested/fixture.AppImage', 'release version'],
  ['fixture.AppImage?download=1', 'repository'],
])('rejects a signed Linux installer with an invalid path %s', (name, reason) => {
  const release = manifest();
  const artifact = release.artifacts[0];
  artifact.url = artifact.url.replace('fixture.AppImage', name);
  expect(() => verifyReleaseManifest(envelope(release), publicKey, 'stable')).toThrow(reason);
});

it('rejects two installers for the same platform, architecture, and format', () => {
  const release = manifest();
  const first = release.artifacts[0];
  release.artifacts.push({ ...first, url: first.url.replace('fixture.', 'other.') });
  expect(() => verifyReleaseManifest(envelope(release), publicKey, 'stable')).toThrow('Duplicate');
});

it('checks all staged installers against a trusted key, expected tag, and checksum file', async ({
  onTestFinished,
}) => {
  const directory = await mkdtemp(join(tmpdir(), 'interview-staged-release-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const keyFile = join(directory, 'public.pem');
  const sums = join(directory, 'SHA256SUMS.txt');
  const signed = join(directory, 'signed-release.json');
  const release = manifest();
  const first = release.artifacts[0];
  const names = ['fixture.AppImage', 'linux.deb', 'windows.exe', 'mac.dmg'];
  release.artifacts = names.map((name, i) => ({
    ...first,
    platform: ['linux', 'linux', 'win32', 'darwin'][i],
    size: Buffer.byteLength(name),
    sha256: createHash('sha256').update(name).digest('hex'),
    url: first.url.replace(names[0], name),
  }));
  const checksums = names.map((name, i) => `${release.artifacts[i].sha256}  ${name}\r\n`).join('');
  const run = (tag = 'v0.3.0') => verifyRelease(directory, keyFile, 'stable', tag);
  await writeFile(keyFile, publicKey);
  await writeFile(signed, JSON.stringify(envelope(release)));
  await writeFile(sums, checksums);
  for (const name of names) await writeFile(join(directory, name), name);
  await expect(run()).resolves.toBe(4);
  await expect(run('v0.4.0')).rejects.toThrow('release tag');
  const wrongKey = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' });
  await writeFile(keyFile, wrongKey);
  await expect(run()).rejects.toThrow('signature is invalid');
  await writeFile(keyFile, publicKey);
  const bad = envelope(release);
  bad.signature = Buffer.alloc(64).toString('base64');
  await writeFile(signed, JSON.stringify(bad));
  await expect(run()).rejects.toThrow('signature is invalid');
  await writeFile(signed, JSON.stringify(envelope(release)));
  await writeFile(sums, checksums.replace(release.artifacts[0].sha256, '0'.repeat(64)));
  await expect(run()).rejects.toThrow('disagrees with the signed manifest for fixture.AppImage');
  await writeFile(sums, checksums.split('\r\n').slice(1).join('\r\n'));
  await expect(run()).rejects.toThrow('disagrees with the signed manifest for fixture.AppImage');
  await writeFile(sums, checksums + checksums);
  await expect(run()).rejects.toThrow('duplicate checksum');
  await writeFile(sums, checksums);
  const extra = join(directory, 'extra.exe');
  await writeFile(extra, bytes);
  await expect(run()).rejects.toThrow('missing from signed manifest: extra.exe');
  await rm(extra);
  const last = join(directory, 'mac.dmg');
  await writeFile(last, 'bad.dmg');
  await expect(run()).rejects.toThrow('checksum mismatch: mac.dmg');
  await writeFile(last, 'mac.dmg!');
  await expect(run()).rejects.toThrow('checksum mismatch: mac.dmg');
  await rm(last);
  await expect(run()).rejects.toThrow('Missing regular installer file: mac.dmg');
});

it.each([
  { appImage: '/home/candidate/Workbench.AppImage', preferred: 'fixture.AppImage' },
  { appImage: undefined, preferred: 'fixture.deb' },
])(
  'selects $preferred even if the other Linux format appears first',
  async ({ appImage, preferred }) => {
    const root = await mkdtemp(join(tmpdir(), 'interview-installer-choice-'));
    vi.stubEnv('APPIMAGE', appImage);
    try {
      const release = manifest();
      const image = release.artifacts[0];
      const deb = { ...image, url: image.url.replace('.AppImage', '.deb') };
      release.artifacts = appImage ? [deb, image] : [image, deb];
      const base = image.url.slice(0, image.url.lastIndexOf('/') + 1);
      const request = vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes('api.github.com')) return Response.json(releaseMetadata(release));
        if (url.endsWith('signed-release.json')) return Response.json(envelope(release));
        expect(url).toBe(base + preferred);
        return new Response(bytes);
      });
      const updates = new ReleaseUpdates(root, '0.2.0', publicKey, 'linux', 'x64', request);
      expect((await updates.check('stable')).state).toBe('available');
      expect((await updates.download()).state).toBe('ready');
      expect(await readFile(join(root, 'updates', '0.3.0', preferred))).toEqual(bytes);
    } finally {
      vi.unstubAllEnvs();
      await rm(root, { recursive: true, force: true });
    }
  },
);
