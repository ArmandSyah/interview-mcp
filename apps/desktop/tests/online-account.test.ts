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
