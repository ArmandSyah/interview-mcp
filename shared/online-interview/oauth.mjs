const destinations = {
  google: [
    'https://accounts.google.com/o/oauth2/v2/auth',
    'https://accounts.google.com/o/oauth2/auth',
  ],
  github: ['https://github.com/login/oauth/authorize'],
};

function checkDestination(value, origin, provider, linking) {
  const url = new URL(value);
  const valid = linking
    ? destinations[provider].includes(url.origin + url.pathname) &&
      url.searchParams.get('redirect_uri') === origin + '/auth/v1/callback'
    : url.origin === origin &&
      url.pathname === '/auth/v1/authorize' &&
      url.searchParams.get('provider') === provider &&
      url.searchParams.get('code_challenge_method') === 's256';
  if (!valid || url.username || url.password || url.hash)
    throw new Error('Unexpected sign-in destination.');
  return url.href;
}

export function callbackCode(params) {
  const codes = params.getAll('code');
  if (params.get('error_code') === 'identity_already_exists')
    throw new Error('That identity belongs to another account. Sign in with its original account.');
  if (
    params.has('error') ||
    params.has('error_code') ||
    codes.length !== 1 ||
    !codes[0] ||
    codes[0].length > 2048
  )
    throw new Error('Browser sign-in was cancelled.');
  return codes[0];
}

const changed = 'The account changed. Sign in again before you continue.';

export function createProviderSignIn({
  AuthClient,
  api,
  origin,
  publicKey,
  providers,
  callback,
  connect,
}) {
  let active;
  async function start(provider, owner, signal) {
    if (!Object.hasOwn(destinations, provider) || !providers.includes(provider))
      throw new Error('This sign-in provider is not configured.');
    if (active) throw new Error('Finish the current sign-in first.');
    const controller = new AbortController();
    const stop = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(120000),
      ...(signal ? [signal] : []),
    ]);
    stop.throwIfAborted();
    const nonce = crypto.randomUUID();
    // Open the window during the click. Only the initiating client holds the PKCE verifier.
    const transport = connect(nonce);
    active = controller;
    let isolated;
    async function currentSession() {
      const { data, error } = await api.getSession();
      stop.throwIfAborted();
      if (error || (data.session?.user.id ?? null) !== owner) throw new Error(changed);
      return data.session;
    }
    try {
      const session = await currentSession();
      // Supabase stores a new session during exchange. Check its owner before saving it.
      isolated = new AuthClient({
        url: origin + '/auth/v1',
        headers: { apikey: publicKey },
        storageKey: 'iw-login-' + nonce,
        flowType: 'pkce',
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
        fetch: (url, init) =>
          fetch(url, {
            ...init,
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            signal: AbortSignal.any([stop, AbortSignal.timeout(30000)]),
          }),
      });
      if (session) {
        const signedIn = await isolated.setSession(session);
        if (signedIn.error || signedIn.data.user?.id !== owner) throw new Error(changed);
      }
      const request = {
        provider,
        options: { redirectTo: callback + '?state=' + nonce, skipBrowserRedirect: true },
      };
      const login = session
        ? await isolated.linkIdentity(request)
        : await isolated.signInWithOAuth(request);
      if (login.error || !login.data.url) throw new Error('Browser sign-in could not start.');
      stop.throwIfAborted();
      const url = checkDestination(login.data.url, origin, provider, Boolean(session));
      const code = await transport.send(url, stop);
      await currentSession();
      const result = await isolated.exchangeCodeForSession(code);
      if (result.error || !result.data.session)
        throw new Error('Sign-in failed or the code expired. Try again.');
      const { access_token, refresh_token, user } = result.data.session;
      if (!user?.id || (owner && owner !== user.id)) throw new Error(changed);
      if (owner) {
        const { data, error } = await isolated.getUserIdentities();
        if (
          error ||
          !data.identities.some(
            (identity) => identity.provider === provider && identity.user_id === owner,
          )
        )
          throw new Error('Could not confirm the link to this account. Try again.');
      }
      await currentSession();
      // Only a new sign-in replaces the session. Never persist provider tokens.
      if (!owner) {
        const saved = await api.setSession({ access_token, refresh_token });
        if (saved.error || saved.data.user?.id !== user.id)
          throw new Error('Could not save your sign-in.');
      }
    } catch (error) {
      if (stop.aborted)
        throw new Error(
          stop.reason?.name === 'TimeoutError'
            ? 'Browser sign-in expired. Try again.'
            : 'Browser sign-in was cancelled.',
        );
      throw error;
    } finally {
      active = undefined;
      transport.close();
      await isolated?.dispose();
    }
  }
  return { start, cancel: () => active?.abort() };
}
