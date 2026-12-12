# Managed sign-in for Interview Workbench

**Keep Supabase Auth.** Enable Google and GitHub in staging first. Keep email sign-in for existing accounts.
This preserves the user ID that owns each interview, subscription, and execution allowance.
Require a confirmed account for hosted computation. Keep local browsing, editing, and saving available without sign-in.

## Compare costs and desktop support

Prices checked on 12 December 2026. Prices are in US dollars per month.
A monthly active user (MAU) is a distinct account active that month. Clerk counts returning users differently.
All four providers support Google and GitHub. Prices exclude code execution, model calls, and email delivery.

| Managed service | Free allowance | First paid option | Desktop sign-in and account links |
| --- | --- | --- | --- |
| [Supabase Auth](https://supabase.com/pricing) | 50,000 MAUs, including social login | Pro starts at $25. Includes 100,000 MAUs, then $0.00325 each. | Keep [Proof Key for Code Exchange (PKCE)](https://supabase.com/docs/guides/auth/sessions/pkce-flow) and the current loopback callback. [Link a different email](https://supabase.com/docs/guides/auth/auth-identity-linking) only from a signed-in session. |
| [Clerk](https://clerk.com/pricing) | 50,000 monthly retained users. [Retention](https://clerk.com/articles/clerk-pricing-explained) requires a return at least 24 hours after signup. | Pro costs $25 monthly or $20 monthly with annual billing. Includes 50,000 retained users, then $0.02 each. | [Electron support](https://clerk.com/docs/guides/configure/auth-strategies/oauth-deep-links) uses a custom URL scheme and is in beta. Verify [PKCE enforcement](https://clerk.com/docs/guides/configure/auth-strategies/oauth/overview) in packaged builds. Test [matching-email links](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/account-linking). |
| [Auth0](https://auth0.com/faq) | 25,000 MAUs | Consumer Essentials starts at $35 for 500 MAUs. Request a quote for the expected volume before upgrading. | Register a native client with [PKCE](https://auth0.com/docs/get-started/authentication-and-authorization-flow/authorization-code-flow-with-pkce). Test the loopback redirect. Identities stay separate by default. [Linking availability](https://auth0.com/docs/manage-users/user-accounts/user-account-linking) depends on the plan. |
| [WorkOS AuthKit](https://workos.com/authkit) | 1 million MAUs | $2,500 per additional million MAUs | Supports [loopback redirects and PKCE](https://workos.com/docs/reference/authkit/authentication/get-authorization-url). [Linking](https://workos.com/docs/authkit/identity-linking) relies on verified email. Confirm how different email addresses would work before migration. |

At 120,000 MAUs, Supabase Pro adds $65 in authentication overages to the $25 base price.
Using another provider with [Supabase third-party authentication](https://supabase.com/docs/guides/auth/third-party/overview) can still incur Supabase usage charges.
A switch also requires new client integrations, server token verification, and an ownership migration.
Map each verified issuer and subject to the existing owner ID. Never merge accounts by email alone.

## Release controls

1. Follow the [provider guide](provider-sign-in.md). Register the exact website and desktop callbacks. Keep provider secrets in Supabase.
2. For a private test, restrict new accounts in Supabase. A [before-user-created hook](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook) can block new social accounts while existing users sign in.
3. Configure [email delivery](https://supabase.com/docs/guides/auth/auth-smtp) before public email signup. The built-in sender serves project team addresses and allows [two emails per hour](https://supabase.com/docs/guides/auth/rate-limits) per project.
4. Integrate [Turnstile or hCaptcha](https://supabase.com/docs/guides/auth/auth-captcha) on supported sign-in and signup flows before enforcing challenges. Test both clients. Rate-limit account creation and recovery separately.
5. Verify sessions on the server. Reject expired credentials, anonymous accounts, and unconfirmed email addresses before reserving compute.
6. Apply [execution limits](piston-cloud-hosting.md) across examples and submissions. Limit bursts by network and account. A verified email cannot prevent one person creating multiple accounts.
7. Test Google, GitHub, and email on both clients. Confirm that linking preserves ownership and quota. Check cancellation, conflicts, and access from a second account.
