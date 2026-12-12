# Hosted code execution

The website sends examples to the same site's `/api/examples` route after confirmation. The example API loads the inputs for that question. It accepts custom inputs separately. It never records a grade. Keep the example service private. Run `uvicorn services.code_judge.examples:app` behind the [gateway](../../site/staging/README.md#connect-the-judge).

The example service uses Supabase Auth to check the session. Configure the service with the project URL, public key and server key listed below. Keep these values outside the guest. Only confirmed accounts can start a run. The database checks the current question tier and subscription before it reserves a new run. The [shared limits](../../docs/question-access.md) apply to examples, custom inputs, tests and submissions. The service returns HTTP 429 when it cannot reserve capacity.

Authenticated submissions use the Supabase `code-runs` function. A worker leases each job from Postgres. Both paths use the [Firecracker case runner](firecracker/README.md). The worker compares results with expected values outside the guest. It advertises each of the eight languages only after its startup check passes. The browser has no local execution fallback.

Docker Piston remains available for local development and desktop execution. Its integration tests verify the same language drivers, independently of Firecracker isolation.

## Install the worker

Apply the repository migrations to your Supabase project. Deploy the `code-runs` and `interview-session` functions. Their handlers authenticate each user with Supabase Auth. The database grants judge RPC access only to the service role.

Set these values in the indicated trusted services. Use a secret store for credentials.

| Variable | Where | Value |
| --- | --- | --- |
| `CODE_RUNS_ENABLED` | Edge and example service | Set to `true` after the worker passes its self-test. |
| `IWB_GATEWAY_TOKEN` | Pages and Edge | Server-only credential for the network check and queued runs. |
| `IWB_EXAMPLES_TOKEN` | Pages and example service | A different server credential for the private example route. |
| `COACH_ALLOWED_ORIGINS` | Edge | Comma-separated website origins, including the scheme and port. |
| `CODE_RUNS_ENCRYPTION_KEY` | Edge and worker | The same 32 random bytes encoded as standard base64. Generate once with `openssl rand -base64 32`. |
| `EXAMPLE_RECEIPT_KEY` | All example API instances | Generate a separate key once with `openssl rand -base64 32`. Keep it out of guests and clients. |
| `SUPABASE_URL` | Edge, worker and example API | Project URL. Use HTTPS in production. |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge, worker and example API | Server credential for Postgres RPC calls. |
| `SUPABASE_ANON_KEY` | Edge and example API | Public project key for user token validation. |

Set `IWB_MICROVM_DIGEST` as described in the case runner guide. Build from the repository root. Supply the numeric `iw-judge` group ID as `JUDGE_GID`.

```sh
docker build -t interview-judge:local -f services/code_judge/Dockerfile .
docker run --read-only --cap-drop=ALL --security-opt no-new-privileges \
  --pids-limit=128 --cpus=1 --memory=768m \
  --group-add "$JUDGE_GID" --mount type=bind,src=/run/interview-workbench,dst=/run/interview-workbench,readonly \
  --env-file /run/secrets/interview-judge.env interview-judge:local
```

The image runs as user 65532. The worker needs outbound access to the Supabase project. Only the launcher needs KVM. The worker stops after an infrastructure error. Restart it under supervision to repeat its runtime checks. The service removes a language after 60 seconds without a heartbeat.

## Recover a direct example result

Disable new runs before you update the example service.
Apply the [receipt migration](../../supabase/migrations/20261212141925_example_receipts.sql) and [question access migration](../../supabase/migrations/20261212183130_example_question_access.sql) in order with their prerequisites.
Deploy the matching private question files on the judge. Use the same catalog revision for the website and the database.
Retire earlier service instances before you change any question tier.
Configure the shared key first. Update all private API instances, then the gateway, then the website.
Older clients can still run without a request ID. Each accepted request from these clients counts as a new start.

The service calls `iwb_admit_example` for both worked examples and custom input.
The service supplies the verified account ID and the question ID. The browser cannot select its plan.
A denied run returns HTTP 403 with `question_access_required`. It consumes no start or guest time.
After a plan change, the owner can still retrieve an unexpired result with the original request.

The website sends a UUID in `Idempotency-Key`. Postgres reserves capacity and records the ID in one transaction.
Each record belongs to one verified account. Its digest covers the question file and the exact request bytes.
The same ID with changed input returns HTTP 409. A duplicate returns HTTP 202 during execution.
A retry with `X-Example-Retry: 1` can only retrieve an existing result. A missing or expired result returns HTTP 410.
No retry starts another guest. Cancellation retains the start. An abandoned reservation expires after 120 seconds.

The service encrypts results with AES-256-GCM. It binds each result to the account, request ID and digest.
Results up to 749,972 bytes remain available for ten minutes from admission.
Larger results reach the original caller only. The database retains the request ID and digest for 24 hours.
The next request with an ID removes expired data. Account deletion removes these records immediately.
Rotating the key makes earlier results unreadable. Allow the ten-minute window to end before rotation.

Direct examples and custom runs return the program result separately from standard output and standard error.
The client receives up to 2,500 characters per stream. The guest reads the first 2,500 bytes of diagnostic text.
On failure, the guest returns the diagnostic as the error and up to 2,500 bytes of prior standard output.
On timeout, only text that the program already flushed can be available.
Older guests can omit these fields. Graded reports exclude both streams, including output from private cases.

## Run lifecycle

Send new jobs to `/api/code-runs` at the gateway. Use `/functions/v1/code-runs` at Supabase for other actions. The handler derives the owner from the verified token. Its `capabilities` action returns the available languages and modes.

Submit `create` with `requestId` (UUID), `problemId`, `draftRevision`, `language`, `mode`, `source` and `consent: true`. Include `sessionId` to attach a run to a coding interview. Include `attemptId` to reuse an existing attempt. Optional `questionRevision` checks the pinned question digest. Each new standalone run creates an attempt unless the request selects one. Linked runs reuse the most recent attempt for their session and language.

`examples` grades the published examples. `tests` and `submit` grade the complete pinned suite. A successful `submit` marks the owner's attempt complete. Every run returns only its published case details, aggregate grade, draft digest and revisions. The report also records the runtime digest, driver digest and isolation method.

Use `read` or `cancel` with the returned `runId`. To resume, send `latest` with the question ID in `problemId`. Include `sessionId` for an interview. Without it, the response includes only a standalone run. A missing run returns `{"run":null}`. An unknown or unowned run returns HTTP 404. Reuse the same request ID and payload to recover from a lost response. A changed request with that ID returns HTTP 409. Canceling a running job takes effect at the next case boundary. Closing a session or revoking execution consent cancels its pending jobs. Deleting it removes the linked runs. Completed attempt progress has its own retention policy.

The worker refreshes a 60-second lease before each case. A replacement worker can claim an expired lease once. The database rejects late results from the earlier worker. An infrastructure failure returns `unavailable`. A candidate error returns a finished report with the case outcome.

## Limits and retention

The Edge Function accepts up to 100,000 source bytes. It computes SHA-256 on the original UTF-8 source. It encrypts the draft with AES-256-GCM and binds the request ID to the ciphertext. The worker verifies the digest after decryption. Postgres binds that digest and the pinned revisions to the terminal report.

The [server limits](../../docs/distributed-submission-limits.md) cover both paths. The database admits up to three active jobs per user and 48 across the service. The daily limits are 100 per user and 2,000 overall. Each worker executes one job at a time. Stop admission with `CODE_RUNS_ENABLED=false` and let active leases drain before rotating the encryption key.

Terminal cleanup clears source ciphertext. An active worker or a run request expires unfinished jobs older than one hour. If the service stops, cleanup resumes on the next poll. Set database backup retention separately. Monitor heartbeat age, queue age, expired leases and unavailable runs before offering a public service.

## Test grading locally

Run the queue and worker against disposable PostgreSQL. This command uses Docker and supplies fixed guest results.

```sh
INTERVIEW_TEST_CLOUD_POSTGRES=1 uv run pytest -q tests/test_billing_store.py -k hosted_grading
```

For real execution, first start [local Piston](../../compose.desktop.yml) with all eight runtimes at `127.0.0.1:2000`.
Then add `INTERVIEW_TEST_REAL_PISTON_LANGUAGES=1` to the command.

For a fresh virtual machine per case, first [build the QEMU image and guest filesystem](firecracker/README.md#local-guest-check-without-kvm).
Use the same shell so that `testdir` points to the guest files. Select only one runner per test.

Check the two output streams in all eight languages and the output before a Python exception.

```sh
IWB_QEMU_ROOTFS="$testdir/rootfs" uv run pytest -q tests/test_guest_output.py
```

To check the full grading queue, run the following command.

```sh
INTERVIEW_TEST_CLOUD_POSTGRES=1 INTERVIEW_TEST_QEMU_GRADING=1 IWB_QEMU_ROOTFS="$testdir/rootfs" \
  uv run pytest -qs -o faulthandler_timeout=900 tests/test_billing_store.py -k hosted_grading
```

The full QEMU run boots 96 guests. To test one language, replace `-k hosted_grading` with `-k 'hosted_grading and python'`.
Each pytest process starts a separate database. On a machine with enough memory, run different languages in parallel.
The test uses software emulation. Its boot time and resource use differ from a hardware-assisted Firecracker host.

The test submits two fixed solutions for each language.
It expires the first worker lease after one progress update and retries the same request.
The replacement worker grades the incorrect solution, then grades the correction on the same attempt.
Only the correction completes the attempt. Each finished run uses one allowance unit, even after a retry.

Add `-s` to see the queue report for each language. Each window starts at the first submission and ends after the last check.
The report uses local database timestamps. With only two jobs, the 95th percentile equals the longer wait.
These results verify the measurements. They cannot predict hosted performance or cost.

This check uses a local database adapter in place of the Supabase HTTP API.
Use the hosted test below to verify authentication, the gateway and Firecracker.

## Verify the installation

Create two confirmed test accounts. Set `JUDGE_TEST_EMAIL`, `JUDGE_TEST_PASSWORD`, `JUDGE_OTHER_EMAIL` and `JUDGE_OTHER_PASSWORD`. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Set `INTERVIEW_SUBMISSION_ORIGIN` to the trusted HTTPS gateway origin. Run the smoke test against a disposable project.

```sh
uv run python -m services.code_judge.smoke --language python
```

Select `python` (default), `cpp`, `go`, `java`, `csharp`, `rust`, `javascript` or `typescript`.
Use an idle test account with enough allowance for three starts. The test submits real jobs.
It checks the remaining allowance after each grade and retry.

The test checks wrong and corrected answers, result provenance, retry conflicts, cancellation, ownership and source limits. It checks run recovery, repeat evidence attachment, revocation of consent and session deletion. The database contracts also test late worker results, source removal and linked-session consent.

With the prepared runtime available, run the catalog transport check.

```sh
uv run python -m services.code_judge.check_catalog --workers 1
```

The earlier Python runtime passed 3,004 grading cases and matched 800 examples on December 2, 2026. Repeat this check on the new host. The check uses each catalog's expected values to test the driver, argument transport and exact JSON comparison. Independent solutions are outside this check.

## Estimate the cost of queued grades

Use a local operator account with read access to `iwb_private.code_runs` on a disposable pilot database.
Keep the host dedicated to the queue for one continuous window. Stop admission and finish all jobs first.
Run the [read-only report](../../docs/design-and-coaching/judge-cost.sql) before deleting sessions or accounts.
Replace the dates and database name. Omit both prices to measure queue times and grade counts without cost estimates.
All dollar fields stay blank in this case.

```sh
psql -X -h /var/run/postgresql -d workbench_pilot --csv \
  -v window_start=2026-12-01T10:00:00Z -v window_end=2026-12-01T12:00:00Z \
  -f docs/design-and-coaching/judge-cost.sql
```

The window includes its start and excludes new arrivals at its end.
For cost estimates, add `-v hourly_usd="$HOURLY_USD" -v other_usd="$OTHER_USD"` before `-f`.
Set `HOURLY_USD` to the combined hourly rate for the host and address.
Set `OTHER_USD` to the additional costs for the window, including storage, transfer and minimum charges.
Use actual nonnegative amounts in US dollars. The report rejects a single price.
The script rejects incomplete timing records, unfinished work and jobs that cross the window boundaries.

- `p95_queue_s` measures admission to first claim for started jobs. At least 95% waited this many seconds or less.
- `lease_retries` counts extra worker claims. A client retry with the same request ID reuses the original row.
- `finished_s`, `failed_s` and `canceled_s` sum seconds from first claim to final status. Lease recovery delays count towards that time.
- `allowance_used` counts all finished reports. `grades` counts finished tests and submissions, including wrong answers. Queued examples use allowance but do not count as full grades.
- The `all` row estimates idle seconds outside all claimed intervals. Overlap counts once. Idle cost uses the hourly rate only.
- Each language receives a share of the total cost proportional to its elapsed seconds, including failures and cancellations. This share includes idle costs.
- A blank unit cost means there were no grades. Without measured runtime, only the total row has an estimated cost.

The report measures recorded queue activity. It cannot recover deleted jobs or distinguish startup probes and direct API traffic from idle time.
Run direct examples on a separate host during this measurement. The report neither changes usage allowances nor starts infrastructure.
