# Supabase sign-in for hosted code

Use the same Supabase Auth project for web and desktop in each environment.
Require a confirmed account for hosted examples, custom input, tests, and submissions in all eight languages.
Keep browsing, drafts, and offline desktop runs available without sign-in. Preserve existing account IDs, attempts, and results.

[Supabase Free](https://supabase.com/pricing) includes social login and 50,000 monthly active users.
The [monthly allowance](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations) includes 500,000 Edge Function invocations.
These allowances exclude a machine that runs candidate code.

## How the server decides

1. Route new requests through [Cloudflare Pages](../site/functions/api/_middleware.js). Reject missing bearer tokens before contacting Supabase.
2. Limit both routes together to 60 requests per address in a rolling minute. PostgreSQL stores a keyed address hash.
3. For web examples, send the token through a private service binding. The [example service](../services/code_judge/admission.py) checks it with Supabase Auth.
4. For queued runs, require the gateway credential and the user token. The [function](../supabase/functions/code-runs/handler.ts) verifies the user with [getUser](https://supabase.com/docs/reference/javascript/auth-getuser).
5. Derive the owner from Auth. Reject anonymous users and accounts without a confirmed email. Ignore client plan claims and owner IDs.
6. [Reserve capacity in PostgreSQL](../supabase/migrations/20261212140554_shared_compute_budget.sql) before dispatch. Check the user record again under the shared lock.

The [shared limits](distributed-submission-limits.md) allow one start every five seconds per account across both routes.
Current ceilings are 100 starts per account and 2,000 overall per rolling day. Active limits are three per account and 48 overall.
One start can run multiple cases. Reads and cancellations require authentication and consume no starts.

## Before a private trial

1. Disable anonymous access and new signups in [Supabase Auth](https://supabase.com/docs/guides/auth/general-configuration). Keep **Confirm Email** on.
   The website setting `signupMode` only hides the form. Supabase can mark addresses confirmed without verification when **Confirm Email** is off.
   Check the project history before admitting older accounts. Require fresh verification for accounts that received automatic confirmation.
2. Configure [Google and GitHub](provider-sign-in.md) for existing test users. Keep callback hosts and paths fixed.
   Test both redirects with the generated state and authorization code. Check the [redirect allowlist](https://supabase.com/docs/guides/auth/redirect-urls).
   Let [Supabase link identities](https://supabase.com/docs/guides/auth/auth-identity-linking). Never merge saved work by email in the app.
3. Restrict the example service to the private gateway. Require its separate gateway credential and the user token.
   Keep server credentials out of clients, execution guests, and logs.
4. Verify the [guest budget](distributed-submission-limits.md#guest-time) with failed runs and startup checks.
   Schedule an independent [host shutdown](judge-cost-controls.md) before enabling execution.
   Keep a separate stop control for workers. A start limit alone cannot stop an idle machine.

## Before public signup

- Connect [Turnstile or hCaptcha](https://supabase.com/docs/guides/auth/auth-captcha) to each supported password flow on both clients. Test before enforcing challenges.
  The current clients do not send challenge tokens. Check the account page, practice dialog, and desktop sign-in.
- Configure [email delivery](https://supabase.com/docs/guides/auth/auth-smtp) before public email signup or recovery.
  The default sender restricts recipients to project team members and allows [two messages per hour](https://supabase.com/docs/guides/auth/rate-limits).
- Limit traffic before Cloudflare calls Supabase. Monitor direct Supabase traffic separately.
  Each network denial consumes one invocation.
  [Supabase counts failed invocations](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations). A full network counter still incurs work.
- Test [status polling](../shared/online-interview/panel.mjs) on both clients. Limit each automatic cycle to six reads with increasing delays.
  Pause hidden clients. Permit one read per manual refresh.
  Each queued start calls the network and submission functions. The client also refreshes the allowance.
  For a workload estimate, assume 2,000 queued starts daily for 30 days and six status reads per start.
  The three initial calls and six reads total 540,000 invocations. This exceeds the free allowance.
  This estimate ignores earlier stops when runs finish or the guest budget runs out.
  This assumes one full cycle per job. Allow for manual reads, reopened jobs, denials, coaching, and other functions before setting the daily ceiling.
- Race [network cleanup](../supabase/migrations/20261212141934_submission_network_limits.sql) with a new request after 33 or more addresses expire.
  The database locks or creates the row in one statement. Verify that all eight concurrent requests receive permits.
- Test reuse of an old token after sign-out. For immediate revocation, verify the [session identifier](https://supabase.com/docs/guides/auth/sessions) and its owner before admission.

## Acceptance checks

| Test | Expected result |
| --- | --- |
| Sign in on web and desktop with the same account. Link a second provider. | One owner, one allowance, unchanged history. A conflicting link preserves both accounts. |
| Try expired, anonymous, and unconfirmed accounts on both routes. | No start, job, or guest. Each client retains the draft. |
| Submit directly to Supabase without the gateway credential. | HTTP 403. A gateway credential alone cannot start a job. |
| Race a web example against a desktop submission for one account. | One start. The other request gets HTTP 429 and a retry delay. |
| Exhaust the network limit across two gateways. | Request 61 receives HTTP 429. The owner can still read results and cancel work. |
| Disconnect the accounting database. | HTTP 503. No fallback execution. |

Local tests used simulated Auth and gateway responses. The live provider settings, email delivery, network ingress, and running costs require separate verification.
