# Set up online interviews

An operator configures one Supabase project for both apps. A candidate can use local practice before signing in. Signing in lists interviews for that account. Starting an online interview asks the candidate which material to share. Existing device drafts stay local until the candidate shares an answer, diagram, or code.

## Deploy to a staging project

1. Configure Supabase Auth for your candidate accounts. Enable email and password sign-in to run the test below.
2. Enable Cron, Vault, and pg_net for scheduled review recovery and data retention.
3. Set `PROJECT_REF` to the staging project reference. Run the following commands from the repository root with Supabase CLI v3.

```sh
supabase migration list --remote="${PROJECT_REF:?Set the staging project reference}"
supabase db push --remote="$PROJECT_REF" --dry-run --include-all
```

Confirm that the target is the staging project. Compare the preview with its current migration history.
The [December 12 review](../deployments/2026-12-12-staging-review.md) found a missing migration that preceded the latest deployed version.
The [preview](https://supabase.com/docs/reference/cli/supabase-db-push) lists missing migrations without applying them.

After you verify the target and pending files, apply the migrations. Deploy both functions from the same checkout.

```sh
supabase db push --remote="${PROJECT_REF:?Set the staging project reference}" --include-all
supabase functions deploy interview-session --remote="$PROJECT_REF"
supabase functions deploy code-runs --remote="$PROJECT_REF"
```

Set `COACH_ALLOWED_ORIGINS` to the exact website origin. Configure the review schedule and check both jobs in Postgres. Each function verifies candidate access tokens with Supabase Auth. [Review configuration and recovery](../../supabase/functions/interview-session/README.md) · [Supabase migration guide](https://supabase.com/docs/guides/deployment/database-migrations) · [Function deployment](https://supabase.com/docs/guides/functions/deploy)

For hosted grading, configure the [gateway](../../site/staging/README.md#connect-the-judge), judge worker and encryption key. The website and desktop app discover supported languages from a live worker. When the worker goes offline, the apps can still save interview answers. The worker advertises each language after its startup check passes. [Worker deployment and verification](../../services/code_judge/README.md)

For model feedback, configure a supported provider and set spending limits. The candidate must have a coaching entitlement and request a review. Authored follow-ups work without a model. [Model and quota settings](../../supabase/functions/interview-session/README.md#model-reviews)

## Build the clients

In `site/public/config.json`, set `hostedInterview` to `enabled`. Set `supabaseUrl` to the HTTPS project origin and `publishableKey` to its public key. Keep operator secrets in your service secret store. Both builds use this public configuration. Run `npm ci && npm run build` in `site`, then deploy `site/dist`. Build the desktop distribution from `apps/desktop` with `npm ci && npm run dist`.

The download includes the operator's public settings. Candidates can sign in without setting environment variables. For local testing, the desktop app also accepts `INTERVIEW_SUPABASE_URL` and `INTERVIEW_SUPABASE_PUBLISHABLE_KEY`. Both apps support an HTTP loopback address for development.

## Verify an installation

Use a disposable confirmed candidate account. Build both apps and serve the website from its configured origin. Set these test variables in your local environment.

| Variable | Value |
| --- | --- |
| `IWB_E2E_EMAIL`, `IWB_E2E_PASSWORD` | Candidate login for this test |
| `IWB_E2E_SITE_URL` | Base URL of the built website. Include its deployment path, for example `https://armandsyah.github.io/interview-mcp/`. |
| `INTERVIEW_SUPABASE_URL`, `INTERVIEW_SUPABASE_PUBLISHABLE_KEY` | Optional desktop override for local tests. Omit both to test the public settings in the download. |
| `INTERVIEW_DESKTOP_EXECUTABLE` | Desktop executable to verify. Omit to test the local Electron build. |

Run `npm run test:online` in `apps/desktop` with a graphical display and Playwright Chromium installed. The test signs in independently on both clients. It submits an incorrect Python answer, checks the returned value, and submits a correction. It also checks that desktop can receive the results and that the website can read a decision made on desktop. The test uses actual candidate sessions and leaves completed interviews in the test account.

Run the [authenticated coding catalog test](../../supabase/tests/coding-interviews.mjs) to compare the published examples and saved interview with the website. Run the [authenticated design catalog test](../../supabase/tests/design-interviews.mjs) to check every published system design question through all six stages. Run the [judge catalog test](../../services/code_judge/README.md) to check every Python grading case and public example mapping. The catalog test uses the stored expected results to check the runner and its data formats.

## Verification on December 2, 2026

The acceptance test ran on Linux with the built website, a packaged Electron executable, Supabase Auth, the Supabase Edge Runtime, PostgREST, PostgreSQL, and a separate Python judge. The test used the public loopback configuration and disposable accounts. The two consecutive packaged runs passed in 6.2 and 6.0 seconds.

| Check | Observed result |
| --- | --- |
| Coding across devices | The first draft returned 3 for an expected 7. The corrected submission passed all six grading cases. Desktop resumed both results, added an answer, and finished the interview. |
| Design across devices | The browser shared a rate limiter decision. Desktop revised the design. The browser read the revision and completed the interview. |
| Every design question | All 136 questions completed and exported in both guided and mock mode. The test verified 1,632 stage answers and 1,632 revisions. |
| Every coding question | All 370 interviews opened and resumed. All 800 public examples matched the website. |
| Judge compatibility | The worker ran 3,004 grading cases from catalog fixtures and matched all 800 published example mappings. |
| Model feedback | A local Ollama model reviewed actual submitted text. Repeating the command returned the original receipt and used one quota unit. |
| Account boundaries | A second account could not read or cancel the first account's job. Revoking consent stopped pending linked work. |

The judge ran as a native worker. The Docker image, managed Supabase schedules, and Windows and macOS executables still require deployment checks. See the [public UI review](public-ui.md) for device, accessibility, and custom-domain checks before launch.
