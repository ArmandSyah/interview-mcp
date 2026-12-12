# Sign-in and rate limits for hosted code

**Use Supabase Auth and one PostgreSQL primary for both clients.**
Require a confirmed account for every hosted run in all eight languages.
A start means the server accepted one request for execution. One request can contain several cases.
The new rule requires five seconds between any two starts for the same account, even across devices, routes or regions.
Local editing, saved drafts and offline desktop runs stay available without sign-in. They consume no hosted capacity.

## Implementation on the local branch

The [sign-in plan](supabase-submission-auth.md) covers social login, identity checks and public signup.
The [Pages middleware](../site/functions/api/_middleware.js) handles both start routes.
It rejects missing bearer tokens before it calls Supabase.
It uses the [Cloudflare source address](https://developers.cloudflare.com/fundamentals/reference/http-headers/) and ignores client forwarding headers.
It rejects requests from another Worker and sends a keyed hash to the [network check](../supabase/functions/code-runs/gateway.ts).
[PostgreSQL](../supabase/migrations/20261212141934_submission_network_limits.sql) allows 60 requests per address in a rolling minute.
The counter includes requests that later fail authentication or validation. Denials above 60 do not extend the wait.
Each call removes up to 32 expired records. Without traffic, stale hashes can remain until a later request.
HTTP 429 includes a delay in seconds. A failed check stops the request. Reads and cancellations skip this check.
The [staging instructions](../site/staging/README.md#connect-the-judge) describe both private credentials.

| Route | Who uses it | Server checks |
| --- | --- | --- |
| [Direct examples](../services/code_judge/examples.py) | Website examples and custom input on Free questions | [Verify the session](../services/code_judge/admission.py), then call `iwb_reserve_examples` before execution. |
| [Queued runs](../supabase/functions/code-runs/handler.ts) | Website and desktop online examples, tests and submissions | [Verify the session](../supabase/functions/billing/store.ts), then call `iwb_code_run`. Check access, ownership and consent. |

Both paths use the account ID from [Supabase Auth](https://supabase.com/docs/reference/javascript/auth-getuser). Reject anonymous users and users without a confirmed email.
Keep server credentials out of both clients and execution guests.
The [database](../supabase/migrations/20261212140554_shared_compute_budget.sql) reserves capacity for both routes. The [client timer](../shared/online-interview/submission.mjs) reduces accidental clicks.

| Shared limit | Per account | All accounts |
| --- | ---: | ---: |
| Starts in the preceding 24 hours | 100 | 2,000 |
| Active requests, including queued work | 3 | 48 |

PostgreSQL enforces the five-second interval on both routes. Queued requests and [direct examples](../services/code_judge/README.md) support retry IDs.
## Guest time

A guest is an isolated virtual machine that runs one case.
The [worker and example service](../services/code_judge/firecracker/README.md#budget-for-hosted-guests) reserve 24 seconds per case before the first launch.
The database limits reservations to 600 seconds per account and 3,600 seconds overall per UTC day.
The global budget includes startup checks. A replacement worker must reserve time again. A saved result needs no guest.
A direct request gets HTTP 429 if the budget is full. The queue marks a job unavailable if it cannot reserve time.
A failed reservation after admission still consumes the start. Earlier reservations remain charged if a case finishes early.
The limits apply to the local implementation. Hosted execution stays off. These limits do not cap cloud charges.

## Required admission transaction

1. Verify the bearer token with Supabase. Ignore account IDs and plan claims from clients. Reject invalid requests before execution.
2. In one [Read Committed transaction](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-READ-COMMITTED), take [transaction lock](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS) `28101393`. Read counters after acquiring it. Keep network calls outside the lock.
3. Recover an existing request by owner and request ID before checking limits. Return the existing run or example result for identical input. Return HTTP 409 for a changed payload.
4. Read [database time](https://www.postgresql.org/docs/current/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT) with `clock_timestamp()`. Reject a new start before the last start plus five seconds. At exactly five seconds, recheck all limits.
5. Count both routes together. Commit the start and reservation or queue entry atomically. Dispatch only after commit. Rollback consumes no capacity.
6. Release active capacity after completion. Direct reservations expire after 120 seconds. Cancellations, failures and interview deletion never refund starts. Reads and cancellations remain available during throttling.

For example, accept a browser custom input at 12:00:00. Reject a desktop submission at 12:00:04 for the same account.
At 12:00:05, accept it if capacity remains. An immediate retry with the same ID returns that run. Total starts remain two.

## Further controls before public launch

- Return HTTP 429 when a limit blocks a run. Account limits currently suggest a five-second recheck. The network check returns the remaining wait. Return a longer delay when the server knows that the quota will remain full. Keep the draft and require a deliberate retry.
- When identity verification or accounting fails, return HTTP 503 and start nothing. Never fall back to browser execution.
- Keep the example service private. Check the address source on the real gateway and monitor false positives on shared networks.
- Set a traffic rule before the gateway. The network counter cannot cap function invocations or the cost of rejected requests.
- Configure [signup protection](https://supabase.com/docs/guides/auth/auth-captcha) separately. [Supabase Auth limits](https://supabase.com/docs/guides/auth/rate-limits) cover account operations. Enforce the [proposed staging limits](judge-cost-controls.md) on starts, queue size and host hours before enabling compute.

## Rollout and evidence

Keep execution disabled during migration. Preserve existing starts, attempts and grades. Apply the rule on the primary before updating clients.
Run [database tests](../tests/test_billing_store.py) on independent connections. Race two submissions, two direct requests and one of each for one account. Expect one accepted start per race.
Race two accounts for the final global slot. Confirm that a server restart preserves usage and an outage creates no job.
Send 61 requests through two gateways from one test address. Verify network denial even when each request uses a different account.
Repeat with expired credentials, a changed retry payload, cancellation and a lost response. Verify [draft recovery](../site/test/authenticated-examples-browser.mjs) and desktop sign-in.
Track denials by route and reason. Exclude source, tokens and raw IP addresses from logs.
To stop new starts, set `iwb_private.compute_limits.global_starts` to zero. Stop workers separately to pause existing jobs.
