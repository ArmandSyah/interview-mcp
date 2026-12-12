# Demo capture

## Browser demos

The repository README links each preview to a captioned GIF. The public gallery has videos you can pause or seek, downloadable GIFs, and text transcripts. Each recording starts with an empty browser profile. [Open the demo gallery](https://armandsyah.github.io/interview-mcp/demos/)

| Recording | Playback time | What to follow |
| --- | --- | --- |
| [Find a missed reading](coding-example.gif) | 87 seconds | Two of three Python examples pass. Save a prediction about the failed example, fix the loop, and run all three again. Reopen the question to see the corrected draft. |
| [Save a design checkpoint](design-checkpoint.gif) | 59 seconds | Open *Design a URL Shortener*. Connect the redirect service to its database. Record a cache tradeoff, save a checkpoint, then reopen it. |

Each recording pauses after an action so you can read the result. The coding script checks the failing input, expected and actual values, saved prediction, three passing examples, and restored code. The design script checks the saved components, connection, and note.

### Record the browser demos

Install Node.js 24 and FFmpeg. From the repository root, build and serve the website.

```sh
cd site
npm ci
npx playwright install chromium
npm run build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

In a second terminal, run these commands from `site`.

```sh
node scripts/capture-coding-example.mjs
node scripts/capture-design-checkpoint.mjs
```

Each script writes one GIF and its PNG preview to `docs/media/`. To use another local server, supply the full coding or design URL as the first argument. If FFmpeg is outside your PATH, set `FFMPEG_PATH` to its executable.

The recorder uses headless Chromium. It captures changes to the screen and preserves the time between them. It draws captions below the app controls.

### Publish the recordings

The [gallery source](../../site/demos/) includes the videos, transcripts and timestamp controls.
The site build copies the GIF and PNG files from this directory. It also preserves the older clips and captions.
If a question leaves the Free library, the next build removes its recording and transcript from the website.

The coding recording shows an earlier version with grading enabled. The anonymous production website disables runs.
After a new capture, update the transcript and timestamps. Run these commands from the repository root.

```sh
for demo in coding-example design-checkpoint; do
  ffmpeg -y -i "docs/media/$demo.gif" -vf 'fps=12,format=yuv420p' -c:v libx264 \
    -preset medium -crf 18 -movflags +faststart -an "site/demos/$demo.mp4"
done
npm --prefix site run build
```

## Desktop demos

The earlier desktop recordings show the Electron app and its built-in interview server.
The capture script uses a new temporary workspace. It does not read personal practice history or API keys.
The sample code is a draft, not a solution.

The agent demo uses a scripted HTTP model on `127.0.0.1`.
It uses the Ollama message format. It does not do model inference.
The model sends a `get_hint` request. The app supplies the saved attempt and calls the project's MCP tool.
The model then returns sample coach text.

The system-design demo uses AI off. Its checkpoints and design reviews use the project's backend.
The capture script rejects renderer errors and HTTP requests that are not on its permitted list.
It also compares the draft before and after the model response.
See [capture-manifest.json](capture-manifest.json) for the capture results.

### Record the desktop demos

Install the [desktop dependencies](../../apps/desktop/README.md#run-from-source).
Install FFmpeg. Make sure that its executable is on `PATH`.
As an alternative, set `FFMPEG_PATH` to the absolute executable path.

Enter these commands from `apps/desktop`:

```bash
npm run build
npm run demo -- --force
```

The `--force` flag replaces only the six named demo assets in this directory.
Without that flag, the script does not replace saved assets.
The script keeps temporary frames and its temporary workspace in a different directory from the checkout.
It does not make paid model calls. Docker is not necessary for demo capture.

The script captures PNG frames from UI operations. FFmpeg encodes those frames as GIFs with automatic playback cycles.
The current PNG screenshots contain 1480 by 893 pixels.
The current GIFs contain 1280 by 772 pixels. The script captures six frames each second.

Each demo has a playback time of 30 to 40 seconds. Pauses give you time to examine each result.
The recordings show step captions and a pointer. The screenshots show the app without captions or a pointer.

The capture script updates public assets only after all capture checks pass.
Examine each image before you publish it.

## Desktop recordings

The desktop recordings use a temporary workspace. The coding demo uses a scripted coach. The system design demo runs offline. Both videos have playback controls. [Coding demo](agent-workflow.mp4) · [System design demo](offline-design.mp4)

From `apps/desktop`, run `npm run build` and then `npm run demo -- --force` to replace these recordings. The recorder requires Node.js 24 and FFmpeg.

For an unattended Linux capture, install Xvfb, xauth, Openbox and `setsid`. Give the wrapper the recorder executable and its arguments. To record the installed catalog, run this from `apps/desktop`.

```sh
INTERVIEW_DESKTOP_EXECUTABLE='/opt/Interview Workbench/interview-workbench' \
  npm run record:linux -- node scripts/capture-catalog.mjs
```

The wrapper creates a private X display. On cancellation, it signals the recorder and waits for it to close before the display shuts down. The regular demo commands use your current display.

## Watch a desktop test

Set `INTERVIEW_DESKTOP_OBSERVE=1` to show the pointer and pause between Playwright actions.
For example, run this navigation test from `apps/desktop` on Linux or macOS.

```sh
INTERVIEW_DESKTOP_OBSERVE=1 npm run test:desktop -- tests/e2e/navigation-stories.spec.ts
```

## Record the installed catalog

Set `INTERVIEW_DESKTOP_EXECUTABLE` to the executable from the 370-question desktop package.
Run `npm run demo:catalog` from `apps/desktop`.
The walkthrough opens a fresh profile, searches by title, and opens the starter and statement.
It compares the displayed session with the question file from the installed package.
The MP4, GIF, and capture manifest are in `build/catalog-demo`.
