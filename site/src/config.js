export function validateConfig(input) {
  const fields = ['supabaseUrl', 'publishableKey', 'billingUrl', 'paddleClientToken', 'paymentMode', 'signupMode', 'oauthProviders', 'oauthCallbackUrl', 'hostedCoach', 'hostedExample', 'hostedInterview', 'submissionOrigin'];
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((key) => !fields.includes(key)) || Object.values(input).some((value) => typeof value !== 'string')) throw new Error('Only public website settings are permitted.');
  if (input.hostedCoach !== undefined && !['enabled', 'disabled'].includes(input.hostedCoach)) throw new Error('Invalid hosted coach setting.');
  if (input.hostedExample !== undefined && !['enabled', 'disabled'].includes(input.hostedExample)) throw new Error('Invalid hosted example setting.');
  if (input.hostedInterview !== undefined && !['enabled','disabled'].includes(input.hostedInterview)) throw new Error('Invalid online interview setting.');
  if ((input.hostedInterview === 'enabled' || input.hostedCoach === 'enabled' || input.hostedExample === 'enabled') && (!input.supabaseUrl || !input.publishableKey)) throw new Error('Hosted coaching requires a configured account service.');
  if (input.submissionOrigin !== undefined) {
    const origin = new URL(input.submissionOrigin);
    if (input.hostedInterview !== 'enabled' || origin.protocol !== 'https:' || origin.port ||
        origin.origin !== input.submissionOrigin)
      throw new Error('Set the HTTPS origin of the trusted submission gateway.');
  }
  if (input.oauthProviders !== undefined || input.oauthCallbackUrl !== undefined) {
    if (!input.supabaseUrl || !input.publishableKey || !['google', 'github', 'google,github', 'github,google'].includes(input.oauthProviders))
      throw new Error('Select Google, GitHub, or both for a configured project.');
    if (input.oauthCallbackUrl !== undefined) {
      const url = new URL(input.oauthCallbackUrl);
      const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
      if ((!local && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash || !url.pathname.endsWith('/auth-callback.html'))
        throw new Error('Use the deployed auth-callback.html URL.');
    }
  }
  const signupMode = input.signupMode ?? 'private';
  if (!['private', 'public'].includes(signupMode)) throw new Error('Signup mode must be private or public.');
  if (input.paymentMode !== 'sandbox') throw new Error('Only sandbox payments are enabled in this preview.');
  if (input.paddleClientToken && !input.paddleClientToken.startsWith('test_')) throw new Error('Use a Paddle sandbox client token.');
  if (!input.supabaseUrl && !input.publishableKey) {
    if (input.billingUrl) throw new Error('Billing must use this Supabase project.');
    return { ...input, signupMode, accountsReady: false, billingReady: false };
  }
  const project = new URL(input.supabaseUrl);
  const loopback = input.hostedInterview === 'enabled' && project.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(project.hostname);
  if (loopback && typeof location !== 'undefined' && !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) throw new Error('Local interviews require a local website.');
  if ((!loopback && (project.protocol !== 'https:' || project.port || !project.hostname.endsWith('.supabase.co'))) || project.pathname !== '/' || project.username || project.password || project.search || project.hash) throw new Error('Use the Supabase project HTTPS origin.');
  if (!input.publishableKey || /^(sb_secret_|service_role)/.test(input.publishableKey)) throw new Error('Use a public Supabase key.');
  if (input.publishableKey.startsWith('eyJ')) {
    let payload;
    try { payload = JSON.parse(atob(input.publishableKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { throw new Error('Invalid public Supabase key.'); }
    if (payload.role !== 'anon') throw new Error('Only the anon project key is permitted.');
  } else if (!input.publishableKey.startsWith('sb_publishable_')) throw new Error('Use a public Supabase key.');
  if (input.billingUrl) {
    const billing = new URL(input.billingUrl);
    if (billing.origin !== project.origin || billing.pathname !== '/functions/v1/billing' || billing.search || billing.hash || billing.username || billing.password) throw new Error('Billing must use this Supabase project.');
  }
  return { ...input, signupMode, supabaseUrl: project.origin, accountsReady: true, billingReady: !!input.billingUrl && !!input.paddleClientToken };
}

export function portalURL(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.port || url.hostname !== 'sandbox-customer-portal.paddle.com' || url.username || url.password) throw new Error('Unexpected sandbox billing destination.');
  return url.href;
}
