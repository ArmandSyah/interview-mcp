import { createHash } from 'node:crypto';
import { get } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { createOnlineInterviews } from '../src/main/online-interview';

const project = 'https://qa.supabase.co';
const alice = '77777777-7777-4777-8777-777777777777';
const bob = '88888888-8888-4888-8888-888888888888';
const vault = { available: () => false, encrypt: (s: string) => s, decrypt: (s: string) => s };

function callback(url: string) {
  return new Promise<number | undefined>((resolve, reject) => {
    get(url, { agent: false }, (response) => {
      response.resume();
      resolve(response.statusCode);
    }).on('error', reject);
  });
}

function setup(linkProvider = 'github') {
  const otherProvider = linkProvider === 'github' ? 'google' : 'github';
  const destination =
    linkProvider === 'github'
      ? 'https://github.com/login/oauth/authorize'
      : 'https://accounts.google.com/o/oauth2/v2/auth';
  vi.stubEnv('INTERVIEW_SUPABASE_URL', project);
  vi.stubEnv('INTERVIEW_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubEnv('INTERVIEW_SUPABASE_OAUTH_PROVIDERS', 'google,github');
  const state = {
    code: 'code=valid',
    badLink: false,
    owner: alice,
    linkedOwner: alice as string | null,
    linking: false,
    confirmationReads: 0,
    challenge: '',
    redirect: '',
    exchanges: 0,
    visits: 0,
    expire: () => {},
  };
  const user = {
    id: alice,
    email: 'alice@example.invalid',
    aud: 'authenticated',
    app_metadata: {},
    user_metadata: {},
  };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access = [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({ sub: alice, exp: Math.floor(Date.now() / 1000) + 3600 }),
    'ZmFrZQ',
  ].join('.');
  function authorize(url: URL) {
    expect(url.searchParams.get('code_challenge_method')).toBe('s256');
    state.challenge = url.searchParams.get('code_challenge')!;
    state.redirect = url.searchParams.get('redirect_to')!;
    expect(state.redirect).toMatch(
      /^http:\/\/127\.0\.0\.1:45873\/interview-auth\?state=[a-f\d-]{36}$/,
    );
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit) => {
      const url = new URL(String(input));
      expect(url.origin).toBe(project);
      expect(init.redirect).toBe('error');
      if (url.pathname === '/auth/v1/user') {
        if (state.linking) state.confirmationReads++;
        const identities = [
          { provider: otherProvider, user_id: alice, identity_data: { email: user.email } },
        ];
        if (state.linking && state.linkedOwner)
          identities.push({
            provider: linkProvider,
            user_id: state.linkedOwner,
            identity_data: { email: 'developer@example.invalid' },
          });
        return Response.json({ ...user, identities });
      }
      if (url.pathname === '/auth/v1/user/identities/authorize') {
        expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + access);
        expect(url.searchParams.get('provider')).toBe(linkProvider);
        state.linking = true;
        authorize(url);
        return Response.json({
          url: state.badLink
            ? 'https://github.com.attacker.invalid/login/oauth/authorize'
            : destination + '?redirect_uri=' + encodeURIComponent(project + '/auth/v1/callback'),
        });
      }
      if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
      expect(url.pathname).toBe('/auth/v1/token');
      const body = JSON.parse(String(init.body));
      if (url.searchParams.get('grant_type') === 'pkce') {
        state.exchanges++;
        expect(body.auth_code).toBe('valid');
        expect(createHash('sha256').update(body.code_verifier).digest('base64url')).toBe(
          state.challenge,
        );
      }
      return Response.json({
        access_token: access,
        refresh_token: 'test',
        expires_in: 3600,
        token_type: 'bearer',
        user: { ...user, id: state.owner },
      });
    }),
  );
  const api = createOnlineInterviews('.', vault, async (input) => {
    state.visits++;
    const url = new URL(input);
    if (url.origin === project) authorize(url);
    else expect(url.origin).toBe(new URL(destination).origin);
    if (state.code === 'cancel') return api.cancelBrowserSignIn();
    if (state.code === 'expire') return state.expire();
    const wrong = new URL(state.redirect);
    wrong.searchParams.set('state', 'invalid');
    expect(await callback(wrong.href + '&code=wrong')).toBe(404);
    expect(await callback(state.redirect + '&' + state.code)).toBe(200);
  });
  return { api, state };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each(['github', 'google'] as const)(
  'links %s with a different email and returns to the original account through PKCE',
  async (provider) => {
    const { api, state } = setup(provider);
    expect(api.configuration().providers).toEqual(['google', 'github']);
    await api.browserSignIn(provider === 'google' ? 'github' : 'google', null);
    expect(await api.identity()).toBe(alice);
    expect(state.linking).toBe(false);
    await api.browserSignIn(provider, alice);
    expect(state.confirmationReads).toBe(1);
    expect(await api.identity()).toBe(alice);
    await api.signOut();
    await api.browserSignIn(provider, null);
    expect(await api.identity()).toBe(alice);
    expect(state.exchanges).toBe(3);
    for (const action of ['list', 'revise']) {
      await expect(
        api.request({ endpoint: 'interview-session', owner: bob, payload: { action } }),
      ).rejects.toThrow('Sign in again');
    }
  },
);

it.each([null, bob])(
  'rejects a provider link when Supabase reports GitHub owner %s instead of the signed-in account',
  async (linkedOwner) => {
    const { api, state } = setup();
    await api.signIn({ email: 'alice@example.invalid', password: 'example' });
    state.linkedOwner = linkedOwner;
    await expect(api.browserSignIn('github', alice)).rejects.toThrow('Could not confirm');
    expect(state.exchanges).toBe(1);
    expect(await api.identity()).toBe(alice);
  },
);

it('preserves the account when linking fails or returns a different owner', async () => {
  const { api, state } = setup();
  await api.signIn({ email: 'alice@example.invalid', password: 'example' });
  await expect(api.browserSignIn('google', null)).rejects.toThrow('account changed');
  await expect(api.browserSignIn('github', bob)).rejects.toThrow('account changed');
  state.badLink = true;
  await expect(api.browserSignIn('github', alice)).rejects.toThrow('destination');
  expect(state.visits).toBe(0);
  state.badLink = false;
  state.owner = bob;
  await expect(api.browserSignIn('github', alice)).rejects.toThrow('account changed');
  state.code = 'error_code=identity_already_exists';
  await expect(api.browserSignIn('github', alice)).rejects.toThrow('another account');
  expect(await api.identity()).toBe(alice);
});

it('rejects cancelled and expired callbacks and releases the loopback port', async () => {
  const { api, state } = setup();
  const expiry = new AbortController();
  const timeout = AbortSignal.timeout;
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) =>
    ms === 120000 ? expiry.signal : timeout(ms),
  );
  state.expire = () => expiry.abort(new DOMException('Timeout', 'TimeoutError'));
  for (const code of ['cancel', 'error=access_denied', 'code=one&code=two', 'expire']) {
    state.code = code;
    await expect(api.browserSignIn('google', null)).rejects.toThrow(
      code === 'expire' ? 'expired' : 'cancelled',
    );
    expect(await api.identity()).toBeNull();
  }
  expect(state.exchanges).toBe(0);
  expect(state.visits).toBe(4);
});
