import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { createOnlineInterviews } from '../src/main/online-interview';

const projects = 'https://preview.supabase.co';
const alice = '77777777-7777-4777-8777-777777777777';
const bob = '88888888-8888-4888-8888-888888888888';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it.each([false, true])(
  'keeps auth in the main process and uses the available credential store (%s)',
  async (persistent) => {
    vi.stubEnv('INTERVIEW_SUPABASE_URL', projects);
    vi.stubEnv('INTERVIEW_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    const root = await mkdtemp(join(tmpdir(), 'online-account-'));
    const headers = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: RequestInfo | URL, init: RequestInit) => {
        const target = new URL(String(url));
        expect(target.origin).toBe(projects);
        expect(init.redirect).toBe('error');
        if (target.pathname === '/auth/v1/token')
          return Response.json({
            access_token: 'test-access',
            refresh_token: 'test-refresh',
            expires_in: 3600,
            token_type: 'bearer',
            user: {
              id: alice,
              email: 'person@example.com',
              aud: 'authenticated',
              app_metadata: {},
              user_metadata: {},
            },
          });
        if (target.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
        expect(target.pathname).toBe('/functions/v1/interview-session');
        headers(new Headers(init.headers).get('authorization'));
        return Response.json({ sessions: [] });
      }),
    );
    const vault = {
      available: () => persistent,
      encrypt: (s: string) => Buffer.from(s).toString('base64'),
      decrypt: (s: string) => Buffer.from(s, 'base64').toString('utf8'),
    };
    const build = () =>
      createOnlineInterviews(root, vault, async () => {
        throw new Error('Unexpected browser sign-in');
      });
    try {
      const api = build();
      expect(api.configuration().enabled).toBe(true);
      await api.signIn({ email: 'person@example.com', password: 'pass' });
      expect(await api.identity()).toBe(alice);
      await expect(
        api.request({ endpoint: 'interview-session', owner: bob, payload: { action: 'list' } }),
      ).rejects.toThrow('Sign in again');
      await expect(
        api.request({ endpoint: 'https://other.test', owner: alice, payload: {} }),
      ).rejects.toThrow();
      expect(headers).not.toHaveBeenCalled();
      expect(
        await api.request({
          endpoint: 'interview-session',
          owner: alice,
          payload: { action: 'list' },
        }),
      ).toEqual({ sessions: [] });
      expect(headers).toHaveBeenCalledWith('Bearer test-access');
      expect(await build().identity()).toBe(persistent ? alice : null);
      if (persistent) {
        const dir = join(root, 'online-account');
        const [name] = await readdir(dir);
        expect(await readFile(join(dir, name), 'utf8')).not.toContain('test-refresh');
      } else expect(await readdir(root)).toEqual([]);
      await api.signOut();
      expect(await build().identity()).toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

it('only permits signup when enabled and sends credentials to the configured project', async () => {
  vi.stubEnv('INTERVIEW_SUPABASE_URL', projects);
  vi.stubEnv('INTERVIEW_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  const root = await mkdtemp(join(tmpdir(), 'online-signup-'));
  const vault = { available: () => false, encrypt: (v: string) => v, decrypt: (v: string) => v };
  try {
    const signup = vi.fn(async (url: RequestInfo | URL, init: RequestInit) => {
      expect(new URL(String(url)).href).toBe(projects + '/auth/v1/signup');
      const submitted = JSON.parse(String(init.body));
      expect(submitted.code_challenge_method).toBe('s256');
      expect(submitted.email).toBe('candidate@example.invalid');
      return Response.json({ id: alice, email: submitted.email, identities: [] });
    });
    vi.stubGlobal('fetch', signup);
    const credentials = { email: 'candidate@example.invalid', password: 'test-password-only' };
    vi.stubEnv('INTERVIEW_SUPABASE_PUBLIC_SIGNUP', 'false');
    await expect(createOnlineInterviews(root, vault, vi.fn()).signUp(credentials)).rejects.toThrow(
      'closed',
    );
    expect(signup).not.toHaveBeenCalled();
    vi.stubEnv('INTERVIEW_SUPABASE_PUBLIC_SIGNUP', 'true');
    const account = createOnlineInterviews(root, vault, vi.fn());
    await account.signUp(credentials);
    expect(signup).toHaveBeenCalledOnce();
    expect(await account.identity()).toBeNull();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('sends new hosted jobs only to the configured gateway and reads results from Supabase', async () => {
  vi.stubEnv('INTERVIEW_SUPABASE_URL', projects);
  vi.stubEnv('INTERVIEW_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubEnv('INTERVIEW_SUBMISSION_ORIGIN', 'https://workbench.example');
  const vault = {
    available: () => false,
    encrypt: (v: string) => v,
    decrypt: (v: string) => v,
  };
  const targets: string[] = [];
  const plan = {
    tier: 'pro',
    runs: { remaining: 9, limit: 15, resetAt: '2030-05-05T08:00:00Z' },
    reviews: { remaining: 2, limit: 7, resetAt: '2030-05-06T00:00:00Z' },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: RequestInfo | URL, init: RequestInit) => {
      if (new URL(String(url)).pathname === '/auth/v1/token')
        return Response.json({
          access_token: 'current-session',
          refresh_token: 'local-fixture',
          expires_in: 3600,
          token_type: 'bearer',
          user: {
            id: alice,
            email: 'candidate@example.invalid',
            aud: 'authenticated',
            app_metadata: {},
            user_metadata: {},
          },
        });
      targets.push(String(url));
      expect(init.redirect).toBe('error');
      const headers = new Headers(init.headers);
      expect(headers.get('authorization')).toBe('Bearer current-session');
      if (String(url).endsWith('/api/code-runs')) {
        expect(headers.has('apikey')).toBe(false);
        return Response.json(
          { error: 'capacity' },
          { status: 429, headers: { 'Retry-After': '37' } },
        );
      }
      if (JSON.parse(String(init.body)).action === 'capabilities') {
        expect(JSON.parse(String(init.body))).toEqual({ action: 'capabilities' });
        return Response.json({ plan });
      }
      return Response.json({ status: 'finished' });
    }),
  );
  const api = createOnlineInterviews(tmpdir(), vault, vi.fn());
  await api.signIn({ email: 'candidate@example.invalid', password: 'fixture' });
  const request = { endpoint: 'code-runs', owner: alice };
  await expect(api.request({ ...request, payload: { action: 'create' } })).rejects.toThrow(
    '37 seconds',
  );
  expect(await api.request({ ...request, payload: { action: 'read' } })).toEqual({
    status: 'finished',
  });
  expect(await api.request({ ...request, payload: { action: 'capabilities' } })).toEqual({ plan });
  expect(targets).toEqual([
    'https://workbench.example/api/code-runs',
    projects + '/functions/v1/code-runs',
    projects + '/functions/v1/code-runs',
  ]);
});
