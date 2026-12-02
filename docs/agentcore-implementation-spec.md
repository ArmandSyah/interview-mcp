# Run a failed-case coaching turn on AWS AgentCore

**Proposed pilot · 1 December 2026.** Add one opt-in hosted action to browser practice. A candidate shares one failed public example. The coach asks for a prediction. The candidate can close the page, reopen the same draft, and answer. Start with synthetic cases and the local workflow. A sandbox deployment is a later decision. [Coaching workflow guide](coaching-workflows.md)

The repository now includes the optional runtime, receipt migration, and staging instructions. [Run the pilot](../services/coach_flow/README.md)

## What changes for the candidate

Today, **Discuss failed example** opens a local question for the first failed example. Workbench shows the recorded result and saves the candidate’s prediction. An edit marks the result stale. Desktop has a separate **Discuss failed case** action and a tool loop. The optional hosted browser chat accepts messages and an optional draft. The public site disables hosted coaching. [Replay the local graph](coaching-workflows.md#replay-a-local-coaching-turn) · [Browser action](../site/practice/practice.mjs) · [Desktop service](../apps/desktop/src/main/service.ts) · [Existing hosted contract](coaching-agent-options.md)

Add **Ask the hosted coach** inside the browser’s failed-example view when the pilot is available. Show the exact example fields that will leave the device. Send them only after the candidate chooses **Share this example**. Keep code, private test cases, execution logs, and chat history on the device for this pilot. The existing hints and desktop actions remain available independently.

For **Maximum Sum of Consecutive Readings**, the published example expects `7`. Suppose the candidate’s code returns `3`. The proposed question is “Which adjacent pair did your loop inspect last?” Save the pending question locally. If the candidate answers “−1 and 4,” let them compare that answer with the input and run their draft again. This interaction adds no score and consumes no authored hint. [Public example](../problems/catalog/0002-peak-signal-window.json)

## Required facts and ownership

| Record | What the implementation must establish |
| --- | --- |
| Local attempt | A browser draft belongs to a question and language on one device. It may exist without a hosted account. Assign it an opaque attempt ID on first use. |
| Run | Capture the exact draft revision before execution. Record that revision with the result. An edit creates a new revision. A late result describes only the revision that ran. |
| Evidence | Record the catalog version, public example index, and result type. Look up the public input and expected value in the matching server catalog. Treat the browser’s actual value as candidate-reported evidence. |
| Hosted turn | Bind one request ID to one verified account, local attempt ID, question, language, run revision, and request fingerprint. Scope all reads and writes by account. |
| Prediction | Store at most one pending question for a turn. Associate its answer with that question and draft revision on the device. An unanswered question is valid. |

A local attempt ID names client data. It grants no right to read a hosted practice record. The pilot accepts only a voluntarily shared local result. For future hosted attempts, authorize the actual server record for the authenticated user before reading any evidence. Never infer ownership from an attempt or runtime session ID.

Earlier drafts have no revision or pending question. Keep their code, history and hints. Assign a revision when loading the draft. Require a new run before sharing a report that has no recorded revision. Partition hosted turn references by signed-in account. On sign-out, clear the account’s pending view and cancel its active request. A different account must explicitly start its own share.

## Deployment proposal

Use the existing Supabase Edge Function as the account boundary. Add a separate versioned function for this action that reuses its authentication and quota logic. Host a small Python HTTP application in **Amazon Bedrock AgentCore Runtime**. A managed runtime executes the application in an isolated session. Use an **Amazon Cognito** machine client to identify the Edge Function to AWS. Candidates continue to use their Workbench accounts.

```mermaid
sequenceDiagram
    actor C as Candidate
    participant B as Browser
    participant E as Supabase Edge
    participant D as Workbench database
    participant O as Cognito
    participant R as AgentCore Runtime
    participant M as Bedrock model
    C->>B: Share one failed example
    B->>E: Supabase token, request ID, and selected evidence
    E->>E: Verify account and validate fields
    E->>D: Admit or replay turn for this account
    opt New turn with a quota reservation
        E->>O: Request or reuse a scoped machine token
        E->>R: Invoke one turn with the machine token
        R->>R: Read catalog and select allowed prompts
        opt Model selection enabled
            R->>M: Choose one allowed prompt ID
            M-->>R: Return selection
        end
        R-->>E: Return validated prompt ID
        E->>D: Finish turn if it is still active
    end
    E-->>B: Return stored decision or terminal status
    B->>B: Check account and revision before display
```

Choose an ARM64 container in a private Amazon Elastic Container Registry repository. Implement the default HTTP contract on port 8080 with `GET /ping` and `POST /invocations`. Package the read-only public example catalog in the image. Pin its source commit and the image digest. A new runtime session UUID belongs to one admitted turn. Generate it at the Edge. Only the Edge selects the configured runtime endpoint. [Runtime HTTP contract](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-http-protocol-contract.html) · [Runtime invocation](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-invoke-agent.html)

The workflow reads the matching public example and selects its permitted question types. It discards unknown example IDs and old catalog versions. For a wrong answer, it can ask for an intermediate value. For an execution error, it can ask which operation failed first. A missing or stale result offers a new local run. A passing example uses the existing local follow-up. These paths require no cloud quota.

In the first sandbox run, the graph selects an authored question by rule. A separate flag can enable one Amazon Bedrock model call. Give the model a bounded set of prompt IDs and the selected evidence. Require one known ID as output. Workbench supplies the displayed question from a versioned prompt catalog. Select the authored default on an invalid choice or an expired model deadline. Permit zero external tools, submissions, arbitrary network lookups, or model-selected account IDs. Use Bedrock only if a blind comparison shows a useful improvement. [Bedrock Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html)

Store turn receipts in the existing private Workbench schema. Keep the actual example output and candidate prediction on the device after processing. A server receipt needs only its binding, fingerprint, selected prompt ID, state, version, and expiry. Start with a seven-day receipt lifetime. Keep opaque tombstones through that period after cancellation. Use fixed catalog versions so the same ID restores the same wording. For this pilot, one app process can execute the whole graph. Durable Step Functions callbacks, AgentCore Memory, and an MCP Gateway are possible later extensions for multi-day or multi-service work.

## Request, response, and recovery

Add `POST /functions/v1/coach-turn`. Authenticate every operation with the current Supabase access token. Restrict origins and enforce a 4 KiB UTF-8 limit before parsing JSON. Reject unknown fields, customer identifiers, credentials, model IDs, free-form instructions, and raw source code. The existing `/functions/v1/coach` API keeps its contract.

| Operation | Inputs and result |
| --- | --- |
| `start` | Accept `turnId` and `localAttemptId` as UUIDs. Accept a supported `problemId`, `language`, pinned `catalogVersion`, UUID `draftRevision`, and matching `testedRevision`. Accept a zero-based `exampleIndex`, explicit `shareExample: true`, and `outcome`. For `wrong_answer`, include `actualText` up to 256 characters. For `execution_error`, omit it. Use the server catalog for expected values. |
| `read` | Accept `turnId`. Return the owning account’s stored outcome or `202` with a suggested poll interval while it is active. Read never reserves or starts work. |
| `cancel` | Accept `turnId`. Mark an active turn canceled with one conditional update. Return its terminal state. If completion already won, return the completed state. The client may still discard it. |
| Success | Return `200` with `turnId`, `draftRevision`, `state: "ready"`, `promptId`, and `promptVersion`. The browser renders the corresponding authored text. The browser saves the candidate’s answer locally. |
| Reopen | Restore the pending question for an unchanged local revision. After an edit, show the previous question as history and offer to run the new draft. After a receipt expires, the local copy still works. A canceled turn returns its status without a prompt. |

Use `400` for malformed fields, `413` for size, and `401` for an invalid account session. Use `403` for an inactive entitlement, missing sharing permission, or disallowed origin. Use `404` for unknown, expired, or other-owner turns. Use `409` for a stale revision, incompatible catalog, or reused turn ID with different data. Use `429` for a cap. Return `503` for missing configuration or unavailable admission. Return `502` for an upstream failure without a usable decision. Use short reason codes without provider messages.

**Admission.** Verify the candidate through `createBillingAuth`. Use the verified user ID for every database operation. Check the pilot allowlist and live entitlement at admission. Under one transaction, lock or insert the unique account/turn pair. Compare its canonical request fingerprint on replay. For a new turn, call the existing quota reservation and write the turn in that transaction. A denial rolls back the turn. The two hosted coach APIs share the same per-user and global UTC-day counters. Only a trusted service role can execute these database functions. An authenticated client cannot reserve or finalize a turn directly.

A confirmed owner can read or cancel an existing turn after subscription expiry. Those operations cannot start inference or consume quota.

**Dispatch.** Use a conditional transition from `reserved` to `running` before the external call. Only the transition winner can invoke the runtime. Replays return the existing outcome. A worker crash after dispatch can leave an uncertain provider charge. Keep its reservation, expire the running turn after its deadline, and offer the local authored question. Never automatically relaunch an uncertain call. A fresh paid attempt needs a new candidate action. Expired UUIDs lose replay protection after receipt deletion. New browser actions must generate new UUIDs.

**Deadlines.** Start with a 20-second model deadline, a 30-second runtime deadline, and a 40-second Edge deadline. Charge one quota unit per admitted turn, including a provider failure. Cap serialized model input at 4 KiB and output at 64 tokens. Disable inference retries. Stop new work on cancellation. A network disconnect alone cannot prove that inference stopped. A late result must win a conditional completion update before the Edge returns it. The client also checks the active account, turn, and revision.

## The changes and their locations

| Location | Implementation work |
| --- | --- |
| [Browser state](../site/practice/state.mjs) and [example runner UI](../site/practice/practice.mjs) | Add attempt and revision IDs, the reported revision, the share preview, and local prediction history. Capture revisions on run, edit, restore, and language changes. |
| [Browser account client](../site/src/hosted-coach.js) and [conversation UI](../site/practice/conversation.mjs) | Add separate turn methods and an independent pilot flag. Reset active requests on account change. Keep the general chat and authored hint actions available. |
| [Current Edge authentication](../supabase/functions/billing/store.ts) and [current chat admission](../supabase/functions/coach/index.ts) | Reuse verified identity and configuration patterns. Add proposed `supabase/functions/coach-turn/{index,handler,agentcore}.ts`. Validate, reserve, invoke and finish on the server. |
| [Existing quota migration](../supabase/migrations/20261130140804_hosted_coach_usage.sql) | Add a new migration for the private turn table and admission, read, completion, cancellation, and expiry functions. Preserve prior migration history and daily counts. Restrict grants and apply row-level security. |
| [Local runtime exercise](../experiments/strands-coach/AGENTCORE.md) | Keep the loopback and fixed-session lab separate. Add proposed `services/coach_flow/{app.py,flow.py,prompts.json,Dockerfile}` and a locked dependency file. Test with scripted model and clock adapters. The hosted app has no local MCP process. |
| New `infra/agentcore/pilot.yaml` and `.github/workflows/agentcore-pilot.yml` | Define a CloudFormation sandbox stack, named runtime endpoint, machine client, execution role, image registry, log retention and alarms. Build ARM64, publish by digest, and deploy from a protected environment. |
| [Desktop action](../apps/desktop/src/main/service.ts) | Keep desktop local during the browser pilot. A later desktop client can reuse the versioned endpoint after it can verify the same account and display the share preview. |
| [Hosted browser tests](../site/test/hosted-coach-browser.mjs), [billing tests](../tests/test_billing_store.py), and [Edge tests](../supabase/functions/coach/handler_test.ts) | Add turn-specific browser, database and Edge test files beside these suites. Add runtime tests under the proposed service. Use the local exercise as a reference for cancellation and invalid sessions. |

## Identities and credentials

**People.** The specification and local tests require no AWS credentials. For sandbox discovery, an administrator assigns a read-only AWS IAM Identity Center permission set. The maintainer signs in locally through AWS CLI v2. Supply the local profile name, sandbox account ID, target Region, and expected role. Initial setup also needs the Identity Center start or issuer URL and its Region. The Identity Center Region can differ from the deployment Region. [AWS CLI sign-in](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html)

```sh
aws configure sso --profile workbench-sandbox
aws sso login --profile workbench-sandbox
aws sts get-caller-identity --profile workbench-sandbox
```

The administrator can assign a separate deploy role after approving the sandbox stack, model, and spend limit. Offer the session through a named profile in the execution environment. Keep AWS passwords, MFA codes, access keys, and session tokens out of chat, repository files, and screenshots.

**Continuous delivery.** Use GitHub Actions OpenID Connect (OIDC) for short-lived AWS credentials. Restrict the role trust to the repository’s protected `agentcore-pilot` environment and the AWS STS audience. Restrict that environment to approved deployment branches. Grant `id-token: write` to the deployment job. Give the deployer access to the named stack and image repository. Restrict `iam:PassRole` to reviewed roles and intended services. Put stack provisioning permissions on a dedicated CloudFormation execution role. Scope creation, update, and removal to the pilot resources. Reserve IAM trust and permission-boundary changes for the bootstrap administrator. [GitHub OIDC for AWS](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) · [CloudFormation service roles](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-iam-servicerole.html)

**Edge to AWS.** The Edge Function authenticates the human through Supabase. Separately, Cognito authenticates the Edge Function as a machine. Use one confidential app client and the custom scope `workbench/coach.invoke`. The Edge exchanges its client credential for a short-lived access token over HTTPS. Cache the token only until shortly before expiry. The Edge sends the machine token to AgentCore with the server-generated runtime session ID. The runtime receives the validated turn payload and has no database credentials. The account binding stays in the admission table. [Cognito machine authorization](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-define-resource-servers.html) · [Token exchange](https://docs.aws.amazon.com/cognito/latest/developerguide/token-endpoint.html)

Configure the runtime’s JWT authorizer with the exact pool discovery URL, the permitted `client_id`, and the custom scope. Require `token_use=access`. Cognito access tokens identify the machine through `client_id`. Configure an audience check only if the issued access token contains the intended `aud`. Verify the signed token, expiry, issuer, and actual claims in staging. Do not forward candidate bearer tokens, user IDs from browser fields, or the machine token to a model. [Cognito token claims](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-access-token.html) · [AgentCore inbound authorization](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-oauth.html)

**Machine secret lifecycle.** A sandbox administrator creates the confidential client. An authorized operator installs its long-lived client secret directly into the pilot Edge Function’s secret store. Use a private operator session and suppress shell, build, and deployment output containing that value. Publish only client IDs and endpoint identifiers in configuration. Allocate a separate client for each environment. For rotation, authorize the replacement client, switch the Edge secret, run a test turn, then remove the old client from the authorizer. Delete the retired client after testing. Confirm its unexpired token cannot invoke the runtime once its client ID leaves the allowlist. An exposed machine credential can bypass the Edge admission layer. Revoke that client and disable the pilot immediately.

**Runtime execution.** The managed runtime assumes a dedicated IAM role. Grant registry pull, scoped log delivery, and only the chosen model’s inference action when model selection is enabled. Verify required platform permissions against AWS’s current service-role reference. Restrict role trust by service principal, source account, and runtime resource where supported. Pin one supported model in one approved Region. Check model access, terms and any inference profile before enabling inference. Cross-Region inference needs explicit approval for every destination. [Runtime permissions](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-permissions.html) · [Model access](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html)

## Verification and rollout

1. **Prove the graph locally.** Replay the example with expected `7` and reported `3`. Verify one allowed prediction, zero submissions, and zero changes to scores or hint counts. Test an old draft and a delayed result. Verify both paths offer a new run.
2. **Prove account and quota isolation.** Send two concurrent identical requests. Expect one reservation, one runtime call and one saved result. Change the payload under the same ID and expect `409`. Read or cancel another account’s turn and expect `404`. Use an expired session, inactive plan, exhausted cap, or denied share. Expect zero runtime calls.
3. **Prove the runtime boundary in a sandbox.** Test direct calls with a candidate token, an expired machine token, the wrong client, and the wrong scope. Expect `401` or `403` before application work. Then submit through the Edge. Verify one authorized invocation, matching turn metadata, and rejection of unknown response IDs.
4. **Prove recovery.** Close and reopen after sharing. Verify one pending prompt for the original account and revision. Race cancellation with completion, sign out during a call, and terminate a worker after dispatch. Confirm correct terminal states, no second charge, and no late prompt in another draft.
5. **Measure the pilot.** Record opaque turn ID, decision, status, elapsed time, model calls, tokens, and estimated cost. Set log retention and per-user and global caps before admitting traffic. Disable content capture in model invocation logs and tracing exporters. Inspect a synthetic trace for drafts, output values, predictions, and credentials.
   Compare against the local authored question on the same held-out examples. Have reviewers check factual accuracy and solution disclosure. Measure unaided explanations on a second example.
6. **Release or roll back.** Test synthetic entitlements in an isolated staging database. Keep the production entitlement check active. Start the pilot with an explicit account allowlist. Keep general production traffic disabled. Budget alerts notify operators and can lag spend. Enforce turn and token caps in code. Disable the pilot flag to stop new dispatches. Drain active turns, then roll back the runtime endpoint or remove pilot resources. Preserve existing practice records. Expire pilot receipts under their retention policy.

Before a cloud trial, the maintainer selects a sandbox account, Region, allowed model, maximum spend, and operational owner. Begin with the model disabled. Add managed memory or a long-running state machine only after a measured use case requires it.
