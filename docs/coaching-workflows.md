# Build a coach that can follow an interview attempt

A candidate asks, “Why did my code return 3?” The coach needs three facts before it can help. Which example ran? What result did the runner record? Has the candidate edited the draft since that run?

Both apps can guide a failed test locally. The coach asks for a prediction about one case and saves it with that run. After the next run, it checks how that same case performed. [Current coaching options](coaching-agent-options.md)

## Follow one turn in Workbench today

A **turn** starts when the candidate asks for help. A **tool** is a function the application permits the coach to request. The interview server exposes tools through the Model Context Protocol (MCP). The desktop app starts that server when it opens. The model can request an action. Workbench decides whether to run it.

| Entry point | What happens during a turn |
| --- | --- |
| Desktop chat | Workbench captures the coding attempt and draft, or a saved design checkpoint. The model can request tools. Code limits a turn to six model rounds, ten tool calls, and one hint request. Submission requires candidate approval. [Agent loop](../apps/desktop/src/main/agent.ts) · [Tool dispatch](../apps/desktop/src/main/service.ts) |
| Desktop **Trace failed case** | The coach panel shows one question about the failed case. Save your answer and run the tests after you edit the code. The panel reports whether that case now passes. This works offline. |
| Desktop **Discuss failed case** | Workbench checks whether the last test result still applies to the draft. A separate model call receives that evidence and can ask about an intermediate step. This call has no tools. [Evidence selection](../apps/desktop/src/main/service.ts) · [Failed-case request](../apps/desktop/src/shared/coach.ts) |
| Browser | **Discuss failed example** saves a local prediction for the current run. Authored hints work without a model. A compatible browser can offer an on-device conversation. The optional hosted coach checks the account, subscription, and daily limits before one model call. The public site has hosted coaching disabled. [Browser conversation](../site/practice/conversation.mjs) · [Hosted request handler](../supabase/functions/coach/handler.ts) |
| Local Strands lab | Strands is a library that runs a model and dispatches its tool requests. This lab reads practice context and can publish one hint. It permits four model calls and four admitted tool calls per turn. [Lab and commands](../experiments/strands-coach/README.md) |

A conversation can refer to several turns. A coding attempt can exist without a conversation. A design checkpoint records the board at one moment. A workflow checkpoint records where the coach should resume. They serve different purposes even when the same turn refers to both.

## Replay a local coaching turn

From the repository root, run this example with Node.js 24.

```sh
node --test --test-name-pattern="expected 7, returned 3" site/test/coaching-flow.test.mjs
```

The test reads the published question. It supplies a run that returned `3` for readings `[2, -1, 4, 3]` and a window of size `2`. The expected return is `7`. The graph asks “Which adjacent pair did your loop inspect last?” An answer such as “−1 and 4” leads to a comparison with the input. The coach cannot observe the loop's intermediate values.

**Try it in the browser.** Open **Maximum Sum of Consecutive Readings**. Run the example with a draft that returns `3`. Select **Discuss failed example**, enter a prediction, and close the page. Reopen the same question and language, then select **Discuss failed example** again. Select **Save prediction** to see the next step.

The app captures the attempt, language, question, and draft revision before each run. When the run finishes, `coachingStep` checks that binding and compares the saved input and expected value with the public example. A valid failure selects one question. A saved answer selects a follow-up. A pass selects the existing authored follow-up. A missing or stale result offers a run of the current draft.

An edit creates a new revision, even if the candidate changes the code back. A new completed run replaces the evidence for the previous discussion. Earlier drafts retain their text, hints, chat, and results. They need a fresh run before the coach can use a result with no recorded revision.

**Try it on desktop.** Run the tests and select **Trace failed case**. In the coach panel, enter a prediction and select **Save prediction**. Edit the draft, then run the tests. The coach compares the case index, input, and expected output before it reports the new result. A changed case starts a new trace. Opening a different attempt shows that attempt’s predictions.

For a wrong boolean result, the coach asks which condition supports the expected answer. For an array, it can identify a length difference or the first unequal entry. For numbers, it distinguishes a one-unit difference from a larger discrepancy. When the result lacks comparable values, it asks which intermediate value to check.

Both clients call the same decision function. The browser checks its public example list. Desktop checks the grader’s report against the saved attempt and tested revision. Both clients keep the latest saved prediction in the attempt. Optional model conversations can use the current coaching step. [Shared decision function](../shared/coaching/harness.ts) · [Browser adapter](../site/practice/coaching-flow.mjs) · [Desktop adapter](../apps/desktop/src/shared/coach.ts)

## Draw one coaching turn as a DAG

A **directed acyclic graph** (DAG) contains steps and arrows. An arrow shows a dependency or a choice. Following the arrows never takes you back to an earlier step. The two reads below can run independently. Their results must belong to the same attempt and draft revision.

This diagram shows the local coaching decision. The optional hosted flow asks for consent before it sends a public example reference. A draft revision identifies the saved code the runner used. The candidate can edit the draft at any time.

```mermaid
flowchart TD
    A[Candidate selects Discuss failed case] --> B[Capture attempt, language, and draft revision]
    B --> C[Read result and tested revision]
    B --> D[Read hint history and sharing choice]
    C --> E{Result matches this revision?}
    D --> E
    E -->|No result or stale result| F[Offer to run the current draft]
    E -->|Yes| G{What did the runner report?}
    G -->|Wrong answer| H[Show observed values and ask for one prediction]
    G -->|Execution error| I[Ask which operation failed]
    G -->|Passed| J[Ask for a boundary case]
    H --> K[Save the question and wait for the candidate]
    I --> K
    J --> K
```

**Try the wrong-answer branch.** Use readings `[2, -1, 4, 3]` and a window of size `2`. The three sums are `1`, `3`, and `7`. The expected result is `7`. Suppose a test run records `3`. That value alone cannot identify the defect. [Published exercise](../problems/catalog/0002-peak-signal-window.json)

The coach could ask, “Your code returned 3. Which pair did your loop inspect last?” Suppose the candidate answers, “It stopped at −1 and 4.” The next question could be, “Which pair follows that one in the input?” If the candidate edits their loop first, offer to run the new draft. The old result describes the previous revision.

**The learning loop spans turns.** The first turn ends after the app saves the question. An answer, a new run, or a request for another hint starts the next turn. A candidate can also stop. Closing the app should preserve the pending question without keeping a model running.

**Apply the same idea to design.** Save a checkpoint for the API rate limiter. Reveal the next scenario. Two servers receive requests when a customer has one request left. Ask where the design decides which request to admit. Attach the explanation to that checkpoint.

Later board edits belong to a new version. [Existing system design question](https://armandsyah.github.io/interview-mcp/practice/design/#design-request-admission)

## Make a turn safe to resume

The following rules belong to the proposed feature. Existing attempts can start a first coaching turn without a pending question. Their drafts, scores, and hint history remain valid.

| Situation | Workbench action | Observable result |
| --- | --- | --- |
| Candidate asks for help | Give the turn an ID. Bind it to the authenticated owner or local workspace, attempt, language, and revision. | The model receives only the evidence selected for this turn. For a hosted turn, the server verifies ownership before any tool read. |
| Candidate reopens the app | Load the pending question and compare its revision with the current draft. | An unchanged draft restores the question. An edited draft offers a fresh run. |
| Client repeats a request | Use the same turn ID for retries. Store the question and its hint event together if a hint was due. | The candidate sees one question. The hint count advances at most once. |
| Evidence is absent or remote sharing is off | Offer a local question or an authored hint. Let the candidate choose whether to run or share. | No remote model receives the draft. Opening the coach never submits code. |
| Candidate cancels or changes attempts | Cancel outstanding work. Check the turn ID and revision before displaying a late result. | The other attempt stays untouched. No late message appears in it. |

Use an authored question first. If a model later rephrases it, give the model one attempt and validate its output. Fall back to the authored question on failure. A service retry belongs outside the diagram and needs its own limit. Repeated requests can otherwise spend money or advance hint depth twice. [LangGraph interrupt and replay behavior](https://docs.langchain.com/oss/python/langgraph/interrupts)

## How the AWS pilot works

Amazon Bedrock AgentCore provides services for running agents. A **model** produces text or requests a tool. A **framework**, such as Strands, decides how to pass results back to the model. A **runtime** hosts the program. The Workbench pilot runs one scoped question on AgentCore Runtime. The browser can use it when an operator configures the Edge function and enables hosted examples. [Pilot deployment and smoke test](../services/coach_flow/README.md) AWS also offers a managed harness that runs a configured Strands loop. [Runtime and harness](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/harness-vs-runtime.html)

| AgentCore capability | How it would apply to one hosted turn |
| --- | --- |
| Runtime | A server accepts an authenticated request and invokes the coach in an isolated session. Save the pending question in durable storage before returning. A runtime session can end while the candidate is away. [Runtime sessions](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-sessions.html) |
| Gateway and Identity | Gateway exposes selected tools through MCP. Identity helps authenticate callers and obtains credentials for downstream services. An attempt ID from a client still needs an ownership check. Start with a read-only result lookup. [Gateway](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/gateway.html) · [Identity](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/identity.html) |
| Memory | Short-term events can supply conversation context. Longer-term memory can retain a preference across sessions if the candidate opts in. Keep scores, exact revisions, consent, and hint counts in Workbench’s own records. [Memory](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory.html) |
| Observability and Evaluations | A trace follows one request. A span records one operation, such as a result lookup. An evaluator can check tool order or count. A human reviewer can judge whether the question revealed the answer. [Tracing](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/observability-telemetry.html) · [Evaluation methods](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/evaluations-types.html) |

A hosted runtime cannot read a laptop’s local interview server by itself. For a hosted pilot, send a candidate-approved excerpt or read an authorized hosted record. Label client-supplied results as reported evidence. Keep grading tied to the trusted runner. Record timings, tool names, and outcome codes without putting drafts or credentials in traces.

The existing hosted allowance counts requests. A single request with several model calls can cost more than a single-call request. For a pilot, cap calls and tokens per turn. Measure model use, runtime, storage, evaluations, and logs per useful hint. Check regional availability and pricing before deploying. [AgentCore pricing](https://aws.amazon.com/bedrock/agentcore/pricing/)

## Compare the alternatives by the job you need done

| Option | Who controls the next step? | A reason to try it |
| --- | --- | --- |
| Local application code | Workbench selects each branch and stores the pending question. | Start here for the failed-case experiment. Reuse the existing test evidence and keep practice available offline. [Desktop service](../apps/desktop/src/main/service.ts) |
| LangGraph | Your graph selects the next node. A checkpointer saves its state under a thread ID. A durable store lets a later process resume it. | Try it when several paths must pause for candidate input. A resumed node can run again. Make any preceding write safe to repeat. [Workflow examples](https://docs.langchain.com/oss/python/langgraph/workflows-agents) · [Interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts) |
| AWS Step Functions Standard | A managed state machine calls tasks. A Choice selects a route. A Parallel state waits for its branches. Standard workflows support callback tokens for external decisions. | Try it for a hosted mock that pauses overnight. Keep the callback token on the server. Authenticate the candidate when they resume. Express workflows omit this callback pattern. [State machines](https://docs.aws.amazon.com/step-functions/latest/dg/concepts-statemachines.html) · [Integration patterns](https://docs.aws.amazon.com/step-functions/latest/dg/connect-to-resource.html) |
| Google Agent Runtime | Google hosts agent code on Gemini Enterprise Agent Platform. Older material calls the service Vertex AI Agent Engine. Sessions hold conversation history. Memory Bank can retain information across sessions. | Try the Agent Development Kit when the team already runs its application on Google Cloud. Compare its session history with your saved attempt after a restart. [Runtime](https://docs.cloud.google.com/gemini-enterprise-agent-platform/build/runtime) · [Google quickstart](https://docs.cloud.google.com/gemini-enterprise-agent-platform/build/runtime/quickstart-adk) |
| Microsoft Foundry Agent Service | Foundry runs a configured prompt agent or hosts custom agent code. A hosted agent can enforce Workbench’s hint rules. Microsoft Entra supplies identity controls. | Try it when the organization already uses Azure identity. Check that one signed-in candidate can read only their own result. [Agent Service](https://learn.microsoft.com/en-us/azure/foundry/agents/overview) · [Microsoft quickstarts](https://learn.microsoft.com/en-us/azure/foundry/quickstarts/quickstarts) |

A graph library and a hosting service can work together. For example, Workbench could run a LangGraph program on AgentCore Runtime. Add a managed workflow service only when a specific job needs durable coordination between services.

## Learn it locally, then decide what to build

**1. Read an actual tool call.** Open the local lab and find `read_context` and `publish_hint`. Trace how the app supplies the attempt identifier. Check what happens if the model requests a second hint. [Strands lab](../experiments/strands-coach/README.md)

**2. Run the local contract tests.** Use a POSIX shell, Python 3.12, and `uv`. Start at the repository root. These tests use scripted replies. The last command also starts the real local interview server for disposable practice records.

```sh
uv sync --frozen --dev --python 3.12
cd experiments/strands-coach
uv sync --locked --extra agentcore --python 3.12
INTERVIEW_SERVER_PYTHON="$(pwd)/../../.venv/bin/python" uv run --locked --extra agentcore python -m pytest -q
```

Inspect the wrong-session test. It expects HTTP 403 and checks that the agent never starts. The local adapter also tests cancellation. The bearer token in this exercise belongs to the local lab. [Local AgentCore exercise](../experiments/strands-coach/AGENTCORE.md) · [Contract tests](../experiments/strands-coach/tests/test_agentcore_local.py)

**3. Compare teaching quality.** Replay the same saved cases through today’s shortcut and the proposed graph. Include a wrong answer, stale result, runtime error, passing case, canceled turn, and duplicate request. Use the same model for both paths if inference is enabled.

| Question | How to check |
| --- | --- |
| Did the coach use valid evidence? | Compare every quoted value with the captured result. Require zero diagnoses from stale results and zero reads across owners. |
| Did the hint preserve the exercise? | Hide the implementation name. Ask two reviewers to mark each reply for factual accuracy, one useful next question, and solution disclosure. Record disagreements. |
| Could the candidate explain the next step? | Ask for a prediction before showing another hint. Count correct explanations among candidates who answer. Count unanswered questions separately. |
| Did the change justify its cost? | Compare time to first useful question, model calls, and cost per useful turn. Track voluntary retries separately from example passes. |

Scripted tests establish workflow behavior. A human review and a pilot provide evidence about learning. The existing hint fixtures offer starting cases for the comparison. [Hint evaluation tests](../tests/test_golden.py)

A randomized study of Tutor CoPilot found that students with assisted math tutors passed an end-of-session assessment more often. The pass rate rose from 62% to 66%. Workbench can test a related question with interview candidates. After one guided example, can they explain a different example without assistance? [Tutor CoPilot study, Table 1](https://scale.stanford.edu/sites/default/files/ai24_1054_v2.pdf)

**4. Explore one hosted option.** For AWS, follow the AgentCore tutorial through tracing and resource removal. Its local development example can still call a billable Bedrock model. To study an overnight approval separately, build a small state machine in Workflow Studio. Compare its saved execution history with the local turn record. [AWS AgentCore tutorial](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/agentcore-cli-get-started.html) · [Step Functions tutorial](https://docs.aws.amazon.com/step-functions/latest/dg/getting-started.html)

**First experiment.** Save one pending prediction for **Discuss failed case**. Restore it only for the same attempt and draft revision. Ask the candidate to explain an unseen example without help. Compare the result with the current coach before adding cloud hosting.

The pilot specification maps this workflow to files, AWS roles, a turn API, and release tests. [AgentCore implementation specification](agentcore-implementation-spec.md)

Platform references checked on 1 December 2026.


## Run the coaching checks locally

The manual checks follow a failed case through a saved prediction, a restart or reload, an edit, and a second run. Each check compares the original case with its new result.

- **Website.** Build the site and serve `site/dist` on loopback port 4173. In `site/`, run `npm run test:coach`. Use `PRACTICE_QA_URL` for another practice URL.
- **Desktop.** Build a package with its Python runtime. Set `INTERVIEW_DESKTOP_EXECUTABLE` to the packaged executable. In `apps/desktop/`, run `npm run test:coach`.
- **Hosted example.** The manual cloud test uses a local HTTP service and synthetic account data. See the setup and the separate live AWS smoke command in the [hosted coaching guide](../services/coach_flow/README.md).
