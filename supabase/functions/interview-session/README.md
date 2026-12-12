# Hosted interview configuration

Deploy the migration and the `interview-session` Edge Function with the same revision. Both clients
sign in through Supabase Auth. Set `COACH_ALLOWED_ORIGINS` to the exact website origins. Desktop can
send a request without an Origin header. Both clients must send a valid user access token.

A session pins its question, graph, and rubric. The server saves candidate-approved answers and an
ordered transcript in private Postgres tables. Read an interview with
`{"action":"read","sessionId":"…"}`. To download its entire shared transcript use
`{"action":"export","sessionId":"…"}`. The server returns an interview and its export format
version. A different owner receives 404. Deletion removes the interview and its events. A
short-lived receipt prevents a delayed request from recreating deleted work.

The design coach compares each new answer with the requirements in that session's question revision.
When comparable values differ, it shows the requirement and asks about the proposed value. It also
asks about features the candidate explicitly adds or leaves out of scope. Other answers receive the
usual stage follow-up. Guided interviews show feedback immediately. Mock interviews show it in the
finish summary. Earlier answers and feedback keep their original text.

## Finished interview debriefs

A finished interview can have one debrief. In the web or desktop panel, select one to six shared
turns. The service saves the selection, its evidence, and the bank revision. Creating the debrief
consumes one coach request. Reopening it uses zero requests. Retrying the same selection returns the
saved document. A former subscriber can still export it while the interview exists. Deleting the
interview or account deletes its debrief. The ordinary 30-day interview retention period applies. An
exported JSON file stays on the candidate’s device.

For the browser-to-desktop test, set `IWB_E2E_DEBRIEF=1` with a disposable, entitled account. The
test selects two design answers, checks their exported values, and opens the related bank question.

For design, an earned debrief can include a model comparison. The candidate enables model sharing
and selects the comparison button. The service sends the first and last selected answers and the
same bank scenario to the configured coach. Each observation quotes its own answer. Reopening the
comparison or exporting it uses zero additional review units. The service permits up to three
processing attempts. If the provider is unavailable, the original debrief remains available.

Set `IWB_E2E_COMPARISON=1` together with `IWB_E2E_DEBRIEF=1` to test the complete comparison with an
entitled test account and a configured model.

## Model reviews

Before you enable a model, set `LANGSMITH_CONFIG_FILE=/dev/null` in the function environment.
Disable LangChain and LangSmith tracing. The hosted worker cannot change its environment at startup.
If the privacy check fails, the worker skips the model and uses the written follow-up. Interviews
without a model need no tracing configuration.

Set `OPENAI_API_KEY` and `COACH_MODEL` for the existing Responses integration. To select a private
Ollama service instead, configure `INTERVIEW_OLLAMA_ORIGIN` and `INTERVIEW_OLLAMA_MODEL`. Use HTTPS,
or a loopback HTTP address for a local installation. These are private operator settings. A
candidate must enable sharing with the model and explicitly request a review. Active coaching
entitlement and daily quota apply to the request. Set `COACH_DAILY_USER_CAP` and
`COACH_DAILY_GLOBAL_CAP` to control the allowance. The provider receives the submitted answer,
selected diagram labels, the stage criterion, and a previous shared decision. For system design, it
also receives the pinned question, requirements, and constraints. Source code and unrelated
interview events stay outside the request.

The worker returns one observation and one question. The service checks its quotation against the
submitted answer. If the provider fails, times out, or supplies unsupported evidence, the worker
saves an authored follow-up.

## Scheduled recovery and retention

The retention migration schedules daily cleanup at 04:17 UTC on Supabase. Verify that
`iwb-expire-online-interviews` is active in `cron.job`. Only model reviews need the additional
worker setup below.

Enable Supabase Cron, pg_net and Vault for scheduled Edge calls. Create a cryptographically random
worker secret. Set `INTERVIEW_REVIEW_WORKER_SECRET` in the function secret store. Store that same
value in Vault as `iwb_interview_worker_secret`. Store the full trusted HTTPS URL of
`/functions/v1/interview-session/drain` in Vault as `iwb_interview_drain_url`. Never put either
credential in the app or in scheduler logs.

The migration installs two named schedules if the extensions are already enabled. After enabling
them later, run `select iwb_private.schedule_interview_maintenance();` with the migration
administrator. Verify the names `iwb-drain-interview-reviews` and `iwb-expire-online-interviews` in
`cron.job`. A queued review starts immediately on request. The minute schedule recovers a lost
wake-up or expired 60-second lease. A lease token and answer sequence bind every published
observation. Daily maintenance deletes interviews inactive for 30 days. Deletion receipts expire
after another 30 days at most from deletion. Self-hosted deployments without the extensions must
schedule the authenticated drain HTTP call every minute and call
`iwb_private.expire_online_interviews()` daily.

Run `supabase/tests/interview-session.sql` with psql on a disposable migrated database to check
replay, export, ownership, retention, lost worker leases, consent and quotas.

## Verify the published question catalog

Use a disposable Supabase stack with Auth, PostgREST and the deployed Edge function. Sign in with an
ordinary test account. Supply its access token in `INTERVIEW_TEST_ACCESS_TOKEN`. Set `SUPABASE_URL`
and `SUPABASE_ANON_KEY` to that stack. From the repository root, run
`node supabase/tests/design-interviews.mjs`.

The test starts both a guided and a mock interview for each system design question. It checks all
six stages against the pinned question. It submits and revises an answer at each stage. Each time it
checks the quotation and the question-specific follow-up. In mock mode, the test resumes the active
session and checks that the transcript still hides feedback. The finish receipt must show the saved
feedback for each answer revision. The test compares the owner's export with the completed
transcript, then deletes its test session.

Run `node supabase/tests/coding-interviews.mjs` to start, read, and delete an interview for each
published coding question. The test compares every public example with the website catalog.

To verify a configured model, give the test account an active coaching entitlement. Run
`node supabase/tests/interview-model.mjs` with the same three environment variables. This test
requests one model review per mode and repeats the command. It checks the original receipt, a single
published review, the quoted answer revision, and the provider response. One review consumes one
quota unit. The test deletes its own interview when it finishes.
