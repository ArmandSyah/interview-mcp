# What runs Interview Workbench

This guide describes the rollout branch on December 12. The website and desktop app share the Monaco editor and one LangGraph workflow.
You can browse Free questions, write drafts and use the built-in hints without an account.
Both clients require sign-in for hosted code execution.

The [earlier browser runner at 982dfa9](https://github.com/ArmandSyah/interview-mcp/blob/982dfa9/site/practice/runner/index.mjs) ran Python, JavaScript and TypeScript on the device.
It sent the other five languages to Wandbox. The rollout branch replaces both paths with the Workbench service.
An existing download or website can still run the earlier code. Check its build before you troubleshoot it.

## Where your work goes

| Action | What runs | What the app saves or sends |
| --- | --- | --- |
| Open the [website](../site/README.md) | A static host serves the library, editor and design tools. | The browser saves drafts, results and design checkpoints for this website address. [Transfer saved work](../site/README.md#move-saved-work) moves a copy between websites. |
| Open the [desktop app](../apps/desktop/README.md) | Electron starts the React interface and a Python server. The app uses the Model Context Protocol (MCP) to call the server over a local pipe. | The server stores attempts and grades in SQLite. Your workspace stores drafts and interface settings on this device. |
| Edit a solution | Both clients use the [shared editor](../shared/editor/solution.ts). | Each question and language has a separate draft. Switching languages restores the earlier draft. |
| Run a [browser example](../site/practice/runner/index.mjs) | After confirmation, the website sends your draft to [`/api/examples`](../site/functions/api/examples.js). The [example service](../services/code_judge/examples.py) runs each case in a separate virtual machine. | The service receives the question ID, language, code and any custom input. The browser shows practice results. This action does not submit a grade. |
| Run desktop tests | The current package includes a Python sandbox for offline practice. Source builds and other languages use a [local Piston installation](../apps/desktop/src/main/sandbox.ts). | Local practice uses this device. Offline mode allows editing, saving and export in every language. Only Python runs offline. |
| Start an [online interview](../shared/online-interview/panel.mjs) | Supabase Auth identifies the account. The [interview service](../supabase/functions/interview-session) records the answers you share. | Sign in with the same account on another device to resume. Signing in alone does not upload local drafts. |
| Submit online | The [submission route](../site/functions/api/code-runs.js) forwards the request to [code-runs](../supabase/functions/code-runs). A [worker](../services/code_judge/worker.py) takes the job from PostgreSQL and grades it. | The worker compares each guest result with the expected answer. The database records the grade against the submitted revision and clears the encrypted source when the job ends. |

GitHub Pages serves static files. Hosted execution also requires the [gateway and private runner](../site/staging/README.md#connect-the-judge).
If a runner is unavailable, you can still edit and export your solution. See [availability by language](coding-editor.md#runner-availability).

## How the coach responds

1. The client identifies the draft, test result or design answer for this turn.
2. The [shared workflow](../shared/coaching/README.md) selects a question about a specific result or decision.
3. If you request model help, the client sends the information you agreed to share to the selected model.
4. The [desktop adapter](../apps/desktop/src/main/agent.ts) checks tool requests. You must approve a submission before the tool runs.
5. The workflow checks the reply. The client saves it with the attempt.

The [browser adapter](../site/practice/conversation.mjs) can use a supported browser model or a configured hosted provider.
The desktop adapter can use Ollama or the Anthropic API. The authored questions work without a model.
The ChatGPT and Claude links let you copy an excerpt into a separate chat. Replies stay in that chat.

## Optional services and experiments

| Component | When the app uses it |
| --- | --- |
| [Supabase](design-and-coaching/deployment.md) | Shared interviews, accounts and grading use the configured project. [Hosted reviews](../supabase/functions/interview-session/review.ts) also use the shared graph. See the [deployment comparison](deployments/2026-12-12-staging-review.md) for the last project check. |
| [Paddle](deployments/2026-11-06-billing.md) | The sandbox simulates checkout and subscription changes. The [billing function](../supabase/functions/billing) updates account access. |
| [Hosted chat](../site/src/hosted-session.js) | The website can call [coach](../supabase/functions/coach) for model replies or [coach-turn](../supabase/functions/coach-turn) for shared examples. Each requires its own setting. Both default to off. |
| [Strands](../experiments/strands-coach/README.md) | This Python experiment runs separately. Neither client needs it. |
| [Amazon Bedrock AgentCore](../services/coach_flow/README.md) | The prototype selects a follow-up for a shared example. It requires a separate deployment. Neither client needs it for ordinary practice. |
| [Remote MCP server](mcp-server.md) | Desktop users can configure a remote endpoint instead of the local server. |

For the next release, see the [rollout plan](../reports/interview-workbench-shared-coach-spec-2026-12-03.md).
