// Test the built website with real pop-ups. Never contact Supabase or an identity provider.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';

const base = new URL((process.env.SITE_QA_URL || 'http://127.0.0.1:4173').replace(/\/?$/, '/'));
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname));
const project = 'https://qa.supabase.co';
const callback = new URL('auth-callback.html', base).href;
const options = { oauthProviders: 'google,github', oauthCallbackUrl: callback };
const key = 'sb_publishable_test';
const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'alice@example.invalid',
  role: 'authenticated',
  app_metadata: {},
  user_metadata: {},
};
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = [
  encode({ alg: 'HS256', typ: 'JWT' }),
  encode({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }),
  'ZmFrZQ',
].join('.');
const session = {
  user,
  access_token: jwt,
  refresh_token: 'test',
  expires_in: 3600,
  token_type: 'bearer',
  provider_token: 'private-token',
};
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const timeout = AbortSignal.timeout;
    AbortSignal.timeout = (ms) => {
      if (ms !== 120000) return timeout(ms);
      const controller = new AbortController();
      window.expireLogin = () => controller.abort(new DOMException('Timeout', 'TimeoutError'));
      return controller.signal;
    };
  });
  let redirect,
    challenge,
    mode = 'allow',
    exchanges = 0,
    githubLinked = false;
  const authorize = (url) => {
    assert.equal(url.searchParams.get('code_challenge_method'), 's256');
    challenge = url.searchParams.get('code_challenge');
    redirect = new URL(url.searchParams.get('redirect_to'));
    assert.equal(redirect.origin + redirect.pathname, callback);
    assert.match(redirect.searchParams.get('state'), /^[a-f0-9-]{36}$/);
  };
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const json = (data) =>
      route.fulfill({ json: data, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (url.origin === base.origin) {
      if (url.pathname.endsWith('/config.json'))
        return json({
          ...options,
          paymentMode: 'sandbox',
          supabaseUrl: project,
          publishableKey: key,
        });
      if (url.pathname.endsWith('/coach-config.json'))
        return json({ ...options, project, publicKey: key, interviewEnabled: true });
      return route.continue();
    }
    if (url.origin === project && url.pathname === '/auth/v1/user') {
      const identities = [
        { provider: 'google', user_id: user.id, identity_data: { email: user.email } },
      ];
      if (githubLinked)
        identities.push({
          provider: 'github',
          user_id: user.id,
          identity_data: { email: 'developer@example.invalid' },
        });
      return json({ ...user, identities });
    }
    if (url.origin === project && url.pathname === '/auth/v1/logout')
      return route.fulfill({ status: 204 });
    if (url.origin === project && url.pathname === '/functions/v1/code-runs') {
      assert(['latest', 'capabilities'].includes(request.postDataJSON().action));
      return json({ run: null });
    }
    if (url.origin === project && url.pathname === '/functions/v1/interview-session') {
      assert(
        request.postDataJSON().action === 'list',
        'Sign-in shared local work.',
      );
      return json({ sessions: [] });
    }
    if (url.origin === project && url.pathname === '/auth/v1/user/identities/authorize') {
      assert.equal(url.searchParams.get('provider'), 'github');
      authorize(url);
      assert.equal(request.headers().authorization, 'Bearer ' + jwt);
      return json({
        url:
          'https://github.com/login/oauth/authorize?redirect_uri=' +
          encodeURIComponent(project + '/auth/v1/callback'),
      });
    }
    if (url.origin === project && url.pathname === '/auth/v1/token') {
      exchanges++;
      assert.equal(url.searchParams.get('grant_type'), 'pkce');
      const { auth_code, code_verifier } = request.postDataJSON();
      assert.equal(auth_code, 'verified');
      assert.equal(createHash('sha256').update(code_verifier).digest('base64url'), challenge);
      if (mode === 'link') githubLinked = true;
      return json(mode === 'wrong' ? { ...session, user: { ...user, id: 'other-user' } } : session);
    }
    if (url.origin === project && url.pathname === '/auth/v1/authorize') authorize(url);
    else if (url.origin !== 'https://github.com') return route.abort();
    if (mode === 'wait') return route.fulfill({ contentType: 'text/html', body: 'Waiting' });
    if (mode === 'conflict') redirect.hash = 'error_code=identity_already_exists';
    else
      redirect.searchParams.set(
        mode === 'deny' ? 'error' : 'code',
        mode === 'deny' ? 'access_denied' : 'verified',
      );
    return route.fulfill({
      contentType: 'text/html',
      body: '<script>location.replace(' + JSON.stringify(redirect.href) + ')</script>',
    });
  });
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  await page.goto(base.href);
  await page.locator('#account-open').click();
  mode = 'deny';
  await click('Continue with Google');
  await page.locator('#auth-message').filter({ hasText: 'cancelled' }).waitFor();
  mode = 'wait';
  await click('Continue with Google');
  await click('Cancel sign-in');
  await page.locator('#auth-message').filter({ hasText: 'cancelled' }).waitFor();
  await click('Continue with GitHub');
  await page.evaluate(() => window.expireLogin());
  await page.locator('#auth-message').filter({ hasText: 'expired' }).waitFor();
  assert.equal(exchanges, 0);
  mode = 'allow';
  await click('Continue with Google');
  await page.locator('#account-email').filter({ hasText: user.email }).waitFor();
  mode = 'conflict';
  await click('Link GitHub');
  await page.locator('#subscription-status').filter({ hasText: 'another account' }).waitFor();
  assert.equal(exchanges, 1);
  mode = 'wrong';
  await click('Link GitHub');
  await page.locator('#subscription-status').filter({ hasText: 'account changed' }).waitFor();
  assert.equal(await page.locator('#account-email').textContent(), user.email);
  mode = 'missing';
  await click('Link GitHub');
  await page.locator('#subscription-status').filter({ hasText: 'Could not confirm' }).waitFor();
  assert.equal(await page.locator('#account-email').textContent(), user.email);
  mode = 'link';
  await click('Link GitHub');
  await page.locator('#subscription-status').filter({ hasText: 'linked' }).waitFor();
  assert.equal(await page.locator('#account-email').textContent(), user.email);
  mode = 'allow';
  assert(!(await page.evaluate(() => JSON.stringify(localStorage))).includes('private-token'));
  await click('Sign out');
  await page.locator('#account-panel').waitFor({ state: 'hidden' });
  for (const path of ['practice/', 'practice/design/']) {
    await page.goto(new URL(path, base).href);
    await page.locator('#online-interview').click();
    const panel = page.locator('dialog.online-interview');
    await panel.getByText('Continue with GitHub').click();
    await panel.getByText('Sign out', { exact: true }).waitFor();
    const results = await page.evaluate(async (url) => {
      const account = await (await import(url)).hostedAccount('interviewEnabled');
      return await Promise.all(
        ['list', 'revise'].map(async (action) => {
          try {
            await account.request(
              'interview-session',
              'second-account',
              { action },
              new AbortController().signal,
            );
            return false;
          } catch (error) {
            return error.message.includes('Sign in again');
          }
        }),
      );
    }, new URL('practice/hosted-coach.js', base).href);
    assert.deepEqual(results, [true, true]);
    await panel.getByText('Sign out', { exact: true }).click();
    await panel.getByText('Continue with Google').waitFor();
  }
  assert.equal(exchanges, 6);
  assert.deepEqual(errors, []);
  console.log(
    'PASS Google and GitHub PKCE on home, coding and design. Checked cancellation, expiry, identity conflicts, account linking and sign-out.',
  );
} finally {
  await browser.close();
}
