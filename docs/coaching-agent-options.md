# Coaching agent options

Follow one failed test through a coaching workflow, then compare local and hosted implementations. [Coaching workflows and agent platforms](coaching-workflows.md)

Start with Python Strands and local Ollama for hands-on agent development.
This path needs no AWS account and creates no cloud bill.
The [local Strands lab](../experiments/strands-coach/README.md) is available as a separate command-line example.
On first launch, the desktop app selects an installed local Ollama model if it supports chat and tool calls.
Otherwise, built-in hints remain available.

## Hosted practice coach

The optional Supabase `coach` function uses the operator's OpenAI API account.
It verifies the Supabase access token on every request. New turns also require an active subscription.
It reserves a plan review before it sends the question to OpenAI.
A provider failure returns one review to the original account and day. A second failure message cannot return another review.
If the server loses the response, the next plan check or reservation releases the review after the 40-second deadline.
An earlier receipt without a recorded charge date retains its original count.

Each provider attempt still counts toward the operator's account and global limits. These limits reset at midnight UTC.
The displayed allowance uses the smaller of the remaining plan reviews and remaining account attempts.
For example, with 20 reviews and a 30-attempt cap, a failed first request leaves 20 reviews and 29 attempts.
If the operator sets both limits to 20, the candidate can make 19 more attempts that day.
The global limit can stop all new requests earlier.
The database stores daily counts and one receipt per keyed request. Each receipt records the account, hashes, state and expiry times.
A completed receipt also holds the encrypted reply for replay. The database receives no questions, drafts, plaintext replies or turn keys.
The browser keeps the pending turn key with the local attempt. It clears that key after success or a confirmed terminal error.
Earlier chats remain readable on the device. Only recent messages from the same account enter new hosted requests.

Apply the usage and [chat receipt](../supabase/migrations/20261212141919_coach_chat_receipts.sql) migrations first.
Configure these server variables. Deploy the function before the updated website.

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | Operator's project API key. Keep it on the server. |
| `COACH_OPENAI_MODEL` | OpenAI model available to that project through the Responses API. |
| `COACH_DAILY_USER_CAP` | Maximum daily requests per subscribed account. Use a positive integer. |
| `COACH_DAILY_GLOBAL_CAP` | Maximum daily requests across all accounts. Use a positive integer. |
| `COACH_ALLOWED_ORIGINS` | Comma-separated HTTPS origins that can call the function from a browser. |

The function also needs the project's standard Supabase URL, anonymous key, and service-role key.
Only a confirmed, signed-in account with a current live entitlement can use the coach. Sandbox subscriptions do not qualify.
The site sends `POST /functions/v1/coach` with its publishable key and the user's bearer token.
The JSON body accepts a question and up to 12 messages with user or assistant roles.
The final message must come from the user. The function returns `{"reply": "..."}` on success.

The website includes the editor language in new requests. The draft and one public example require separate choices.
The browser shows the exact example before the candidate sends it. Editing the draft removes that choice until the next run.
The model receives the result as a candidate report. This action cannot change a grade.

| Optional field | Contents |
| --- | --- |
| `language` | One of `python`, `cpp`, `go`, `java`, `csharp`, `rust`, `javascript` or `typescript` |
| `draft` | The solution text. The website sends up to 8,000 characters. |
| `example.caseIndex` | The public example number minus one |
| `example.input`, `example.expected`, `example.actual` | Nonblank strings of up to 2,048 UTF-16 code units each. For an error, `actual` contains the error message. |
| `example.outcome` | One of `passed`, `wrong_answer` or `execution_error` |

If a request includes `example`, all five fields are required. Earlier requests can omit both `language` and `example`.

Each request accepts up to 32,768 UTF-8 bytes, including JSON syntax.
The question can contain up to 8,000 UTF-16 code units. The draft can contain up to 10,000.
Each message can contain up to 2,500. A new turn makes at most one provider call with up to 600 output tokens.
The server sends `store: false` to OpenAI and supplies no tools.
See the [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create).

An invalid session returns HTTP 401. An inactive plan returns 403. An oversized body returns 413.
An invalid message returns 400. A daily limit returns 429. A provider failure returns 502.
Missing configuration or an unavailable account service returns 503.

### Retry a hosted question

Generate a random 32-byte key for each new turn. Send it as 64 lowercase hexadecimal characters in the optional JSON field `turnId`.
Keep it out of logs. The function uses the key to encrypt the reply with AES-GCM.
It binds the reply to the verified account and the original request.
For an older client without a key, the function creates a private key for each request.
Each such request starts a separate turn. The client cannot replay it.

For a lost response, repeat the same request with the same key. A retry never calls the provider again.
When a previous site version saved a pending request, the website retries its original payload without adding the language.
After a reload, select the same sharing options to recover the same reply. Different content starts a new request.
An unfinished turn returns 409 with `turn_in_progress`. Changed content returns 409 with `turn_conflict`.
A failed provider call or a turn unfinished after 40 seconds returns 502 on retry.
A completed turn returns its reply for 24 hours from admission. After that, it returns 410.
The next receipt operation clears expired ciphertext. The account retains the hashes and state until account deletion to prevent duplicate charges.

## Local Strands lab

Strands supplies an agent loop, model interfaces, tools, and hooks.
AgentCore supplies optional AWS hosting and related services.
They can work together. Strands does not require AgentCore.
Python Strands supports Ollama. The current TypeScript provider list does not include a built-in Ollama provider.
See the [Strands provider list](https://strandsagents.com/docs/user-guide/sdk/model-providers/).

## Options

| Option | What it provides | Main cost or limit |
| --- | --- | --- |
| Python Strands with local Ollama | Agent-library practice on the user's computer | Local processor, memory, storage, and electricity. No cloud bill. |
| Strands on AgentCore microVM Runtime | Managed sessions, streaming, identity integration, and tracing | Runtime, model, storage, logs, and network charges. Requires AWS. |
| Strands on ordinary on-demand Lambda | A small endpoint for bounded coach requests | Invocation duration includes model waits. Streaming needs additional integration. |

The official Lambda example uses CDK and does not implement response streaming.
Ordinary Lambda functions have a maximum invocation timeout of 15 minutes.
The Lambda option here excludes provisioned concurrency and Managed Instances.
See the [Strands Lambda guide](https://strandsagents.com/docs/user-guide/sdk/deploy/deploy_to_aws_lambda/) and [Lambda timeout reference](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html).

## Existing behavior to preserve

The current contracts are in [agent.ts](../apps/desktop/src/main/agent.ts) and [service.ts](../apps/desktop/src/main/service.ts).
The Strands adapter must preserve these limits:

- At most six model rounds and ten tool calls per user turn.
- At most one hint request per turn, with progressive hint depth.
- Coding calls use the attempt and code captured by the app.
- Design calls use the immutable checkpoint captured for that turn.
- Submission requires explicit approval through the desktop.
- The design coach cannot edit the canvas, switch sessions, or finish practice.
- Cancellation must preserve drafts and release the active operation.
- Grading stays a separate, bounded request based on captured evidence.

Tool results and practice text remain untrusted data.
Enforce tool names, arguments, and budgets in code, not only in a system prompt.
Strands hooks can inspect and reject tool calls before execution.
See [hook events](https://strandsagents.com/docs/user-guide/sdk/agents/hooks-events/).

## Local prototype

The [lab README](../experiments/strands-coach/README.md) contains installation, demo, and test commands.
The experiment has its own dependency file and lock file, with Strands 1.64.0.
It requires Python 3.12 or later and does not change desktop dependencies.

Always supply an explicit `OllamaModel` with a loopback host and an installed model ID.
Bare `Agent()` defaults to Bedrock and requires AWS credentials.
Use a local model that supports tool calls.
See the [Ollama provider](https://strandsagents.com/docs/user-guide/sdk/model-providers/ollama/) and [Strands package](https://pypi.org/project/strands-agents/).

The lab connects to the existing local MCP process through standard input and output.
Its helper creates separate demo records. Server startup can seed or migrate the selected database.
The agent reads fixed practice identifiers and cannot choose an owner or another checkpoint.
Hosted HTTP transport and account authentication remain future work.
See [MCP transports](https://strandsagents.com/docs/user-guide/sdk/tools/mcp-transports/).

The model receives only `read_context` and `publish_hint` tools.
MCP calls read the problem description or the system design question and saved checkpoint.
The existing coding `get_hint` tool is excluded because it records events and can invoke another model.
Code limits each turn to four model calls, four admitted tool calls, and one published hint.
The lab does not replace the desktop coach. Execution, submission, and saved desktop practice keep their existing controls.

The optional [AgentCore exercise](../experiments/strands-coach/AGENTCORE.md) provides local HTTP routes through SDK 1.25.3.
It requires a local bearer credential and fixed session, retains the Strands limits, and verifies cancellation through the SDK worker.
This local credential does not verify a Supabase account. The exercise is not a deployable hosted service.

Before desktop integration, evaluate real local model behavior and preserve the existing service dispatcher.
That dispatcher must retain argument binding, approval, cancellation, and result validation.
See [Strands MCP integration](https://strandsagents.com/docs/user-guide/sdk/tools/mcp-tools/).

## Optional AWS deployment

The user has no AWS account. No AWS resource is necessary for the local milestone.
Create an AWS account only when a hosted trial is selected.
Choose a region and model after a small coaching evaluation.

```text
Desktop -> authenticated coach API -> Strands on AgentCore -> owned MCP tools
```

The API verifies the app account, subscription entitlement, and usage allowance before each invocation.
It binds each runtime session to one verified account.
A runtime session can contain several coach turns from that account.
An account can have several sessions, but cannot use another account's session.
The agent must not choose an owner ID or replace the captured practice identifiers.

AgentCore supports IAM request signing and custom JWT authentication.
Direct JWT access requires verified issuer, discovery, signing-key, and audience compatibility with the login provider.
Otherwise, a trusted backend can verify the app token and invoke AgentCore with its AWS role.
Do not put AWS credentials in the desktop.
See [AgentCore authentication](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-oauth.html).

Keep durable practice in the existing database.
Runtime isolation does not replace ownership checks or durable storage.
Set deliberate session limits and stop finished sessions through `StopRuntimeSession`.
Closing a client stream does not prove that remote execution stopped.
Verify cancellation at the runtime and model boundaries.
See [runtime sessions](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-sessions.html).

Start with Runtime alone. Add Gateway or managed memory only for a demonstrated requirement.
Use redacted tracing with a short retention period.
Do not log account tokens or complete private drafts.
Check installed versions and command help before deployment.
See [AgentCore deployment](https://strandsagents.com/docs/user-guide/sdk/deploy/deploy_to_bedrock_agentcore/).

## Cost assumptions

Prices below were checked on 5 November 2026. They are USD examples before credits and tax.

| AgentCore microVM resource | v1 | v2 consumption |
| --- | --- | --- |
| CPU per vCPU-hour | $0.0895 | $0.1276 |
| Memory per GB-hour | $0.00945 | $0.0169 |

CPU usage falls to zero during I/O waits. Memory can remain billable.
Runtime v2 reclaims idle memory after 120 seconds.
Model calls, storage, logs, and network charges are additional.
Avoid committed capacity or Instances for this early trial.
See [AgentCore pricing](https://aws.amazon.com/bedrock/agentcore/pricing/).

For illustration, assume 2,000 turns each consume two CPU-seconds and 140 billable GB-seconds, including initialization and retained memory.
AgentCore v2 compute would cost about $1.46 for that workload.
This is an assumed workload, not a measured forecast.

At one GB for 20 seconds per turn, ordinary Lambda compute and requests would cost about $0.67 before free allowances.
Its API, model, logging, and network costs are additional.
See [Lambda pricing](https://aws.amazon.com/lambda/pricing/).

Model cost depends on total input and output tokens across every model call in a turn.
Repeated history and tool results can increase input usage.
Measure token totals before choosing any included allowance for the $10 subscription.
See [Bedrock model pricing](https://aws.amazon.com/bedrock/pricing/).

## Verification milestones

1. Completed: 49 tests passed with Strands, the optional AgentCore SDK, scripted model responses, and real local MCP coding and design reads.
2. Completed: tests cover identifiers, local credentials, request validation, tool limits, hint publication, concurrency, timeout, and cancellation.
3. Evaluate a local model for useful hints, factual errors, and unwanted solution disclosure.
4. Integrate desktop events and verify existing approval and draft-preservation stories.
5. Prepare reviewed AWS infrastructure, usage caps, and cleanup commands before any hosted trial.
6. Verify live authentication, subscription checks, ownership, cancellation, and measured costs after deployment.

Ruff and lock checks passed. The lab has not been verified on Windows or with hosted account authentication.
No model inference ran during verification. No AWS resources were created, and no paid model calls were made.
