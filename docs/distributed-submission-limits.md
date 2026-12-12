# Sign-in and rate limits for hosted code

**Use Supabase Auth and one PostgreSQL primary for both clients.**
Require a confirmed account for every hosted run in all eight languages.
A start means the server accepted one request for execution. One request can contain several cases.
The new rule requires five seconds between any two starts for the same account, even across devices, routes or regions.
Local editing, saved drafts and offline desktop runs stay available without sign-in. They consume no hosted capacity.

## Implementation on the local branch

| Route | Who uses it | Server checks |
| --- | --- | --- |
| [Direct examples](../services/code_judge/examples.py) | Website examples and custom input on Free questions | [Verify the session](../services/code_judge/admission.py), then call `iwb_reserve_examples` before execution. |
| [Queued runs](../supabase/functions/code-runs/index.ts) | Website and desktop online examples, tests and submissions | [Verify the session](../supabase/functions/billing/store.ts), then call `iwb_code_run`. Check access, ownership and consent. |

Both paths use the account ID from [Supabase Auth](https://supabase.com/docs/reference/javascript/auth-getuser). Reject anonymous users and users without a confirmed email.
Keep server credentials out of both clients and execution guests.
The [database](../supabase/migrations/20261212140554_shared_compute_budget.sql) reserves capacity for both routes. The [client timer](../shared/online-interview/submission.mjs) reduces accidental clicks.

| Shared limit | Per account | All accounts |
| --- | ---: | ---: |
| Starts in the preceding 24 hours | 100 | 2,000 |
| Active requests, including queued work | 3 | 48 |

PostgreSQL enforces the five-second interval on both routes. Only queued requests have retry protection.
These are local code settings. They do not establish a live service or a spending limit.

## Required admission transaction

1. Verify the bearer token with Supabase. Ignore account IDs and plan claims from clients. Reject invalid requests before execution.
2. In one [Read Committed transaction](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-READ-COMMITTED), take [transaction lock](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS) `28101393`. Read counters after acquiring it. Keep network calls outside the lock.
3. Recover an existing queue request by owner and request ID before checking limits. Return the existing run for identical input. Return HTTP 409 for a changed payload.
4. Read [database time](https://www.postgresql.org/docs/current/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT) with `clock_timestamp()`. Reject a new start before the last start plus five seconds. At exactly five seconds, recheck all limits.
5. Count both routes together. Commit the start and reservation or queue entry atomically. Dispatch only after commit. Rollback consumes no capacity.
6. Release active capacity after completion. Direct reservations expire after 120 seconds. Cancellations, failures and interview deletion never refund starts. Reads and cancellations remain available during throttling.

For example, accept a browser custom input at 12:00:00. Reject a desktop submission at 12:00:04 for the same account.
At 12:00:05, accept it if capacity remains. An immediate retry with the same ID returns that run. Total starts remain two.

## Further controls before public launch

- Return HTTP 429 when a limit blocks a run. Both routes currently suggest a five-second recheck. Return a longer delay when the server knows that the quota will remain full. Keep the draft and require a deliberate retry.
- When identity verification or accounting fails, return HTTP 503 and start nothing. Never fall back to browser execution.
- Give direct requests an owner-scoped request ID and a digest covering question revision, language, source and exact input. Keep a retry record for 24 hours. If the result expired, require a new explicit run. Never replay execution automatically.
- Apply a separate network limit before expensive work. Try 60 requests per source IP address per rolling minute across both routes. Count rejected attempts too. Exclude status reads and cancellations. Use short-lived counters on the same primary.
- Discard client-supplied forwarding headers. Verify the ingress address source on both paths before enforcement. Monitor shared networks for false positives.
- Configure [signup protection](https://supabase.com/docs/guides/auth/auth-captcha) separately. [Supabase Auth limits](https://supabase.com/docs/guides/auth/rate-limits) cover account operations. Enforce the [stricter staging budgets](judge-cost-controls.md) for host hours and guest seconds before enabling compute.

## Rollout and evidence

Keep execution disabled during migration. Preserve existing starts, attempts and grades. Apply the rule on the primary before updating clients.
Run [database tests](../tests/test_billing_store.py) on independent connections. Race two submissions, two direct requests and one of each for one account. Expect one accepted start per race.
Race two accounts for the final global slot. Confirm that a server restart preserves usage and an outage creates no job.
Send 61 requests through two gateways from one test address. Verify network denial even when each request uses a different account.
Repeat with expired credentials, a changed retry payload, cancellation and a lost response. Verify [draft recovery](../site/test/authenticated-examples-browser.mjs) and desktop sign-in.
Track denials by route and reason. Exclude source, tokens and raw IP addresses from logs.
To stop new starts, set `iwb_private.compute_limits.global_starts` to zero. Stop workers separately to pause existing jobs.
