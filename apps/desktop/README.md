# Interview Workbench desktop guide

[Editor shortcuts, custom inputs, and runner availability](../../docs/coding-editor.md)

This guide covers the desktop app built from this source tree. Use it to solve coding questions, sketch system designs, and return to saved attempts.
When you open the app, it starts its built-in interview server and loads the question library.
The Electron main process communicates with the Python server through a private Model Context Protocol (MCP) connection over standard input and output.
Local practice works without a hosting account, domain, or database server.

Built-in hints work immediately. In a new workspace with a network connection, the app checks local Ollama for an installed model that can answer questions and call tools.
Later launches keep your saved provider choice, including **Off**.
In the desktop download, Python tests work offline from the first launch. Other languages use the local Piston sandbox.
See the [sandbox setup](#enable-code-execution), [app terms](../../docs/terminology.md), and [public release plan](../../docs/public-release-plan.md).

## Practice offline

Install the desktop app while you have a connection, or copy its installer from another device.
Open the app and select **Practice offline** in the top bar.
At startup, the app selects this mode automatically if the operating system reports that the device is offline.

- Open any bundled coding or system design question. Select **Hint** for a hint from the question author.
- Select Python to run tests or submit a solution. The desktop installer includes the Python runner.
- You can edit and save other languages offline. Their grading requires the regular connection and a configured runner.
- Save code, design notes, diagrams, and checkpoints on the device. Reopen the app to resume your work.
- Select **Return to previous connection** to use the previous server and coach settings.

Offline mode uses the same drafts as regular local practice. A remote account has a separate workspace.
The app keeps offline attempts on the device when you return to a remote account.
Offline practice requires no account, model, Docker installation, or runtime download.

## Choose and practice a question

Open **Browse questions** to search the connected catalog by title, topic, or problem ID.
Combine a topic, difficulty, and practice status to narrow the list.
Selecting a question starts an attempt or reopens your saved attempt in the current workspace.

The left panel shows the question, examples, and constraints beside your code.
Use **Hide question** for more room, or open **problem.md** to read the full question.
Select the solution file tab to return to your draft. Its name follows your language, such as **solution.py** for Python.

With a model connected, select **Discuss failed case** to trace the first failure from the current report.
When the draft changes, rerun the tests to give the coach fresh evidence.
Curated hints still work with AI off.

### Design references

| Source | How Workbench uses the pattern |
| --- | --- |
| [LeetCode practice lists](https://support.leetcode.com/hc/en-us/articles/360013577094-How-to-use-My-List) and [NeetCode 150](https://neetcode.io/practice/practice/neetcode150) | Combine topic, difficulty, and status filters. Show how many questions the learner has submitted in the selected topic. |
| [Airbnb search filters](https://www.airbnb.com/accessibility/) and [Apple search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) | Keep named filters next to the search field. Accept ordinary topic names such as “sliding window.” |
| [Airbnb and News Deeply’s Another Lens](https://github.com/airbnb/anotherlens) | Check assumptions about the learner. The library tests cover someone who uses a keyboard and searches with spaces instead of stored topic identifiers. |
| [Apple split views](https://developer.apple.com/design/human-interface-guidelines/split-views) | Keep the question beside the editor. Test both panes at the minimum window width, including after a coach panel resize. |
| [Airbnb’s React testing workflow](https://airbnb.tech/infrastructure/accelerating-large-scale-test-migration-with-llms/) and [Chrome accessibility tools](https://developer.chrome.com/docs/devtools/accessibility/reference) | Test the visible controls by name. Use the keyboard to open the library, search, clear filters, and return to the opener. |

Google’s HEART framework connects product goals to measurable outcomes. For a learner study, measure whether people can find a question and resume their saved draft without help. The automated tests verify that both actions work. [Google Research](https://research.google/pubs/measuring-the-user-experience-on-a-large-scale-user-centered-metrics-for-web-applications/)

## Run from source

Install Git, Node.js 24, and uv.
Use Python 3.12. uv can download Python when necessary.

Enter these commands from the repository root:

```bash
uv sync --frozen --dev --python 3.12
cd apps/desktop
npm ci
npm run install:electron
npm run dev
```

The development command starts the interview server with the app.
To use a Claude API key, enter it in **Settings → AI coach**.

Close the window to stop the development process.
After changes to code in the Electron main process, stop the app.
Start the app again.
Vite reloads renderer changes during development.

### Linux requirements

Use a graphical desktop with GTK and X11 libraries.
On Ubuntu 24.04, install the missing Electron libraries:

```bash
sudo apt-get update
sudo apt-get install libnss3 libasound2t64
```

For headless UI tests, also install `xvfb` and `openbox`.
WSLg is necessary to show an app window in WSL.
If WSLg is not available, use a native Windows build.

Linux packages use Ubuntu 24.04 as the build host.
Tests use that host's glibc version.

### Troubleshooting

| Problem | Action |
| --- | --- |
| The interview server reports a missing Python environment. | Enter `uv sync --frozen --dev --python 3.12` from the repository root. |
| Electron reports a missing executable. | Enter `npm run install:electron` from `apps/desktop`. |
| Electron reports a missing shared library. | Install the Linux libraries in the requirements section. |
| Linux has no display. | Start a graphical desktop. Use Xvfb only for headless tests. |
| Code tests cannot connect to Piston. | Complete the optional sandbox setup below. |
| The coach panel is disabled. | Select a provider in Settings, or use curated hints with AI off. |
| A saved design or database reports damage. | Keep the files. Restore from a different backup before you continue. |

Do not disable the Electron sandbox to bypass a setup error.

## Use a packaged app

The download page offers a Windows x64 installer ZIP, a Debian or Ubuntu AMD64 package, and separate Mac disk images for Apple silicon and Intel.
Each download includes Python and the interview server. You can open the installed app without Node.js, uv, or a source checkout.
The download page lists the source revision for each published preview.
[Desktop downloads and package details](https://armandsyah.github.io/interview-mcp/)

Windows SmartScreen may warn about the unsigned installer. The Mac previews use ad hoc signatures and lack Apple notarization.
Follow the instructions for your platform on the download page. For Windows, see the [installation guide](../../docs/windows-install.md).

The desktop workflow also builds a Linux AppImage.

For a local Linux preview, enter these commands from `apps/desktop` after the package build:

```bash
chmod +x "release/interview-workbench-0.2.0-x86_64.AppImage"
"./release/interview-workbench-0.2.0-x86_64.AppImage"
```

If FUSE is not available, start the AppImage with `--appimage-extract-and-run`:

```bash
"./release/interview-workbench-0.2.0-x86_64.AppImage" --appimage-extract-and-run
```

This method extracts the package to a temporary directory before startup.
It does not disable the Electron sandbox.
See the [AppImage FUSE guide](https://docs.appimage.org/user-guide/troubleshooting/fuse.html) for the runtime's requirements.

## Enable code execution

For local practice in the desktop download, open a question, select Python, and click **Run tests**.
Click **Submit** to complete the attempt when all its tests pass.
The installer includes CPython 3.12.12 and Wasmtime. Each case runs in a separate WebAssembly process.
It can read the bundled standard library. It has no access to the network, workspace, host environment, or model.
Each case has a three-second execution limit, 128 MiB of guest memory, and 64 KiB per output stream.
The backend compares each return value with its expected value and saves the result.

Other languages, source checkouts, and account-local execution plans use Piston.
If **Run tests** or **Submit** shows **Code runner unavailable**, select **Set up code runner** to open its settings.
If Piston stops during a test run, the app keeps the draft and the last complete score.
Retry the run after setup.
[Local and hosted Piston options](../../docs/cloud-hosting-options.md#where-to-run-piston)

To run Piston with Docker, follow these steps.

1. Install Docker with Compose.
2. Start Docker.
3. Open **Settings**.
4. Select **Check local sandbox**.
5. Read the privileged-container warning.
6. Select **Enable local execution** only on a trusted workstation.

Setup downloads the image and Python 3.12.0. Choose a language when you start a coding question.
The first **Run tests** or **Submit** in that language installs its compiler in the app-owned container.
Opening questions, editing drafts, and requesting hints do not install compilers.
Local Python practice in the installed app uses the included runtime, even when you enable Docker.
Setup and the first run of each additional language require internet access.
The app uses a digest-pinned image.
It examines the Docker connection, container platform, and cgroup version.
The bundled image cannot operate on ARM64 Docker engines.

A privileged container can change its host system.
CAUTION: Use local execution only on a trusted workstation or an isolated Docker virtual machine (VM).
Privileged software can change host files. This can cause data loss.
Do not use a shared production host.
The app rejects remote Docker contexts and TCP or SSH daemon endpoints.

After setup, each code execution request starts the app-owned sandbox if it is stopped.
The app stops that container after five idle minutes or on exit.
The runtime volume stays available for the next practice session.
Settings can stop the container or disable automatic startup.

The app examines ownership labels before it manages a container.
For a Piston instance you manage, install Python 3.12.0 and each language you intend to run.
The app checks the selected runtime and version when you enable local execution against an existing instance.
You manage that instance and its packages.

### Runtime packages

The table lists the package name for installation and the language ID for execution.
The sizes are approximate compressed downloads. Allow extra disk space for extraction.

| Language | Execution ID | Install package | Version | Download |
| --- | --- | --- | --- | --- |
| Python | `python` | `python` | 3.12.0 | 221 MiB |
| C++ | `cpp` | `gcc` | 10.2.0 | 690 MiB |
| Go | `go` | `go` | 1.16.2 | 123 MiB |
| Java | `java` | `java` | 15.0.2 | 186 MiB |
| C# | `csharp` | `mono` | 6.12.0 | 208 MiB |
| Rust | `rust` | `rust` | 1.68.2 | 311 MiB |
| JavaScript | `javascript` | `node` | 18.15.0 | 42 MiB |
| TypeScript | `typescript` | `typescript` | 5.0.3 | 49 MiB |

The pinned packages target Linux AMD64 containers with cgroup v2.
Docker Desktop must use Linux containers on Windows. Native ARM64 Docker engines cannot use the app-managed setup.
The 380 public coding questions in this source tree have starters in all eight languages. Imported questions can have different language support.
Browser practice uses a separate hosted runner for all eight languages.
When available, Interview Workbench runs the selected code and inputs in a temporary microVM after confirmation.
A static site alone cannot execute code.
[Browser execution guide](../../docs/browser-practice.md#execution) · [Piston package index](https://github.com/engineer-man/piston/releases/download/pkgs/index) · [Package release sizes](https://github.com/engineer-man/piston/releases/tag/pkgs)

### Manual sandbox setup

For manual setup, enter these commands from the repository root:

```bash
docker compose -f compose.desktop.yml up -d --wait --wait-timeout 180
uv run python -c "import httpx; r=httpx.post('http://127.0.0.1:2000/api/v2/packages', json={'language':'python','version':'3.12.0'}, timeout=300); r.raise_for_status()"
```

Without uv, use curl for runtime installation:

```bash
curl --fail --max-time 300 http://127.0.0.1:2000/api/v2/packages -H 'Content-Type: application/json' --data '{"language":"python","version":"3.12.0"}'
```

In Windows PowerShell, use `curl.exe`, not `curl`.
As an alternative, use:

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:2000/api/v2/packages -ContentType application/json -Body '{"language":"python","version":"3.12.0"}' -TimeoutSec 300
```

To add a compiler to the manual container, use its install package and version from the table.
For example, install C++ and check the runtime list:

```bash
curl --fail --max-time 600 http://127.0.0.1:2000/api/v2/packages -H 'Content-Type: application/json' --data '{"language":"gcc","version":"10.2.0"}'
curl --fail http://127.0.0.1:2000/api/v2/runtimes
```

Check for the selected version and language or alias. For C++, Piston lists `c++` with the `cpp` alias.
If installation fails, check internet access and the disk space available to Docker, then retry the same package.
The sandbox listens on `127.0.0.1:2000`.
Do not make this port available to internet clients.
The execution configuration disables solution networking and limits memory, output, and concurrent runs.

Stop the manual container from the repository root:

```bash
docker compose -f compose.desktop.yml stop
```

This Compose project is not the app-owned project.
The app does not stop the manual container for you.

## Coding practice

Open a problem. Write your implementation.
Select **Run tests** to do tests of the saved draft.
Select **Submit** to complete the attempt only if all tests pass.

After an edit, the app marks the previous test results stale.
It saves drafts automatically and sends a save request before exit.
Use `Ctrl/Cmd+S` to save immediately.
Use `Ctrl/Cmd+Enter` to start tests.

The app records the problem revision for each attempt.
A catalog update does not replace the problem text of a saved attempt.

## System-design practice

Select **System design**. Open a system design question.
Work through Scope, Data, Interfaces, Request path, Capacity and failures, and Review.
Write an answer and select **Compare answer** to see a question-specific reference.
Use the Request path step to draw or describe the operation.
In Review, select **Agree** or **Disagree** to check a prediction and read its explanation.
The app saves your answers and current step with the attempt.
Select **Full workspace** to open the canvas and all six original note sections.
Select **Guided steps** to return to the interview.

The app bundles fonts and canvas assets.
It disables remote embeds and external canvas links.
It stores imported raster images in local files.

Guided mode includes curated hints. Mock mode disables those hint controls.
The timer can start and pause. The draft keeps the elapsed time.

**Checkpoint** captures immutable evidence.
**Review** shows the question for each section and the first 300 characters of its saved notes.
A section with any text shows **Notes saved**. A blank section shows **No notes**.
The app uses the same labels for older reviews without changing the saved records.
The review gives no score.
Edits after a design review can make that design review stale.
**History** first saves the draft, then restores a saved checkpoint.

After you examine the saved evidence, select **Finish practice**.
Export an Excalidraw file, a PNG image, or a JSON file with the canvas and notes.

## Optional AI coach

On first launch, the desktop app opens the question library and checks the local Ollama service.
If an installed model supports chat and tool calls, the app selects it as your coach.
Otherwise, you can practice with built-in hints. The app keeps your saved provider choice on later launches.

To change the provider, open **Settings** and find **AI coach**.

- **Off:** the app makes no model calls. Curated hints stay available.
- **Ollama:** use a local model that supports tool calls. Start Ollama before sending a message.
- **Claude API:** use your Anthropic API key. Each chat request uses your paid API account.

The app does not install a model or make background chat requests.
To continue in your own provider account, expand **Use ChatGPT or Claude** and review the excerpt.
Copy it, open your provider, and paste it into the separate chat. Your code or design notes are optional.
A paid provider receives your message, applicable practice text, and tool results when you send a chat.
Model responses can contain errors.

The coding coach can get hints, test results, descriptions, and progress with permitted MCP tools.
The app supplies the saved draft and attempt ID.
User approval is mandatory for submission. The coach cannot edit the code or use a shell.
Select **Stop** to cancel a turn.

The system-design coach receives an immutable checkpoint of notes and diagram labels.
It cannot change the canvas, notes, reminders, or session status.
It does not receive image files and cannot read text in those images.

Diagram summaries can contain up to 3,000 elements.
Labels longer than 2,000 characters have a shortened-label marker.
The full text stays in the canvas and exports.
A summary of more than 700 KB causes an error before checkpoint creation. The saved draft does not change.

The Electron main process stores credentials with OS secure storage when available.
Snapshots and the Python process do not receive API keys.
Without secure storage, keys stay in memory until exit. Enter the keys again after you start the app.
Practice files are not encrypted.

### AI practice review

**AI review** examines captured work with a practice rubric.
Coding has four criteria: requirements, approach, edge cases, and time and space complexity.
Design uses the six criteria in its rubric.
Each score is a model estimate. It can be incorrect.

| Score | Meaning |
| --- | --- |
| 0 | The work shows an error. |
| 1 | Much necessary information is missing. |
| 2 | Some necessary information is missing. |
| 3 | The work obeys the criterion requirements. |
| N/A | The evidence is not sufficient for a score. |

The model supplies scores and quotations from captured code, notes, or diagram labels.
The app compares each quotation with that source text.
This check does not show if the score is correct or who wrote the text.
The model selects one criterion for more practice. The app supplies that criterion's practice question.
The app does not show new solution text from the model.

To use the local model:

1. Install [Ollama](https://ollama.com/download).
2. Start Ollama.
3. In a terminal, run `ollama pull qwen3:4b`.
4. Open **Settings** in the desktop app.
5. Select **Ollama** in **Provider**.
6. Set **Model** to `qwen3:4b`.
7. Select **Save & connect**.
8. Open a coding attempt or a design session.
9. Select **AI review**.

Ollama uses your computer's memory and processing time without an API charge.
Each review uses at most one model request. There are no automatic retries or model tool calls.
The Claude provider uses your paid API account for that request.
You can turn the coach off in **Settings**.
Changing only the coach provider, model, Ollama URL, or API key keeps a connected interview server open.
The next coaching request uses the saved choice. To reconnect the interview server, use **Reconnect** or select **Save & connect** without edits.

The app sends at most 20,000 UTF-8 evidence bytes for each review.
This count includes the task text and captured work.
It does not include the system instructions and JSON schema.
The app rejects larger requests before the model call.
Diagram labels use the checkpoint limits above.

Ollama reviews use a 32,768-token context. The maximum output is 1,500 tokens.
A larger context uses more memory.
See the [Ollama context guide](https://docs.ollama.com/context-length).

Each review stays with its captured attempt in the same workspace.
Coding feedback identifies the attempt and code SHA-256 hash.
Design feedback identifies its checkpoint and scene hash.
After new edits, a new review is necessary. Previous reviews keep their captured references.
The app stores review text in the same conversation format.

An account is not necessary for local practice.
The app uses a different workspace for each account.

Each conversation keeps at most 200 records.
This count includes user, assistant, tool, and system records.
If the conversation has more than 200 records, the app removes records from the start of the conversation.
In coding mode, **Clear conversation** also removes review text.

Each design AI review creates a checkpoint before the model call.
This changes checkpoint history and the latest checkpoint ID.
After capture, the app keeps the checkpoint if you cancel or the model returns an error.
A new attempt is necessary for AI review of a completed design session.
AI review does not change curated reviews, test results, hints, reminders, progress, or completion status.

**Stop coach** cancels the active review. Window close also cancels it before the last draft save.
The app rejects invalid JSON, incorrect criterion keys, invalid scores, and quotations missing from the captured work.
After a model error, the app keeps the captured work. Select **AI review** to start a new review.

If the last disk write has an error, the app can show feedback without a saved copy.
Correct the disk error before you close the app.

## Recall and reflection

Open **Practice queue** from the coding workspace or the system-design workspace.
Add a saved coding or design attempt.
The app does not add reminders automatically.

Use **Due now**, **Upcoming**, or **Paused** to see reminders.
Select a reminder interval from 0 to 365 days.
Move a reminder or change its pause status. Its history does not change.

Use **Recall & reflect** to answer plain-English prompts.
Record your answer, the help you received, and your next step.
The app saves reflection drafts automatically and sends a save request before exit.

The **Save reflection & next review** button creates an immutable history record.
After a self-rating, the app shows an interval of 1, 3, 7, 14, or 30 days.
You can change that interval.
These ratings do not show that an answer is correct.
They do not complete the initial attempt.

AI, Docker, and a hosted service are not necessary for the queue.
The coach cannot read queue history or change reminders.
The app has no background reminder notifications.

## Local storage and backups

The interview server uses SQLAlchemy 2.x with local SQLite.
It stores attempts, content revisions, design checkpoints, reviews, reflections, and installed-pack records.
Canvas documents and image assets use app-owned local files.

Database upgrades create a backup before migration.
The app rejects a database from a newer schema version.
Desktop state uses versioned atomic writes.

Settings can export a private practice archive.
The archive contains practice data, image assets, and installed content, but no credentials.
There is no archive restore UI.
Keep the archive private because it contains personal data.

The app uses different workspaces for different remote servers and account identities.
Supabase accounts keep the same workspace when an operator replaces an expired token.
Servers without account identity tools use bearer-key workspaces.
See the [Supabase preview guide](../../docs/supabase-hosting.md#desktop-connection) for manual account access and local execution reports.

Builds from this source tree bundle 380 coding questions and the system design curriculum.
For a custom catalog, select an accepted runtime JSON export in Settings.
Keep private authoring repositories separate from these exports.

The app verifies signed packs and updates, but production trust keys are not configured.
No checkout or public update service is configured.
These features reject untrusted input.
The [content guide](../../docs/content-authoring.md) gives the owner's content release procedure.

## Build and check

After the source setup, enter these commands from `apps/desktop`:

```bash
npm run backend
npm run build
npm run format:check
npm run typecheck
npm test
npm run test:desktop
npm run dist -- --publish never
```

The Desktop workflow checks the entire pull request before it starts native builds.
It skips those builds for documentation-only changes. Changes to release branches and pushes still get full coverage.
Linux, Windows and each Mac architecture have separate queues for each pull request.
A new commit can start Linux checks while an earlier Mac job runs.
Each queue finishes its active suite and accepts one pending revision. A newer revision replaces the pending revision.
Each platform checks a complete list of test IDs before it applies the temporary 99% threshold.
The threshold applies separately to the source and installed suites. On ordinary Mac pull requests, matching installed passes count toward source coverage.
Full Mac runs execute both suites independently.
For example, 99 passes and one failure meet the threshold. Skipped tests do not count toward the total.
An interrupted run, a runner error, or a run with no executed tests fails the gate.
Each job summary lists failed tests even when the gate passes. Each platform keeps its failure traces.
Use `npm run test:desktop:ci` to reproduce the gate. Use `npm run test:desktop` for the strict local check.

The build puts installers in `apps/desktop/release`.
Use `npm run package` for an unpacked build.
These commands prepare packages for the host operating system.

Linux headless tests require Xvfb and Openbox.
Install both packages before this command:

```bash
xvfb-run -a sh -c 'openbox --sm-disable > /tmp/interview-openbox.log 2>&1 & npm run test:desktop'
```

Set `INTERVIEW_DESKTOP_EXECUTABLE` to an unpacked executable to do packaged tests.
Copy the unpacked app to a different directory before the source independence tests.

Model tests use fixtures and make no paid API calls.
Native tests include editor drafts, MCP tools, canvas images, exports, checkpoint restore, and recall.
For code execution UI tests, set `INTERVIEW_DESKTOP_TEST_PISTON=1` after manual sandbox setup.

For managed sandbox tests, set `INTERVIEW_DESKTOP_TEST_MANAGED_SANDBOX=1`.
Use a trusted Docker host with port 2000 available.
This test downloads the runtime and keeps its volume.
The default unit tests do not include this integration.

Builds collect project, font, and dependency notices.
Some packages have no published notice file.
Examine that inventory before a production release.

See [demo capture](../../docs/media/README.md) to regenerate the public GIFs and screenshots.

For individual test commands, failure traces, and recorded results, see the [desktop regression guide](tests/README.md).
