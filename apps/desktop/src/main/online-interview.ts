import { AuthClient } from '@supabase/auth-js';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, rename, rm, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { validateConfig } from '../../../../site/src/config.js';

declare const __PACKAGED_INTERVIEW_ACCOUNT__: {
  project?: string;
  publicKey?: string;
  publicSignup?: boolean;
};
type Vault = { available(): boolean; encrypt(s: string): string; decrypt(s: string): string };
const credentials = z
  .object({ email: z.string().email().max(320), password: z.string().min(1).max(1024) })
  .strict();
const request = z
  .object({
    endpoint: z.enum(['interview-session', 'code-runs']),
    owner: z.string().uuid(),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();

export function createOnlineInterviews(
  root: string,
  vault: Vault,
  openBrowser: (url: string) => Promise<void>,
) {
  const packaged =
    typeof __PACKAGED_INTERVIEW_ACCOUNT__ === 'undefined' ? {} : __PACKAGED_INTERVIEW_ACCOUNT__;
  const override =
    process.env.INTERVIEW_SUPABASE_URL !== undefined ||
    process.env.INTERVIEW_SUPABASE_PUBLISHABLE_KEY !== undefined;
  const projectUrl = override ? process.env.INTERVIEW_SUPABASE_URL : packaged.project;
  const publicKey = override ? process.env.INTERVIEW_SUPABASE_PUBLISHABLE_KEY : packaged.publicKey;
  const oauthProvider = process.env.INTERVIEW_SUPABASE_OAUTH_PROVIDER;
  let auth: InstanceType<typeof AuthClient> | undefined;
  let origin = '';
  if (projectUrl && publicKey) {
    try {
      origin =
        validateConfig({
          paymentMode: 'sandbox',
          hostedInterview: 'enabled',
          supabaseUrl: projectUrl,
          publishableKey: publicKey,
        }).supabaseUrl || '';
    } catch {
      /* Invalid operator settings disable online interviews, including sign-in. */
    }
  }
  const configured = Boolean(origin);
  const publicSignup =
    configured &&
    (override
      ? process.env.INTERVIEW_SUPABASE_PUBLIC_SIGNUP === 'true'
      : packaged.publicSignup === true);
  const memory = new Map<string, string>();
  function client() {
    if (auth) return auth;
    if (!configured) throw new Error('Online interviews are not configured.');
    const key = 'iw-interview-' + createHash('sha256').update(origin).digest('hex').slice(0, 20);
    const dir = join(root, 'online-account');
    function file(k: string) {
      return join(dir, createHash('sha256').update(k).digest('hex'));
    }
    const storage = {
      async getItem(k: string) {
        if (!vault.available()) return memory.get(k) ?? null;
        try {
          return vault.decrypt(await readFile(file(k), 'utf8'));
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
          throw new Error('Could not unlock your saved interview account.');
        }
      },
      async setItem(k: string, v: string) {
        if (!vault.available()) {
          memory.set(k, v);
          return;
        }
        await mkdir(dir, { recursive: true, mode: 0o700 });
        const tmp = file(k) + '.' + randomUUID();
        await writeFile(tmp, vault.encrypt(v), { mode: 0o600 });
        await rename(tmp, file(k));
      },
      async removeItem(k: string) {
        memory.delete(k);
        await rm(file(k), { force: true });
      },
    };
    auth = new AuthClient({
      url: origin + '/auth/v1',
      storageKey: key,
      headers: { apikey: publicKey! },
      flowType: 'pkce',
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: true,
      storage,
      fetch: (url, init) =>
        fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(30000) }),
    });
    return auth;
  }
  async function browserSignIn() {
    if (oauthProvider !== 'github' && oauthProvider !== 'google')
      throw new Error('Browser sign-in is not configured.');
    const api = client(),
      nonce = randomUUID(),
      port = 45873;
    const callback = 'http://127.0.0.1:' + port + '/interview-auth';
    let resolveCode!: (v: string) => void, rejectCode!: (e: Error) => void;
    const code = new Promise<string>((resolve, reject) => {
      resolveCode = resolve;
      rejectCode = reject;
    });
    void code.catch(() => {});
    const server = createServer((req, res) => {
      const url = new URL(req.url || '/', callback);
      if (
        req.method !== 'GET' ||
        req.headers.host !== '127.0.0.1:' + port ||
        url.pathname !== '/interview-auth' ||
        url.searchParams.get('state') !== nonce
      ) {
        res.writeHead(404).end();
        return;
      }
      res
        .writeHead(200, {
          'Content-Type': 'text/plain',
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
        })
        .end('Return to Interview Workbench to continue.');
      const received = url.searchParams.get('code');
      if (received) resolveCode(received);
      else rejectCode(new Error('Browser sign-in was cancelled.'));
    });
    const timeout = setTimeout(
      () => rejectCode(new Error('Browser sign-in expired. Try again.')),
      120000,
    );
    try {
      await new Promise<void>((ok, fail) => {
        server.once('error', fail);
        server.listen(port, '127.0.0.1', ok);
      });
      const login = await api.signInWithOAuth({
        provider: oauthProvider,
        options: { redirectTo: callback + '?state=' + nonce, skipBrowserRedirect: true },
      });
      if (login.error || !login.data.url || new URL(login.data.url).origin !== origin)
        throw new Error('Browser sign-in could not start.');
      await openBrowser(login.data.url);
      if ((await api.exchangeCodeForSession(await code)).error)
        throw new Error('Browser sign-in was rejected.');
    } finally {
      clearTimeout(timeout);
      server.close();
    }
  }
  return {
    configuration() {
      return {
        enabled: configured,
        publicSignup,
        browserSignIn: oauthProvider === 'github' || oauthProvider === 'google',
      };
    },
    async identity() {
      const { data, error } = await client().getSession();
      if (error) throw new Error('Sign in again.');
      return data.session?.user.id ?? null;
    },
    async signUp(value: unknown) {
      if (!publicSignup) throw new Error('Account creation is closed.');
      const { error } = await client().signUp(credentials.parse(value));
      if (error?.code === 'email_address_not_authorized' || (error?.status ?? 0) >= 500) {
        throw new Error(
          'Email confirmation is unavailable for this address. You can sign in with an existing confirmed account.',
        );
      }
      if (error)
        throw new Error(
          error.status === 429
            ? 'Too many account requests. Try again later.'
            : 'Could not create the account. Check the email address and password, then try again.',
        );
    },
    async signIn(value: unknown) {
      const login = credentials.parse(value);
      if ((await client().signInWithPassword(login)).error)
        throw new Error('Sign-in failed. Check your email and password.');
    },
    async signOut() {
      if ((await client().signOut({ scope: 'local' })).error)
        throw new Error('Sign-out failed. Try again.');
    },
    browserSignIn,
    async request(value: unknown) {
      const { endpoint, owner, payload } = request.parse(value),
        body = JSON.stringify(payload);
      if (Buffer.byteLength(body) > 610000) throw new Error('This request is too large.');
      const { data, error } = await client().getSession();
      if (error || data.session?.user.id !== owner)
        throw new Error('Sign in again before sharing.');
      const result = await fetch(origin + '/functions/v1/' + endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(50000),
        headers: {
          'Content-Type': 'application/json',
          apikey: publicKey!,
          Authorization: 'Bearer ' + data.session.access_token,
        },
        body,
      });
      const answer = await result.json().catch(() => ({}));
      if (!result.ok)
        throw new Error(
          'Online service (' +
            result.status +
            '): ' +
            String(answer.error || 'Request failed.').slice(0, 180),
        );
      return answer;
    },
  };
}
