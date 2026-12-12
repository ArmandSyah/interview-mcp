import { runLimitMessage } from '../../../../shared/online-interview/submission.mjs';
import { AuthClient } from '@supabase/auth-js';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, rename, rm, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { callbackCode, createProviderSignIn } from '../../../../shared/online-interview/oauth.mjs';
import { validateConfig } from '../../../../site/src/config.js';

declare const __PACKAGED_INTERVIEW_ACCOUNT__: {
  project?: string;
  submissionOrigin?: string;
  publicKey?: string;
  publicSignup?: boolean;
  oauthProviders?: string;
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

const callback = 'http://127.0.0.1:45873/interview-auth';

function loopback(nonce: string, openBrowser: (url: string) => Promise<void>) {
  const expected = new URL(callback);
  const server = createServer();
  return {
    send(destination: string, signal: AbortSignal) {
      return new Promise<string>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        server.on('request', (req, res) => {
          const url = URL.parse(req.url || '/', callback);
          if (
            req.method !== 'GET' ||
            req.headers.host !== expected.host ||
            url?.origin !== expected.origin ||
            url.pathname !== expected.pathname ||
            url.searchParams.getAll('state').length !== 1 ||
            url.searchParams.get('state') !== nonce
          ) {
            res.writeHead(404).end();
            return;
          }
          res
            .writeHead(200, {
              'Content-Type': 'text/plain',
              'Cache-Control': 'no-store',
              Connection: 'close',
              'Referrer-Policy': 'no-referrer',
            })
            .end('Return to Interview Workbench to continue.');
          try {
            resolve(callbackCode(url.searchParams));
          } catch (error) {
            reject(error);
          }
        });
        server.once('error', () =>
          reject(
            new Error(
              'The sign-in port is unavailable. Close other Workbench sign-in windows and retry.',
            ),
          ),
        );
        server.listen({ port: Number(expected.port), host: expected.hostname, signal }, () => {
          if (!signal.aborted) void openBrowser(destination).catch(reject);
        });
      });
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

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
  // Bind a gateway to its account project. Ignore environment overrides on packaged accounts.
  const submissionOrigin = override
    ? process.env.INTERVIEW_SUBMISSION_ORIGIN
    : packaged.submissionOrigin;
  const providerConfig =
    process.env.INTERVIEW_SUPABASE_OAUTH_PROVIDERS ??
    process.env.INTERVIEW_SUPABASE_OAUTH_PROVIDER ??
    (override ? undefined : packaged.oauthProviders);
  const providers =
    z.array(z.enum(['google', 'github'])).safeParse(providerConfig?.split(',')).data ?? [];
  let auth: InstanceType<typeof AuthClient> | undefined;
  let origin = '';
  if (projectUrl && publicKey) {
    try {
      origin =
        validateConfig({
          paymentMode: 'sandbox',
          hostedInterview: 'enabled',
          supabaseUrl: projectUrl,
          ...(submissionOrigin !== undefined && { submissionOrigin }),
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
  let login: ReturnType<typeof createProviderSignIn> | undefined;
  async function browserSignIn(value: unknown, expectedOwner: unknown) {
    const provider = z.enum(['google', 'github']).parse(value);
    const owner = z.string().uuid().nullable().parse(expectedOwner);
    login ??= createProviderSignIn({
      AuthClient,
      api: client(),
      origin,
      publicKey: publicKey!,
      providers,
      callback,
      connect: (nonce) => loopback(nonce, openBrowser),
    });
    await login.start(provider, owner);
  }
  return {
    configuration() {
      return {
        enabled: configured,
        publicSignup,
        providers: configured ? providers : [],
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
      login?.cancel();
      if ((await client().signOut({ scope: 'local' })).error)
        throw new Error('Sign-out failed. Try again.');
    },
    browserSignIn,
    cancelBrowserSignIn() {
      login?.cancel();
    },
    async request(value: unknown) {
      const { endpoint, owner, payload } = request.parse(value),
        body = JSON.stringify(payload);
      if (Buffer.byteLength(body) > 610000) throw new Error('This request is too large.');
      const { data, error } = await client().getSession();
      if (error || data.session?.user.id !== owner)
        throw new Error('Sign in again before sharing.');
      const submit = endpoint === 'code-runs' && payload.action === 'create';
      if (submit && !submissionOrigin)
        throw new Error('Hosted runs are unavailable. Your draft is saved.');
      const url = submit
        ? submissionOrigin + '/api/code-runs'
        : origin + '/functions/v1/' + endpoint;
      const result = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(50000),
        headers: {
          'Content-Type': 'application/json',
          ...(!submit && { apikey: publicKey! }),
          Authorization: 'Bearer ' + data.session.access_token,
        },
        body,
      });
      const answer = await result.json().catch(() => ({}));
      const current = await client().getSession();
      if (current.error || current.data.session?.user.id !== owner)
        throw new Error('The account changed. Sign in again before you continue.');
      if (endpoint === 'code-runs') {
        if (result.status === 401) throw new Error('Sign in again to run code.');
        if (result.status === 403)
          throw new Error(
            answer.error === 'subscription_required'
              ? 'This question requires Pro.'
              : 'Use a confirmed account to run code.',
          );
        if (result.status === 429) throw new Error(runLimitMessage(result.headers));
      }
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
