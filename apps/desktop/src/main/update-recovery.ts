import { lstatSync } from 'node:fs';
import { lstat, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { isLanguage, sessionKey } from '../shared/languages';
import { validateDraft, validateLibrary } from './design-storage';
import { McpConnection } from './mcp';
import { WorkbenchService, type Vault } from './service';
import { LocalStore } from './storage';

const recovered = 'Recovered workspace';
const ready = 'recovery-complete';

// Select the whole profile before Electron opens storage or the local server opens its database.
export function activeProfile(root: string): string {
  for (;;) {
    const child = join(root, recovered);
    if (
      !lstatSync(child, { throwIfNoEntry: false })?.isDirectory() ||
      !lstatSync(join(child, ready), { throwIfNoEntry: false })?.isFile()
    )
      return root;
    root = child;
  }
}

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/);
const archive = z.object({
  type: z.literal('interview-workbench-backup'),
  version: z.literal(1),
  workspace: z.object({
    sessions: z.array(
      z.object({
        problem: z.object({ id }),
        language: z.string().refine(isLanguage).default('python'),
        code: z.string().refine((code) => Buffer.byteLength(code) <= 100_000),
        customInput: z.string().max(100_000).optional(),
      }),
    ),
    activeProblemId: z.string().nullish(),
    designSessions: z.array(z.object({ id: z.string().uuid(), problem_id: id })).default([]),
    activeDesignSessionId: z.string().nullish(),
    mode: z.enum(['coding', 'design']).default('coding'),
  }),
  designs: z
    .array(z.object({ sessionId: z.string().uuid(), draft: z.unknown().transform(validateDraft) }))
    .default([]),
  designLibrary: z.unknown().transform(validateLibrary).default([]),
});

export async function readDrafts(file: string) {
  const info = await lstat(file);
  if (!info.isFile() || info.size > 128 * 1024 * 1024) throw new Error('Unsupported backup file');
  const data = archive.parse(JSON.parse(await readFile(file, 'utf8')));
  const { sessions, designSessions } = data.workspace;
  const designIds = new Set(designSessions.map((item) => item.id));
  if (
    new Set(sessions.map(sessionKey)).size !== sessions.length ||
    designIds.size !== designSessions.length ||
    data.designs.length !== designSessions.length ||
    data.designs.some((item) => !designIds.delete(item.sessionId))
  )
    throw new Error('Duplicate or missing draft');
  return data;
}

/** Use only current catalog entries and fresh local attempts. Never import account or grading state. */
export async function recoverDrafts(
  root: string,
  file: string,
  appRoot: string,
  backend: string | undefined,
  vault: Vault,
  signal: AbortSignal,
) {
  const destination = join(root, recovered);
  if (lstatSync(destination, { throwIfNoEntry: false }))
    throw new Error('Recovery folder already exists');
  const { workspace, designs, designLibrary } = await readDrafts(file);
  signal.throwIfAborted();
  const staging = await mkdtemp(join(root, '.recovery-'));
  let restored = 0;
  let skipped = 0;
  try {
    const copy = new WorkbenchService(
      new LocalStore(staging),
      new McpConnection(appRoot, staging, backend),
      vault,
      () => {},
    );
    try {
      await copy.initialize(signal, undefined, true);
      const catalog = copy.snapshot();
      if (catalog.connection !== 'connected') throw new Error('Local catalog is unavailable');
      const local = new Set<string>();
      for (const session of workspace.sessions) {
        signal.throwIfAborted();
        const problem = catalog.problems.find(
          (item) => item.id === session.problem.id && item.tier !== 'pro',
        );
        if (!problem || !(problem.languages ?? ['python']).includes(session.language)) {
          skipped++;
          continue;
        }
        await copy.startProblem(problem.id, session.language);
        const key = sessionKey(session);
        await copy.saveCode(key, session.code);
        if (session.customInput !== undefined) {
          const attempt = copy.store
            .workspace(catalog.workspaceId)
            .sessions.find((s) => sessionKey(s) === key)!;
          await copy.saveCustomInput(catalog.workspaceId, attempt.attemptId, session.customInput);
        }
        local.add(key);
        restored++;
      }
      if (workspace.activeProblemId && local.has(workspace.activeProblemId))
        await copy.activateProblem(workspace.activeProblemId);
      const drafts = new Map(designs.map((item) => [item.sessionId, item.draft]));
      const designIds = new Map<string, string>();
      for (const session of workspace.designSessions) {
        signal.throwIfAborted();
        if (
          !catalog.designProblems.some(
            (item) => item.id === session.problem_id && item.tier !== 'pro',
          )
        ) {
          skipped++;
          continue;
        }
        await copy.startDesign(session.problem_id, true);
        const newId = copy.store.workspace(catalog.workspaceId).activeDesignSessionId!;
        await copy.saveDesignDraft(newId, drafts.get(session.id)!);
        designIds.set(session.id, newId);
        restored++;
      }
      const active = designIds.get(workspace.activeDesignSessionId ?? '');
      if (active) await copy.activateDesign(active);
      if (designLibrary.length) await copy.saveDesignLibrary(catalog.workspaceId, designLibrary);
      if (local.size && workspace.mode === 'coding' && designIds.size) await copy.setMode('coding');
    } finally {
      await copy.close();
    }
    signal.throwIfAborted();
    if (restored || designLibrary.length) {
      await writeFile(join(staging, ready), '1', { flag: 'wx', mode: 0o600 });
      signal.throwIfAborted();
      await rename(staging, destination);
      return { destination, restored, skipped };
    }
    return { destination: null, restored, skipped };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
