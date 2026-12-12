import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, expect, it, vi } from 'vitest';
import { McpConnection } from '../src/main/mcp';
import { activeProfile, readDrafts, recoverDrafts } from '../src/main/update-recovery';
import { emptyDesignDraft } from '../src/shared/design';
import { languages } from '../src/shared/languages';

const id = randomUUID();
const session = { problem: { id: '0001-example' }, code: 'print(1)' };
const backup = {
  type: 'interview-workbench-backup',
  version: 1,
  workspace: { sessions: [session], designSessions: [{ id, problem_id: 'rate-limiter' }] },
  designs: [{ sessionId: id, draft: emptyDesignDraft() }],
};

async function fixture(value: unknown) {
  const root = await mkdtemp(join(tmpdir(), 'interview-recover-test-'));
  const file = join(root, 'pre-update.json');
  await writeFile(file, JSON.stringify(value));
  return { root, file };
}

it('keeps one solution per language and strips account, server, grading and chat data', async () => {
  const credential = 'private-key';
  const sessions = Object.keys(languages).map((language) => ({
    ...session,
    language,
    customInput: `["${language}", `,
    customRun: { input: credential },
    chat: [credential],
    submitted: true,
    attemptId: credential,
  }));
  const { file } = await fixture({
    ...backup,
    credentials: { apiKey: credential },
    settings: { mcpUrl: credential },
    workspace: { ...backup.workspace, sessions },
  });
  const drafts = await readDrafts(file);
  expect(drafts.workspace.sessions).toEqual(
    Object.keys(languages).map((language) => ({
      ...session,
      language,
      customInput: `["${language}", `,
    })),
  );
  expect(JSON.stringify(drafts)).not.toContain(credential);
});

it.each([
  ['unsupported version', { version: 2 }],
  ['wrong archive type', { type: 'workspace' }],
  [
    'invalid problem id',
    { workspace: { sessions: [{ ...session, problem: { id: '../escape' } }] }, designs: [] },
  ],
  [
    'unknown language',
    { workspace: { sessions: [{ ...session, language: 'other' }] }, designs: [] },
  ],
  [
    'oversize code',
    { workspace: { sessions: [{ ...session, code: 'é'.repeat(50_001) }] }, designs: [] },
  ],
  [
    'oversize argument draft',
    { workspace: { sessions: [{ ...session, customInput: 'x'.repeat(100_001) }] }, designs: [] },
  ],
  [
    'duplicate key',
    { workspace: { sessions: [session, { ...session, language: 'python' }] }, designs: [] },
  ],
  ['missing design', { designs: [] }],
  ['wrong design id', { designs: [{ sessionId: randomUUID(), draft: emptyDesignDraft() }] }],
  [
    'invalid diagram',
    { designs: [{ sessionId: id, draft: { ...emptyDesignDraft(), scene: {} } }] },
  ],
])('rejects %s without publishing a copy', async (_, changes) => {
  const { root, file } = await fixture({ ...backup, ...changes });
  await expect(readDrafts(file)).rejects.toThrow();
  expect(activeProfile(root)).toBe(root);
  expect(await readdir(root)).toEqual(['pre-update.json']);
});

const vault = {
  available: () => false,
  encrypt: () => {
    throw new Error('Unexpected vault access');
  },
  decrypt: () => {
    throw new Error('Unexpected vault access');
  },
};
it('keeps cancelled recovery and pre-existing directories out of the launch path', async () => {
  const { root, file } = await fixture(backup);
  await expect(
    recoverDrafts(root, file, root, undefined, vault, AbortSignal.abort()),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(await readdir(root)).toEqual(['pre-update.json']);
  const destination = join(root, 'Recovered workspace');
  await mkdir(destination);
  const saved = join(destination, 'workspace.json');
  await writeFile(saved, 'existing');
  await expect(
    recoverDrafts(root, file, root, undefined, vault, new AbortController().signal),
  ).rejects.toThrow(/already exists/);
  expect(await readFile(saved, 'utf8')).toBe('existing');
  expect(activeProfile(root)).toBe(root);
});

it.skipIf(process.platform === 'win32')(
  'refuses symbolic links to backups or external profiles',
  async () => {
    const { root, file } = await fixture(backup);
    const link = join(root, 'link');
    await symlink(file, link);
    await expect(readDrafts(link)).rejects.toThrow(/Unsupported backup/);
    await writeFile(join(root, 'recovery-complete'), '1');
    await symlink(root, join(root, 'Recovered workspace'));
    expect(activeProfile(root)).toBe(root);
  },
);

afterEach(() => vi.restoreAllMocks());

it('keeps all drafts in the backup when the catalog has no matching questions', async () => {
  const { root, file } = await fixture(backup);
  const connect = vi.spyOn(McpConnection.prototype, 'connect').mockResolvedValue();
  const call = vi
    .spyOn(McpConnection.prototype, 'call')
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce('');
  const result = await recoverDrafts(
    root,
    file,
    root,
    undefined,
    vault,
    new AbortController().signal,
  );
  expect(result).toEqual({ destination: null, restored: 0, skipped: 2 });
  expect(connect).toHaveBeenCalledWith(
    expect.objectContaining({ connection: 'local' }),
    '',
    expect.any(AbortSignal),
  );
  expect(call.mock.calls.map(([name]) => name)).toEqual(['list_problems', 'get_progress']);
  expect(await readdir(root)).toEqual(['pre-update.json']);
});

it('discards an incomplete profile if the local backend cannot start', async () => {
  const { root, file } = await fixture(backup);
  vi.spyOn(McpConnection.prototype, 'connect').mockRejectedValue(new Error('backend offline'));
  await expect(
    recoverDrafts(root, file, root, undefined, vault, new AbortController().signal),
  ).rejects.toThrow('Local catalog is unavailable');
  expect(await readdir(root)).toEqual(['pre-update.json']);
  expect(await readFile(file, 'utf8')).toBe(JSON.stringify(backup));
});
