# Test Cloudflare Pages and move local work

The existing GitHub Pages site remains available. The staging workflow has no production deploy step.
After a preview deployment, the workflow runs `node staging/smoke.mjs` from `site`.
It compares the public files with the verified build, including each coding question and the design catalog.
It also checks the sign-in callback, privacy headers and missing page without sending credentials.
The preview uses a noindex header. Only the production check requires a sitemap and search instructions.
Cloudflare Pages can serve the existing static app and route new runs through same-origin functions.
Supabase still provides authentication and hosted interviews. GitHub Releases still serves installers and checksums.

## Test without a Cloudflare account

From the repository root, run these commands with Node 24.

```sh
cd site
npm ci
npm ci --prefix staging --ignore-scripts
npm test
npm run build:staging
staging/node_modules/.bin/wrangler pages functions build --outdir .wrangler/compiled --build-output-directory dist-staging
npx playwright install chromium
node test/work-transfer-browser.mjs dist-staging
```

The staging build writes to `dist-staging`. The normal build still uses `dist`.
The default staging site supports anonymous editing. Code execution requires a confirmed account. It contains no project credentials.
The migration test serves those files on two simulated website origins inside Chromium.

To inspect the site, run the local Pages server.

```sh
staging/node_modules/.bin/wrangler pages dev dist-staging --ip 127.0.0.1 --port 4389 --local-protocol https --binding WORKBENCH_ORIGIN=https://127.0.0.1:4389
```

Visit `https://127.0.0.1:4389/practice/`. The local server uses a development certificate.
In another terminal, run the following check from the repository root.

```sh
cd site
node test/pages-runtime.mjs
```

The test uses a temporary browser profile and a fake sign-in code. It never calls a real provider.
It checks the redirect, cache headers, the old preview link, a saved solution and a design question.
Both routes reject signed-out requests with HTTP 401 and requests from another origin with HTTP 403.
Without a gateway, a request with a bearer token returns HTTP 503. The browser keeps the draft.

## Prepare a staging project

1. Use a separate staging account for Cloudflare.
2. Create the [Direct Upload project](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/) `interview-workbench-staging` with production branch `main`.
3. Confirm the [preview alias](https://developers.cloudflare.com/pages/configuration/preview-deployments/) for branch `review` is `https://review.interview-workbench-staging.pages.dev`.
4. Set the Pages **Preview** variable `WORKBENCH_ORIGIN` to this exact origin, without a trailing slash.
5. Restrict access to the preview if it contains private test content. Search indexing controls do not restrict access.
6. In GitHub, create the environment `workbench-staging`. Restrict deployments to `main` and require a reviewer.
7. Add the environment variable `CLOUDFLARE_STAGING_ACCOUNT_ID` and environment secret `CLOUDFLARE_STAGING_API_TOKEN`.
8. Grant the token **Cloudflare Pages Edit** in the staging account only.

The optional repository variable `IWB_STAGING_CONFIG` accepts public JSON.
Its default is `{"paymentMode":"sandbox"}`.
For account tests, use a separate Supabase project and a public key. Replace the placeholders in this example.

```json
{
  "paymentMode": "sandbox",
  "supabaseUrl": "https://<staging-ref>.supabase.co",
  "publishableKey": "sb_publishable_<staging-public-key>",
  "hostedInterview": "enabled",
  "oauthProviders": "google,github",
  "oauthCallbackUrl": "https://review.interview-workbench-staging.pages.dev/auth-callback.html"
}
```

Follow the [provider setup](../../docs/provider-sign-in.md) for this project only.
Allow the exact preview origin in the staging backend. Do not allow arbitrary preview URLs.
Pages redirects `auth-callback.html` to `auth-callback`. Confirm that the query string survives this redirect.
The build rejects the published project, its key, and checkout settings. Keep provider credentials in Supabase.

## Connect the judge

Keep hosted execution disabled during setup. Apply the [migrations](../../supabase/migrations) to the staging project first.
Set the Pages Preview variables `IWB_SUPABASE_URL` and `IWB_PUBLIC_KEY` to the staging project URL and publishable key.
Use the same project as the website and desktop clients.
Generate each of the following server secrets independently with `openssl rand -hex 32`.

| Secret | Where to set it |
| --- | --- |
| `IWB_GATEWAY_TOKEN` | Pages Preview and the Supabase `code-runs` function |
| `IWB_EXAMPLES_TOKEN` | Pages Preview and the private example API |

Store these values only in server secret stores. Keep them out of public JSON, logs and desktop builds.
The [middleware](../functions/api/_middleware.js) checks [shared capacity](../../docs/distributed-submission-limits.md) before either route forwards a request.
A missing credential or a failed capacity check prevents dispatch.

For queued runs, the clients send `POST /api/code-runs`. The gateway forwards only authenticated JSON requests to the [submission handler](../../supabase/functions/code-runs/handler.ts).
Supabase verifies the account before it queues a job. Direct requests to create a job at Supabase return HTTP 403 for verified users.
Old clients can still read or cancel existing jobs. Update them before enabling new runs.
For packaged desktop builds, set the public `submissionOrigin` to the exact HTTPS origin of the gateway.
For a desktop test with an explicit project override, set `INTERVIEW_SUBMISSION_ORIGIN` instead.

### Private example service

The website uses `POST /api/examples` for examples and custom input.
The browser asks before sending code. The Function checks the origin, request type, and 150,000-byte limit.
It sends the request body, gateway credential, retry headers and user token without cookies to the `WORKBENCH_EXAMPLES` [service binding](https://developers.cloudflare.com/pages/functions/bindings/#service-bindings).
The Function never evaluates code or follows a redirect.

This binding requires a separately operated Workbench gateway Worker.
Bind only a Worker that forwards the fixed path to the private [Workbench example service](../../services/code_judge/README.md).
Forward `X-IWB-Examples` only to this service. That service runs `services.code_judge.examples:app` on a prepared Firecracker host.
Keep gateway credentials in server secrets. Apply rate limits at the gateway. Exclude request bodies and authorization headers from logs.
Leave the binding absent until this service exists and passes isolation tests.
Neither the deployment nor the local tests create a host or send a real submission.

## Rehearse the move and rollback

1. Open **Actions → Cloudflare Pages staging → Run workflow** on `main`.
2. Leave **Publish** clear for the first run. Check the build and browser results.
3. To publish, run again with **Publish** selected. Review the commit and approve the staging job.
4. Test direct question links, refresh, both sample videos, installer links and checksums on the preview.
5. Verify provider sign-in and the same user ID in a desktop build for the staging project.
6. If the gateway is enabled, test all eight languages with known solutions and a failing example.
7. Keep both sites online. On the old site, open either library and select **Transfer saved work**.
8. Download the file. On the new site, import it using the same control.
9. Confirm the counts. Close the dialog to refresh. Open a saved solution and a design checkpoint.
10. Edit a draft on staging. Export the file and import it on the old site.
11. Verify that the old draft is unchanged. Keep both files until all differences are resolved.

The file includes coding drafts, custom inputs, predictions, hints, design diagrams, notes, guided progress, checkpoints, and resume links.
It also includes the latest and previous reports for examples and custom inputs when they exist.
The coach uses the saved number of passing runs to select the next question.
Older files still import. They cannot restore reports or counts that the previous exporter omitted.
It excludes credentials, chat, and hosted interview records. Use **Preview work** first for older invitation data.
The file contains plain text. Keep it private. The import reads at most 16 MB.
Each draft, checkpoint, and resume pointer counts separately. Matching records stay unchanged.
Different records remain in the source file and destination browser. Unknown questions are skipped.
If browser storage fills, keep the file and retry later. A changed example count requires another run.

A [Pages rollback](https://developers.cloudflare.com/pages/configuration/rollbacks/) can target a prior production deployment only.
For preview recovery, revert the staging change through review and deploy the last working code again.
Before a future [custom domain](https://developers.cloudflare.com/pages/configuration/custom-domains/) switch, record the last working production deployment and DNS settings.
Keep GitHub Pages accessible for recovery. Changing DNS cannot transfer browser storage.
