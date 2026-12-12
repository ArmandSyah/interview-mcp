# Interview Workbench

Practice a coding interview in your browser, or sketch a system design and explain a tradeoff. You can close the tab and return to your draft in the same browser profile.

**[Open the question library](https://armandsyah.github.io/interview-mcp/practice/)** · [Download the desktop app](https://armandsyah.github.io/interview-mcp/#download)

On Windows, extract the ZIP, run the installer, and open a Python question. Select **Run tests** to grade your code offline on the first launch. [Windows preview and checksums](https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-windows-preview.07fb0e3)

## Try a first session

**Coding.** Open *Merge Nearby Delivery Holds*. Two delivery holds have a gap between them. Read the worked example to see when they belong in one cluster. Edit the starter, select **Run examples**, and compare your output with the expected result. Open **Practice coach** for a hint.

**System design.** Open *Design a URL Shortener*. Sketch how a request reaches its destination. Record one decision about redirects, then save a checkpoint. You can return to the diagram and read your reasoning. [Open the design studio](https://armandsyah.github.io/interview-mcp/practice/design/)

This revision contains 380 coding questions with 830 worked examples and 139 system design questions. The public site serves the catalog from its deployed revision. Every system design question has a six-step guided interview. You can compare your reasoning with an authored example and test a prediction about the design. The browser saves a separate draft for each coding question and language. Clearing site data removes your browser drafts. Use **Save file** to keep a copy of your code. [Browse questions](https://armandsyah.github.io/interview-mcp/practice/)

## Watch a demo

Select a picture to open its captioned GIF. Each recording uses the browser app and a fresh workspace. For pause and replay controls, open the [demo player](https://armandsyah.github.io/interview-mcp/demos/).

### Find a missed reading

[![The Python example expects 7. The draft returns 3.](docs/media/coding-example.png)](docs/media/coding-example.gif)

Two of the three Python examples pass. Open the coach and predict which pair the loop checked last. The final pair adds up to 7. Fix the loop, run all three examples, then reopen the saved draft. [Watch the 87-second coding GIF](docs/media/coding-example.gif) · [Try Maximum Sum of Consecutive Readings](https://armandsyah.github.io/interview-mcp/practice/#0002-peak-signal-window/python)

### Save a design checkpoint

[![Diagram and design notes in the browser design studio.](docs/media/design-checkpoint.png)](docs/media/design-checkpoint.gif)

Connect the redirect service to its database. Record when a cache could serve an old destination. Save the diagram and note, then open a copy of the checkpoint. [Watch the 59-second design GIF](docs/media/design-checkpoint.gif) · [Try the URL shortener exercise](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases)

## Browser or desktop?

The table describes the browser and the desktop build with offline Python. The Linux and Mac previews from build `e9f2c5f` use Docker for code execution. Check the setup instructions beside your platform’s download. [Desktop downloads](https://armandsyah.github.io/interview-mcp/#downloads)

| | Browser | Desktop |
| --- | --- | --- |
| Get started | Open a coding or system design question. Public practice works without an account. | Download the app for Windows x64, Linux x64, Apple silicon, or Intel Mac. |
| Run code | All eight languages require sign-in and an isolated server. Each run asks permission to send your draft. You can still edit and save when the server is unavailable. | Run graded Python tests offline after installation. Other languages use the local Docker sandbox. |
| Save practice | This browser profile keeps drafts, example results, design notes, and checkpoints. | The local workspace keeps attempts, drawings, checkpoints, and reflections across restarts. |
| Get a hint | Use the built-in prompts. You can copy a selected excerpt to your own ChatGPT or Claude chat. | Use curated hints, an installed Ollama model, or your Claude API account. |

Passing a browser example confirms the result for that input. A desktop submission uses the question’s graded cases. See the [browser guide](docs/browser-practice.md), [desktop guide](apps/desktop/README.md), and [sandbox requirements](apps/desktop/README.md#enable-code-execution).

The website and desktop app can share an online interview through Supabase. After sign-in, candidates can submit in any language the worker reports as available. They can resume the interview on either device. See [setup and verification](docs/design-and-coaching/deployment.md).

See [what runs Interview Workbench](docs/runtime-stack.md) for the public site, desktop app, optional cloud services, and coaching experiments.

## How the coach works

The website and desktop app use [one LangGraph workflow](shared/coaching/README.md) for coding and system design.
It selects a follow-up from the current test result or design answer. Built-in questions work without a model.

The app starts its built-in interview server when you open it. The server loads the catalog, keeps attempts, and supplies hints. It gives the coach access to these tools through the Model Context Protocol (MCP).

In a new workspace, the app looks for a running Ollama installation with a model that supports tool calls. If it finds one, it selects that model. Otherwise, you can use the built-in hints immediately. The app remembers the provider you choose, including **Off**. Open **Settings → AI coach** to change it.

When you ask for help, the coach can request a hint for your saved draft or read a design checkpoint. You control edits and submissions. With the Claude API, the provider receives the message and relevant practice text. The separate ChatGPT and Claude links let you review and copy an excerpt into your own chat.

The [scripted desktop demo](docs/media/agent-workflow.gif) shows a model requesting a real hint tool. A local script supplies the sample model response. The [coach guide](apps/desktop/README.md#optional-ai-coach) explains provider setup, review scores, and tool permissions. To use the interview tools from VS Code, follow the [MCP client guide](docs/mcp-server.md#vs-code).

## Start locally

For a source build, install Git, Node.js 24, and uv. Use a graphical desktop. Then run the following commands.

```sh
git clone https://github.com/ArmandSyah/interview-mcp.git
cd interview-mcp
uv sync --frozen --dev --python 3.12
cd apps/desktop
npm ci
npm run install:electron
npm run dev
```

The packaged app includes Python and the interview server. Open a local Python question and click **Run tests**. To run other languages on desktop, follow the [sandbox setup](apps/desktop/README.md#enable-code-execution). For source and package tests, see the [desktop build guide](apps/desktop/README.md#build-and-check).

## Project guides

| For | Guide |
| --- | --- |
| Candidates and pilot testers | [Practice tasks and feedback](docs/tester-pilot.md) · [Windows installation](docs/windows-install.md) |
| Website contributors | [Build the site](site/README.md) · [Reproduce the demo recordings](docs/media/README.md) |
| Question authors | [Question wording and review](docs/content-authoring.md#question-language-review) |
| Developers | [Coaching workflows and agent platforms](docs/coaching-workflows.md) · [Coach tool requests](apps/desktop/src/main/agent.ts) · [Desktop permissions and saved state](apps/desktop/src/main/service.ts) · [Interview server](server/main.py) |
| Operators | [Hosting options](docs/cloud-hosting-options.md) · [Hosted preview](docs/supabase-hosting.md) · [Public release plan](docs/public-release-plan.md) · [Subscription options](docs/subscription-options.md) |

Public practice is available without a subscription. Billing and hosted coaching require separate deployment. The download page lists the build and signing details for each preview. [Downloads and release notes](https://armandsyah.github.io/interview-mcp/)

Interview Workbench uses the [Apache 2.0 license](LICENSE). Bundled dependencies include their notices.
