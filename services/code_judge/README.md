# Supabase Python judge

The website and desktop app send a draft to the `code-runs` Edge Function after the candidate enables online execution. A separate worker leases the run from Postgres. It starts a fresh CPython WebAssembly guest for each grading case. The worker compares the returned JSON value with the expected value outside the guest.

All 370 coding questions support hosted Python. Other languages return HTTP 422. Desktop offline Python and the existing browser examples use their own runtimes.

## Install the worker

Apply the repository migrations to your Supabase project. Deploy the `code-runs` and `interview-session` functions. Their handlers authenticate each user with Supabase Auth. The database grants judge RPC access only to the service role.

Set these values in the indicated trusted services. Use a secret store for credentials.

| Variable | Where | Value |
| --- | --- | --- |
| `CODE_RUNS_ENABLED` | Edge | Set to `true` after the worker passes its self-test. |
| `COACH_ALLOWED_ORIGINS` | Edge | Comma-separated website origins, including the scheme and port. |
| `CODE_RUNS_ENCRYPTION_KEY` | Edge and worker | The same 32 random bytes encoded as standard base64. Generate once with `openssl rand -base64 32`. |
| `SUPABASE_URL` | Edge and worker | Project URL. Use HTTPS in production. |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge and worker | Server credential for Postgres RPC calls. |
| `SUPABASE_ANON_KEY` | Edge | Public project key for user token validation. |

For an AWS deployment, follow the [Fargate installation and release guide](../../infra/judge/README.md).

The Python judge image workflow builds and tests the Linux x86-64 release. It publishes successful builds from `main` to `ghcr.io/armandsyah/interview-mcp-judge`. Choose the published digest from the workflow summary when deploying.

For other architectures or local verification, build from the repository root.

```sh
docker build -t interview-judge:local -f services/code_judge/Dockerfile .
docker run --read-only --cap-drop=ALL --security-opt no-new-privileges \
  --pids-limit=128 --cpus=1 --memory=768m \
  --env-file /run/secrets/interview-judge.env interview-judge:local
```

The image runs as user 65532. The worker needs outbound access to the Supabase project. It opens no listening socket. Deploy it on a Linux host that supports Wasmtime. Pin the built image digest for each release. A second instance can claim different jobs from the same queue.

For local development, prepare the same guest on the host. Supply the worker variables above before starting it.

```sh
uv sync --frozen --group desktop
uv run --group desktop python apps/desktop/scripts/prepare_python.py
export IWB_JUDGE_RUNTIME_DIR="$PWD/apps/desktop/backend/python-runner"
uv run --group desktop python -m services.code_judge.worker
```

The build checks the pinned CPython archive digest. Wasmtime compiles it for the deployment architecture. On startup, the worker executes a test program before it reports ready. The Edge Function removes Python from its capabilities after 60 seconds without a worker heartbeat.

## Run lifecycle

Send authenticated JSON requests to `/functions/v1/code-runs`. The handler derives the owner from the verified token. Its `capabilities` action returns the available languages and modes.

Submit `create` with `requestId` (UUID), `problemId`, `draftRevision`, `language`, `mode`, `source` and `consent: true`. Include `sessionId` to attach a run to a coding interview. Include `attemptId` to reuse an existing attempt. Optional `questionRevision` checks the pinned question digest. Each new standalone run creates an attempt unless the request selects one. Linked runs reuse the most recent attempt for their session and language.

`examples` grades the published examples. `tests` and `submit` grade the complete pinned suite. A successful `submit` marks the owner's attempt complete. Every run returns only its published case details, aggregate grade, draft digest and revisions. The report also records the installed runtime digest, driver digest and Wasmtime version.

Use `read` or `cancel` with the returned `runId`. To resume, send `latest` with the question ID in `problemId`. Include `sessionId` for an interview. Without it, the response includes only a standalone run. A missing run returns `{"run":null}`. An unknown or unowned run returns HTTP 404. Reuse the same request ID and payload to recover from a lost response. A changed request with that ID returns HTTP 409. Canceling a running job takes effect at the next case boundary. Closing a session or revoking execution consent cancels its pending jobs. Deleting it removes the linked runs. Completed attempt progress has its own retention policy.

The worker refreshes a 60-second lease before each case. A replacement worker can claim an expired lease once. The database rejects late results from the earlier worker. An infrastructure failure returns `unavailable`. A candidate error returns a finished report with the case outcome.

## Limits and retention

The guest receives a read-only Python standard library and a 128 MiB WebAssembly memory limit. Each case has a three-second execution deadline. The worker also limits startup and shutdown. Each output stream has a 64 KiB limit. The worker supplies no network or host environment to the guest.

The Edge Function accepts up to 100,000 source bytes. It computes SHA-256 on the original UTF-8 source. It encrypts the draft with AES-256-GCM and binds the request ID to the ciphertext. The worker verifies the digest after decryption. Postgres binds that digest and the pinned revisions to the terminal report.

The database admits up to three active jobs per user and 48 across the service. The daily limits are 100 per user and 2,000 overall. Each worker executes one job at a time. Stop admission with `CODE_RUNS_ENABLED=false` and let active leases drain before rotating the encryption key.

Terminal cleanup clears source ciphertext. An active worker or a run request expires unfinished jobs older than one hour. If the service stops, cleanup resumes on the next poll. Set database backup retention separately. Monitor heartbeat age, queue age, expired leases and unavailable runs before offering a public service.

## Verify the installation

Create two confirmed test accounts. Set `JUDGE_TEST_EMAIL`, `JUDGE_TEST_PASSWORD`, `JUDGE_OTHER_EMAIL` and `JUDGE_OTHER_PASSWORD`. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Run the smoke test against a disposable project.

```sh
uv run --group desktop python -m services.code_judge.smoke
```

The test checks wrong and corrected answers, result provenance, retry conflicts, cancellation, ownership and source limits. It checks run recovery, repeat evidence attachment, revocation of consent and session deletion. The database contracts also test late worker results, source removal and linked-session consent.

With the prepared runtime available, run the catalog transport check.

```sh
uv run --group desktop python -m services.code_judge.check_catalog --workers 4
```

On December 2, 2026, all 370 questions passed this check. It ran 3,004 grading cases and matched all 800 published examples. The check uses each catalog's expected values to test the driver, argument transport and exact JSON comparison. Independent solutions are outside this check.
