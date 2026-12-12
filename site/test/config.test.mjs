import test from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig, portalURL } from '../src/config.js';
const config = { paymentMode: 'sandbox', supabaseUrl: 'https://example.supabase.co', publishableKey: 'sb_publishable_test', billingUrl: 'https://example.supabase.co/functions/v1/billing', paddleClientToken: 'test_example' };
test('missing account configuration never enables signup or checkout', () => {
  const value = validateConfig({ paymentMode: 'sandbox' });
  assert.equal(value.accountsReady, false);
  assert.equal(value.billingReady, false);
});
test('billing cannot receive a user token on another host or route', () => {
  for (const billingUrl of ['https://attacker.invalid/functions/v1/billing', 'https://example.supabase.co/functions/v1/other', 'https://example.supabase.co/functions/v1/billing?destination=other']) assert.throws(() => validateConfig({ ...config, billingUrl }), /Billing must use/);
});
test('production and secret credentials cannot enter the sandbox site', () => {
  assert.throws(() => validateConfig({ ...config, paymentMode: 'live' }), /sandbox/);
  assert.throws(() => validateConfig({ ...config, publishableKey: 'sb_secret_example' }), /public/);
  assert.throws(() => validateConfig({ ...config, paddleClientToken: 'live_example' }), /sandbox/);
  const payload = Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url');
  assert.throws(() => validateConfig({ ...config, publishableKey: `eyJ.${payload}.signature` }), /anon/);
});
test('a complete sandbox config enables the integration', () => {
  assert.equal(validateConfig(config).billingReady, true);
});
test('signup defaults to private without disabling existing accounts or billing', () => {
  const value = validateConfig(config);
  assert.equal(value.signupMode, 'private');
  assert.equal(value.accountsReady, true);
  assert.equal(value.billingReady, true);
  assert.equal(validateConfig({ paymentMode: 'sandbox' }).signupMode, 'private');
});
test('signup accepts only explicit private or public string values', () => {
  for (const signupMode of ['private', 'public']) assert.equal(validateConfig({ ...config, signupMode }).signupMode, signupMode);
  for (const signupMode of ['', 'PUBLIC', 'enabled', true, null]) assert.throws(() => validateConfig({ ...config, signupMode }));
});
test('portal redirects stay on Paddle sandbox', () => {
  assert.equal(portalURL('https://sandbox-customer-portal.paddle.com/session/example'), 'https://sandbox-customer-portal.paddle.com/session/example');
  for (const value of ['javascript:alert(1)', 'https://sandbox-customer-portal.paddle.com.attacker.invalid/', 'https://user:secret@sandbox-customer-portal.paddle.com/', 'https://sandbox-customer-portal.paddle.com:8443/']) assert.throws(() => portalURL(value));
});

test('disabled accounts still reject nonpublic Paddle values and unbound billing URLs', () => {
  for (const paddleClientToken of ['pdl_sdbx_apikey_example', 'live_example']) {
    assert.throws(() => validateConfig({ paymentMode: 'sandbox', paddleClientToken }), /sandbox/);
  }
  assert.throws(() => validateConfig({ paymentMode: 'sandbox', billingUrl: 'https://attacker.invalid' }), /Billing must use/);
});
test('Supabase projects cannot use alternate ports', () => {
  assert.throws(() => validateConfig({ ...config, supabaseUrl: 'https://example.supabase.co:8443' }), /HTTPS origin/);
});

test('hosted coaching requires explicit enablement and a public project configuration', () => {
  assert.equal(validateConfig({ ...config, hostedCoach: 'enabled' }).hostedCoach, 'enabled');
  assert.equal(validateConfig({ paymentMode: 'sandbox', hostedCoach: 'disabled' }).accountsReady, false);
  assert.throws(() => validateConfig({ ...config, hostedCoach: 'ready' }), /Invalid hosted coach setting/);
  assert.throws(() => validateConfig({ paymentMode: 'sandbox', hostedCoach: 'enabled' }), /configured account service/);
  assert.throws(() => validateConfig({ ...config, hostedCoach: 'enabled', publishableKey: 'sb_secret_test' }), /public Supabase key/);
});

test('online interviews permit a local development project and reject an HTTP network host', () => {
  const local = {paymentMode:'sandbox',hostedInterview:'enabled',supabaseUrl:'http://127.0.0.1:54321',publishableKey:'sb_publishable_local'};
  assert.equal(validateConfig(local).supabaseUrl, local.supabaseUrl);
  for (const supabaseUrl of ['http://example.supabase.co', 'http://127.0.0.1.example.com', 'http://127.0.0.1:54321/auth']) {
    assert.throws(() => validateConfig({...local,supabaseUrl}), /HTTPS origin/);
  }
  assert.throws(() => validateConfig({...local,hostedInterview:'disabled'}), /HTTPS origin/);
  assert.throws(() => validateConfig({...local,publishableKey:'sb_secret_local'}), /public Supabase key/);
});

test('only select known providers and an explicit callback page', () => {
  const valid = { ...config, oauthProviders: 'google,github', oauthCallbackUrl: 'https://workbench.example/path/auth-callback.html' };
  assert.equal(validateConfig(valid).oauthProviders, 'google,github');
  for (const oauthProviders of ['github,github', 'discord', 'google,', '']) {
    assert.throws(() => validateConfig({ ...valid, oauthProviders }));
  }
  for (const oauthCallbackUrl of ['http://example.com/auth-callback.html', 'https://example.com/foo', 'https://a@b.com/auth-callback.html', 'https://example.com/auth-callback.html?to=evil']) {
    assert.throws(() => validateConfig({ ...valid, oauthCallbackUrl }));
  }
});

test('a packaged judge accepts only an explicit HTTPS gateway origin', () => {
  const base = {...config, hostedInterview:'enabled'};
  const submissionOrigin = 'https://workbench.example';
  assert.equal(validateConfig({...base,submissionOrigin}).submissionOrigin,submissionOrigin);
  for (const invalid of ['http://localhost', 'https://user@workbench.example', submissionOrigin+'/x',
    submissionOrigin+':8080', submissionOrigin+'?url=test'])
    assert.throws(() => validateConfig({...base,submissionOrigin:invalid}));
});
