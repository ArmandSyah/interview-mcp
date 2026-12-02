# Hosted coaching for a failed example

After a candidate selects **Share this example**, the website sends one public example reference and the reported output to the account service. Amazon Bedrock AgentCore Runtime checks the example against its bundled catalog. It returns an authored question ID. The website saves the prediction on the device.

The local coach works without this service. Desktop uses the local workflow. The hosted pilot starts disabled. General hosted chat and hosted examples have separate switches. Both use the existing account subscription and daily quota.

## Verify on one computer

Run the following commands from the repository root. Install Python 3.12 and uv first.

```sh
uv sync --project services/coach_flow --frozen
uv run --project services/coach_flow python -m unittest services.coach_flow.test_runtime
uv run --project services/coach_flow uvicorn services.coach_flow.app:app --host 127.0.0.1 --port 8080 --no-access-log
```

In another terminal, send the synthetic wrong answer. The local default returns `last-adjacent-pair` for the first public example of *Maximum Sum of Consecutive Readings*.

```sh
python -m services.coach_flow.smoke
```

Run the Edge contracts from `supabase/` with `deno test functions/coach-turn`. Run the receipt tests from the repository root with `INTERVIEW_TEST_CLOUD_POSTGRES=1 uv run pytest tests/test_billing_store.py -k hosted_example`. The database test creates a disposable PostgreSQL instance and requires Docker or the documented local PostgreSQL binaries.

For the full sharing interaction, serve the built website on loopback. From `site/`, run `node test/hosted-example-manual.mjs`. Set `PRACTICE_QA_URL` for a different local URL. The test starts Deno and the locked Python runtime. Chromium exercises the actual Edge handler and runtime through their HTTP interfaces. Synthetic account, token, and receipt fixtures replace the managed services. The separate database tests exercise the real SQL transitions. Install Playwright Chromium first. The manual test accepts `DENO` and `COACH_PYTHON` for local executable paths.

After changing published coding examples, regenerate the Edge catalog with `python -m services.coach_flow.catalog`. The runtime test verifies it against every published question. Deploy the matching runtime, website and Edge release together. Earlier receipts retain the authored prompt version.

## Prepare an AWS sandbox

Choose an AWS sandbox account, an AgentCore Region, a cost limit, and a named Identity Center profile. Have an administrator approve an execution role for this pilot. The role needs private image pull access and runtime log delivery. Enable model access only for a chosen in-region model. [AWS execution role requirements](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-permissions.html)

1. Sign in with the approved profile. Verify the account with `aws sts get-caller-identity`.
2. Deploy the pilot template with `RuntimeExecutionRoleArn` set to the approved role ARN. Leave `ImageDigest` empty on this first deployment. The stack creates a private image repository and a Cognito machine client. [Pilot template](../../infra/agentcore/pilot.yaml)
3. Log Docker in to the private registry. Set `IWB_IMAGE_REPOSITORY` to the stack’s `ImageRepository` output. Build and publish a single ARM64 image from the repository root.

   ```sh
   git rev-parse HEAD
   docker buildx build --platform linux/arm64 --provenance=false --sbom=false \
     -f services/coach_flow/Dockerfile -t "$IWB_IMAGE_REPOSITORY:$(git rev-parse HEAD)" --push .
   ```

4. Record the source commit and reported image digest. Update the same stack with that digest. The named `pilot` endpoint points to the resulting runtime version.
5. Initially leave `BedrockModelId` empty. The runtime selects an authored prompt by rule. To evaluate model selection later, approve the model in the role and set its ID. One bounded Converse request can select a permitted prompt. Invalid output or a timeout selects the authored default. [AgentCore HTTP contract](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-http-protocol-contract.html)
6. Configure billing alerts in the sandbox. Set log retention to seven days for any additional default endpoint or shared tracing log groups. Disable model payload capture. Inspect a synthetic trace before admitting accounts.

The Cognito client receives the custom scope `workbench/coach.invoke`. The runtime checks its client ID, scope, and `token_use=access`. The Edge Function obtains short-lived machine tokens from Cognito. Keep its client secret in the sandbox function secret store. The stack outputs contain only identifiers. [AWS runtime authorization](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-oauth.html)

## Connect the sandbox account service

Apply the new receipt migration in the staging Supabase project. Deploy the `coach-turn` function from this repository. It verifies the candidate with the existing account service before using the service role.

| Edge setting | Value |
| --- | --- |
| `COACH_TURN_ACCOUNTS` | Comma-separated UUIDs of invited staging accounts with active coaching access |
| `COACH_ALLOWED_ORIGINS` | Exact HTTPS origins permitted to call the service |
| `COACH_DAILY_USER_CAP`, `COACH_DAILY_GLOBAL_CAP` | The same positive daily limits as general hosted chat |
| `COACH_RUNTIME_ARN`, `COACH_RUNTIME_QUALIFIER` | Stack output `CoachRuntimeArn` and endpoint name `pilot` |
| `COACH_COGNITO_ORIGIN`, `COACH_COGNITO_CLIENT_ID` | Stack outputs `MachineOrigin` and `MachineClientId` |
| `COACH_COGNITO_CLIENT_SECRET` | Install the machine client secret through the private staging secret store |

Use the same verified Supabase URL, public key, and service key as the existing Edge coach. Use separate staging secrets. Set `hostedExample` to `enabled` in the staging website’s public configuration and rebuild the site. The account URL and publishable key must name that same project.

In practice, sign in, run a draft with a failed example, and open the coach. Select **Ask the hosted coach** to inspect every field. Only **Share this example** sends the request. A wrong answer includes the reported value. An execution error omits its error text. Draft code, chat, and predicted answers stay on the device.

The service binds each request to the verified account, draft revision and selected evidence. A retry with the same input reuses the receipt. An unfinished turn expires after 40 seconds. The service retains receipts for seven days. Each request removes expired receipts. Schedule the following cleanup in the staging database if it can remain idle longer than seven days.

```sql
delete from iwb_private.coach_turns where expires_at <= now();
```

## Verify the live sandbox

Supply the staging project's HTTPS origin as `COACH_SMOKE_PROJECT`. Supply its publishable key and a short-lived candidate access token through a private environment as `COACH_SMOKE_PUBLIC_KEY` and `COACH_SMOKE_USER_TOKEN`. The candidate must have the same live entitlement accepted by the existing hosted coach. Use a synthetic entitlement in the isolated staging database.

Run `python -m services.coach_flow.smoke --edge`. This manual check consumes one turn and can incur AWS charges. It sends the synthetic output `3`, reads the receipt, and repeats the same start request. It verifies stable decision and revision IDs. It prints only the prompt ID. No workflow runs this smoke test.

To stop new pilot admissions, remove the account IDs from the pilot allowlist. Keep valid AWS configuration while admitted turns drain. To hide sharing, disable `hostedExample` and rebuild the website. The private image repository has a retention policy when you delete the stack. [Pilot specification and rollback checks](../../docs/agentcore-implementation-spec.md)
