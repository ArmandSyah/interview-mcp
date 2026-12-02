# What runs Interview Workbench

Source layout checked on December 2, 2026. Browser practice runs on the user's device. The desktop app starts a local Python process. Neither needs a cloud account. The two apps have different editors, storage, and code runners.

| User action | What runs | Where the work goes |
| --- | --- | --- |
| Open public practice | GitHub Pages serves HTML, CSS, JavaScript, questions, diagrams, and runtime files. | The browser stores drafts, results, and design checkpoints in local storage for that origin. |
| Run a browser example | Python uses Pyodide. JavaScript runs in a browser worker. The TypeScript compiler converts TypeScript to JavaScript before execution. | These three languages run on the device. For C++, C#, Go, Java, and Rust, the browser asks before sending the draft and example inputs to Wandbox. |
| Ask the browser coach about a failed example | JavaScript selects a question from the test result, records a prediction, and asks the learner to trace it. | The decision and prediction stay in the browser. ChatGPT and Claude links let the learner copy an excerpt into their own chat. |
| Open the installed desktop app | Electron starts the React interface and a packaged Python server. They use the Model Context Protocol (MCP) over a local process pipe. | SQLite stores attempts and grades. Local workspace files keep drafts and interface state. Monaco provides the desktop editor. Excalidraw provides the desktop whiteboard. |
| Grade a desktop answer | The Windows preview at `07fb0e3` runs Python through Wasmtime, a WebAssembly runtime. Other languages use Piston with Docker. | Grading runs on the user's computer in the default setup. The published Linux and Mac previews at `e9f2c5f` also use Piston for Python. |
| Use a model in the desktop coach | The desktop app controls tool calls. It can use an installed Ollama model or a configured Anthropic API account. | Ollama uses the local service. With the Claude API, the selected provider receives the message and relevant practice context. Built-in hints work without either provider. |

Some browsers also expose an on-device language model. The optional follow-up chat checks for that model. The failed-example flow works on devices without it. [Browser follow-up implementation](https://armandsyah.github.io/interview-mcp/practice/conversation.mjs)

The desktop keeps submitted grades separate from browser examples. A database backup and a browser draft belong to different stores. Downloading a desktop update does not move a browser draft into the app. [Desktop storage](../apps/desktop/README.md#local-storage-and-backups) · [Browser runner](../site/practice/runner/README.md) · [Current downloads](https://armandsyah.github.io/interview-mcp/#downloads)

## Supabase, Strands, and AWS

| Component | Its current role | Evidence |
| --- | --- | --- |
| Supabase | Auth identifies the candidate. Postgres stores shared interview history, grading jobs, and completed results. Two Edge Functions handle online interviews and code runs. The operator enables this separately when building the clients. | [Deployment](design-and-coaching/deployment.md) · [Interview service](../supabase/functions/interview-session/README.md) · [Python judge](../services/code_judge/README.md) |
| Paddle | A private website tested checkout, subscriptions, and cancellation in Paddle's sandbox. Public practice has no paid checkout. | [Recorded sandbox payment](deployments/2026-11-06-billing.md) |
| Hosted OpenAI coach | The repository contains a Supabase `coach` function that calls the OpenAI Responses API. This is a separate integration from the desktop Claude API and the browser's copy-to-chat links. Public practice has this feature disabled. | [Function source](../supabase/functions/coach/index.ts) · [Provider call](../supabase/functions/coach/provider.ts) |
| Strands | The optional Python lab uses Strands to coordinate an Ollama model and MCP tool calls. It has its own installation, tests, and lockfile. The public browser and desktop use their own coaching code. | [Lab](../experiments/strands-coach/README.md) · [Desktop coach](../apps/desktop/src/main/agent.ts) · [Published browser coach](https://armandsyah.github.io/interview-mcp/practice/coaching-flow.mjs) |
| Amazon Bedrock AgentCore | The optional hosted service selects a follow-up for one explicitly shared failed example. Operators deploy it separately. Local practice uses the shared coaching workflow. | [Hosted service and deployment](../services/coach_flow/README.md) · [Pilot template](../infra/agentcore/pilot.yaml) · [Local experiment](../experiments/strands-coach/AGENTCORE.md) |
| Self-hosted MCP | A separate Docker image serves MCP over HTTP. Operators can configure an endpoint in desktop settings. Building an image does not establish that a server is running. | [Container definition](../Dockerfile) · [MCP setup](mcp-server.md) |

The public browser coach needs neither Strands nor a model. For example, it can ask which adjacent pair the learner missed in *Maximum Sum of Consecutive Readings*. It selects that question from the failed example and the saved run. The separate Strands lab can ask a model for a hint. [Browser decision](https://armandsyah.github.io/interview-mcp/practice/coaching-flow.mjs) · [Lab entry point](../experiments/strands-coach/coach.py)

## Source directories

| Change | Start here |
| --- | --- |
| Run or change the interview server | `server/` owns MCP tools, sessions, grading and catalogs. Run `uv run python -m server.main` from the repository root. |
| Edit a public question | `problems/examples/` and `problems/catalog/` contain coding questions. `server/design/` owns system design questions and review criteria. |
| Change how the coach responds to a result | `shared/coaching/harness.ts` selects the next step for both apps. `site/practice/` and `apps/desktop/src/` connect the step to each app's saved attempts. |
| Change a cloud integration | `supabase/functions/` checks account requests. `services/coach_flow/` contains the deployable AWS runtime. `infra/agentcore/` defines its AWS resources. |
| Try a model or platform in isolation | `experiments/strands-coach/` has its own dependencies. The website and desktop builds use their own lockfiles. |

For the development plan and the earlier launch study, see the [December roadmap](../reports/interview-workbench-product-roadmap-2026-12-01.md) and [November launch plan](../reports/interview-workbench-next-steps-2026-11-30.md).

## Cleanup order

1. Keep the browser and desktop paths in the release tests. Both store real user work.
2. Keep the Strands and AgentCore experiments together under `experiments/`. Their separate dependency file lets developers install the lab independently.
3. Before retiring the hosted preview, identify any operator or desktop client that still uses it. Check data retention and billing history with its owner.
4. Keep hosted chat behind its existing configuration switch until a provider and account flow have been selected. Public practice can ship independently.

GitHub Actions builds and tests the software. GitHub Pages serves the browser site. GitHub Releases distributes installers. These roles are separate from hosting an MCP server or paying for model inference. [Public practice](https://armandsyah.github.io/interview-mcp/practice/) · [Desktop releases](https://github.com/ArmandSyah/interview-mcp/releases)
