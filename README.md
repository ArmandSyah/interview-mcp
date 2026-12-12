# Interview Workbench

Practice a coding interview in your browser, or sketch a system design and explain a tradeoff. You can close the tab and return to your draft in the same browser profile.

**[Open the question library](https://armandsyah.github.io/interview-mcp/practice/)** · [Download the desktop app](#desktop-downloads)

You can browse questions, write code, and save design work without an account. For offline Python grading, use the Windows or Linux preview.

## Try a first session

**Coding.** Open [Maximum Sum of Consecutive Readings](https://armandsyah.github.io/interview-mcp/practice/#0002-peak-signal-window/python). Which two adjacent readings in `[-4, -2, -7]` have the largest sum? Write your solution, then reopen the question to resume your draft. Open **Practice coach** for a hint.

**System design.** Open [Design a URL Shortener](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases). Sketch how a request reaches its destination. Record one decision about redirects, then save a checkpoint. You can return to the diagram and read your reasoning.

This revision contains 380 coding questions with 856 worked examples and 139 system design questions. The public site serves the catalog from its deployed revision. Every system design question has a six-step guided interview. You can compare your reasoning with an authored example and test a prediction about the design. The browser saves a separate draft for each coding question and language. Clearing site data removes your browser drafts. Use **Save file** to keep a copy of your code. [Browse questions](https://armandsyah.github.io/interview-mcp/practice/)

## Watch a demo

Select a picture to open its captioned GIF. Each recording uses the browser app and a fresh workspace. For pause and replay controls, open the [demo player](https://armandsyah.github.io/interview-mcp/demos/).

### Find a missed reading

[![The Python example expects 7. The draft returns 3.](docs/media/coding-example.png)](docs/media/coding-example.gif)

In the recording, two Python examples pass. The loop skips the final pair, so the draft returns 3 instead of 7. Watch the candidate fix the loop and reopen the saved draft. [Watch the 87-second coding GIF](docs/media/coding-example.gif) · [Try Maximum Sum of Consecutive Readings](https://armandsyah.github.io/interview-mcp/practice/#0002-peak-signal-window/python)

### Save a design checkpoint

[![Diagram and design notes in the browser design studio.](docs/media/design-checkpoint.png)](docs/media/design-checkpoint.gif)

Connect the redirect service to its database. Record when a cache could serve an old destination. Save the diagram and note, then open a copy of the checkpoint. [Watch the 59-second design GIF](docs/media/design-checkpoint.gif) · [Try the URL shortener exercise](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases)

## Desktop downloads

These previews have different question libraries and grading options. Compare your download’s SHA-256 checksum with the file for your platform.

| Platform | Download | Release notes and checksums |
| --- | --- | --- |
| Windows x64 | [ZIP installer](https://github.com/ArmandSyah/interview-mcp/releases/download/desktop-v0.2.0-online-preview.fa34425/interview-workbench-windows-preview.fa34425.zip) · [Installation guide](docs/windows-install.md) | [`fa34425`][preview] · [SHA-256][preview-sums] |
| Debian or Ubuntu x64 | [Debian package](https://github.com/ArmandSyah/interview-mcp/releases/download/desktop-v0.2.0-online-preview.fa34425/interview-workbench_0.2.0-online-preview.fa34425_amd64.deb) | [`fa34425`][preview] · [SHA-256][preview-sums] |
| macOS | [Apple silicon](https://github.com/ArmandSyah/interview-mcp/releases/download/desktop-v0.2.0-preview.e9f2c5f/Interview-Workbench-macOS-arm64.dmg) · [Intel](https://github.com/ArmandSyah/interview-mcp/releases/download/desktop-v0.2.0-preview.e9f2c5f/Interview-Workbench-macOS-x64.dmg) | [`e9f2c5f`][mac] · [SHA-256][mac-sums] |

[preview]: https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-online-preview.fa34425
[preview-sums]: https://github.com/ArmandSyah/interview-mcp/releases/download/desktop-v0.2.0-online-preview.fa34425/SHA256SUMS.txt
[mac]: https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-preview.e9f2c5f
[mac-sums]: https://github.com/ArmandSyah/interview-mcp/releases/download/desktop-v0.2.0-preview.e9f2c5f/SHA256SUMS.txt

**Windows and Linux.** These unsigned previews include 370 coding questions and 136 system design questions. Select Python and **Run tests** to grade offline. Hosted grading was unavailable at release. The [Windows installer check](https://github.com/ArmandSyah/interview-mcp/actions/runs/46889779694) passed. The separate [desktop test suite](https://github.com/ArmandSyah/interview-mcp/actions/runs/46889779965) reported failures.

**Mac.** The older preview has 370 coding questions and five system design questions. Apple has not notarized these disk images. You can edit and save drafts without Docker. Code tests require Piston. The bundled setup requires Linux AMD64 containers and cannot run on a native ARM64 Docker engine.

## Browser or desktop?

This table describes the current source. Public previews can differ.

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

The development server uses Piston for code tests, including Python. Follow the [sandbox setup](apps/desktop/README.md#enable-code-execution) before running tests from source. For source and package tests, see the [desktop build guide](apps/desktop/README.md#build-and-check).

## Project guides

| For | Guide |
| --- | --- |
| Candidates and pilot testers | [Practice tasks and feedback](docs/tester-pilot.md) · [Windows installation](docs/windows-install.md) |
| Website contributors | [Build the site](site/README.md) · [Reproduce the demo recordings](docs/media/README.md) |
| Question authors | [Question wording and review](docs/content-authoring.md#question-language-review) |
| Developers | [Coaching workflows and agent platforms](docs/coaching-workflows.md) · [Coach tool requests](apps/desktop/src/main/agent.ts) · [Desktop permissions and saved state](apps/desktop/src/main/service.ts) · [Interview server](server/main.py) |
| Operators | [Hosting options](docs/cloud-hosting-options.md) · [Hosted preview](docs/supabase-hosting.md) · [Public release plan](docs/public-release-plan.md) · [Subscription options](docs/subscription-options.md) |

Public practice is available without a subscription. Billing and hosted coaching require separate deployment. See [desktop downloads](#desktop-downloads) for release notes and checksums.

Interview Workbench uses the [Apache 2.0 license](LICENSE). Bundled dependencies include their notices.
