# Practice offline on an 8 GB laptop

The desktop app now includes a persistent **Practice offline** mode. For setup, supported actions, and saved work, see the [desktop guide](../apps/desktop/README.md#practice-offline).

The research below records the earlier build, design targets, and proposed hardware tests.

An installed Workbench should open a question, save an answer, reveal hints, and grade a Python solution with Wi-Fi off. A candidate should need neither an account nor a local language model. The website should run public examples after one offline download. Apple lists an A18 Pro chip, 8 GB of unified memory, and a 256 GB or 512 GB SSD for MacBook Neo. Use the 256 GB model for the first hardware trial. [Apple specifications](https://www.apple.com/macbook-neo/specs/)

## What works today

I built the practice site from commit `29fd8a4` on Linux. It contained 370 coding questions, five system design questions, and six SVG figures. The 405 files totaled 26,126,530 bytes before HTTP compression. The JavaScript libraries and Python runtime in the vendor directory accounted for 23,008,681 bytes. These figures exclude Electron and user data. [Site build](../site/build-practice.mjs)

In a fresh Chromium profile, I opened the build from a loopback server. Python, JavaScript, and TypeScript each returned 7 for the public example `sum(4, 3)`. Chromium reported zero registered service workers. After I disabled the profile’s network, the same page failed to reload with `ERR_INTERNET_DISCONNECTED`. An open tab and a closed browser therefore need separate tests.

The website saves code and hint progress in browser storage. The design page saves notes, diagrams, and named checkpoints. Browser storage failures can leave current work in the tab alone. Desktop has separate stores for code and system design work. It checks for an installed Ollama model on a new workspace. [Browser drafts](../site/practice/state.mjs) · [Browser design sessions](../site/practice/design/studio.mjs) · [Desktop drafts](../apps/desktop/src/main/storage.ts) · [Desktop design sessions](../apps/desktop/src/main/design-storage.ts) · [Desktop setup](../apps/desktop/README.md)

The website runs public examples locally for three languages. Five other languages use Wandbox after the candidate approves transmission. Desktop uses Piston for grading. Its managed setup requires Docker, Linux AMD64 containers, cgroup v2, and installed language packages. Native ARM64 Docker engines cannot use that setup. [Browser runner](../site/practice/runner/README.md) · [Desktop execution requirements](../apps/desktop/README.md)

This proposal describes work after that commit. The packaged Python judge and the offline website download still need release verification.

## Proposed experience

Offer **Practice offline** before sign-in. An account-free visit can still use online services. In offline mode, all practice actions must work from local files or explain the missing capability. Returning online must leave the selected mode in effect until the candidate chooses an online action.

| Action | Installed desktop, first offline launch | Website, after offline download |
| --- | --- | --- |
| Browse and edit | Bundle all questions, figures and starter code. Open the last local draft when available. | Include the same content, including questions the candidate has never opened. |
| Ask for help | Reveal one authored hint on request. Show the input, expected result and actual result for a current example failure. | Offer the same hints and results. Free-form model chat requires another mode. |
| Run Python | **Run tests** runs the complete suite with the bundled Python judge. **Submit** grades the draft with that same judge. | **Run examples** runs public examples with the saved Pyodide runtime. |
| Run JavaScript or TypeScript examples | Reuse the browser runner for public examples. Full grading needs a prepared local judge. | Use the saved runner and its matching runtime files. |
| Practice C++, C#, Go, Java or Rust | Save and export code. A previously configured local judge can also run its installed languages. | Save and export code. Explain which language needs an online compiler. |
| Record a grade | Record the result of an explicit submission after the selected judge finishes all required tests. | Show public example results only. |
| Practice system design | Edit the diagram and notes, use follow-up questions, save and restore checkpoints. | Provide the same actions with the browser’s local design editor. |

Show **Examples passed** separately from a grade. If the judge is unreachable, show **Tests did not run** and retain the last completed result with its draft revision. A missing service must never record a failed attempt. Mark results from an earlier edit as stale.

### First use and reopening

**Desktop.** Ship the full Python judge in each supported installer. Reuse the same judge in offline and ordinary local practice. Package the JavaScript and TypeScript example runner separately. Start the local question service automatically. Open the editor without waiting for Docker, an update, a model scan, or an account. Starting a Python test or submission must work before the candidate opens settings. Check optional Piston runtimes when a candidate selects another language. Run browser examples in a restricted renderer. Give candidate code access only to its inputs through the existing message channel. Keep Node, desktop file access, and privileged desktop commands outside the runner. [Existing worker isolation](../site/practice/runner/local.mjs)

**Website.** The first visit requires a connection. Offer **Save for offline use** with the download size. Publish a versioned list of the required files and their digests. A service worker can answer later page and asset requests from the browser cache. Limit its scope to public practice assets under the deployment path. Include deep links, the design editor, figures, and runtime files. Exclude account responses, provider requests, and submissions. [Service worker lifecycle](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)

Mark the installation ready only after every required file passes its digest check and the worker controls the page. Keep the previous complete version available during an update. If storage fills or the download stops, show which version still works. Let the candidate retry. A first visit on a disconnected device requires a previously obtained desktop installer or a later online visit.

### Coaching and execution

Use authored hints and the current example result. After a mismatch, show the call, inputs, expected value, and returned value. Let the candidate edit the draft and rerun it. After a timeout, explain the time limit. Offer the next authored hint only on request. Suppress model discovery, model downloads, provider authentication, and queued chat requests in offline mode.

The desktop implementation under development packages CPython 3.12, the standard Python interpreter, for the WebAssembly System Interface (WASI). The private desktop service calls it for both `run_tests` and `submit_solution`. The candidate program should receive the test input and read-only standard library. Deny network connections and access to workspace files, host credentials, and parent process settings. Limit execution time, memory, and output. Treat judge startup or package failure as a service error. Do not run code with the host Python interpreter as a fallback.

The browser runner uses a worker to keep execution off the editor thread. Pyodide provides Python compiled to WebAssembly. Limit the first release to the packaged standard library. Load one language runtime when needed. Terminate the worker after a run, cancellation, or deadline. Preserve the existing four-second case limit and 60-second run limit. A browser controls worker memory. Measure memory use before promising support on a particular device. [Runner limits](../site/practice/runner/README.md) · [Pyodide worker guide](https://pyodide.org/en/0.27.7/usage/webworker.html)

### Local work, backup and reconnect

Keep current desktop workspace scopes and browser keys. If a hosted workspace needs a connection, offer the local workspace by name. Keep each workspace’s private work in its own scope. Preserve drafts, revealed hints, examples, and design checkpoints across content updates. Keep an exportable copy if an update removes a question. Never count a public example as a graded submission. Keep offline attempts local after reconnect. A candidate can start a new online run when ready.

Add **Export practice data** and **Import practice data** for the local workspace. Include the format version, question IDs, language, code, hint position, results, design notes, diagrams, and checkpoints. Exclude credentials, provider tokens and private chat history. Preview matching records before import. Preserve an existing draft when imported content differs by saving a separate copy. Validate the complete import before replacing any record.

Save personal work separately from the replaceable asset cache. Offer persistent browser storage when available. The browser can decline persistence, and a user can still clear site data. If a write fails, keep the editor open and offer a file export. **Remove offline download** should clear only practice assets. Display the separate effect of **Delete local practice data** before deletion. [Browser storage and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

## Linux worker test

Each Python case uses one worker process. Wasmtime uses Tokio for input and output. The installed worker sets one Tokio I/O thread for its own process.

On x64 WSL2 Linux with 28 available CPUs, the original worker could not start under a 5 GiB process address-space limit.
Tokio reported that it could not create a thread. With one I/O thread, the worker graded all six cases for question `0008-alert-leaderboard` under the same limit.
It rejected excess output, stopped an infinite loop, and ran the next case.

The table covers six runs of the full six-case question with default host limits. CPU and elapsed times are medians per run.
Thread and memory counts are peak values for one worker. Resident memory counts pages in use. Virtual memory includes reserved addresses.

| Worker measurement | Original | One I/O thread |
| --- | ---: | ---: |
| Total threads | 33 | 5 |
| Resident memory | 53.9 MiB | 53.8 MiB |
| Virtual memory | 6.21 GiB | 4.47 GiB |
| CPU time | 1.81 s | 1.80 s |
| Elapsed time | 1.81 s | 1.82 s |

## Proposed release tests

The following targets apply to the complete app.

| Measurement | Proposed target and method |
| --- | --- |
| Storage | Target 35 MiB for website assets and 70 MiB during updates. Target 100 MiB added to the installed desktop app for offline runtimes. Record installer size, its change, installed bytes, and writes during a first run. Exclude candidate work. |
| Memory | Target 450 MiB idle and 800 MiB peak during Python execution. Include the private desktop service and judge process. For the browser, use a dedicated profile. Record the measurement tool and idle baseline. |
| Startup and run time | Across 20 launches, target a 95th percentile of five seconds to an editable draft. Target ten seconds for the first six-case desktop Python run and five seconds for a repeat. For the browser, target ten seconds for one cold example. Record OS, browser, power mode, and runtime version. |
| Network and recovery | Require zero external app requests during a complete offline session. Require every saved fixture to survive a process restart and a failed asset update. |

The desktop judge and offline mode must pass the same acceptance checks. Use question ID `0008-alert-leaderboard` and its six Python cases. The reported Windows build calls this question **Alert Leaderboard**. The updated catalog calls it **Top Alerts by Score**. [Question and full cases](../problems/catalog/0008-alert-leaderboard.json) · [Catalog update](https://github.com/ArmandSyah/interview-mcp/pull/64)

| Desktop check | Method and required result |
| --- | --- |
| First Windows x64 launch | Copy the installer to a clean disposable Windows machine. Disable networking before installation. Start without Docker, Python on the host, a model, or an account. Open question ID `0008-alert-leaderboard`. |
| Full tests and submission | Run a deliberately wrong constant result. At least one of six cases must fail. Run a verified correct fixture. All six must pass. Submit, close the app, and reopen while disconnected. Verify the saved draft and recorded completion. |
| Service unavailable | Use a disposable installation with the judge package missing. Show a service error and preserve grades. Repeat with an unavailable optional Piston service. [Piston recovery test](https://github.com/ArmandSyah/interview-mcp/pull/66) |
| Execution boundary | Use synthetic fixtures only. Check that candidate code cannot read a host-only marker file or contact a loopback test listener. Check time and output limits. Cancel, then run the correct fixture again. |
| MacBook Neo | Repeat the six-case run and restart on a physical 8 GB Apple silicon Neo. Measure size, cold and repeat times, and peak process-tree memory. Record each platform result separately. |

The packaged Python judge still needs clean Windows installer tests and physical MacBook Neo measurements. The proposed website download still needs a successful offline reopening test.

1. With no network, open the site in a clean profile. Verify that the first visit requires a connection.
2. Connect, download the site, and close all tabs. Disconnect and reopen direct links in Safari and Chromium.
3. Open a previously unseen question and its figure. Run one passing and one failing example in each supported language.
4. Cancel a long example. Select each unsupported language. Verify that the draft survives and the submission count stays unchanged.
5. Edit code and a diagram. Save a checkpoint, restart, export, and import into a fresh profile. Compare the saved records.
6. Interrupt a download, deny storage, and simulate eviction using disposable profiles. Check recovery and the storage notice in each case.
7. Reconnect with a saved draft. Inspect app requests and confirm that code, chat, and submissions stay local.

**Rollout.** First add accurate runner status and qualify the packaged full Python judge on Windows and Apple silicon. Advertise desktop Python grading only for installers that pass these checks. Next publish the web download and verify cold reopening. Then ship export, import, and storage recovery. Run the hardware and data recovery tests before advertising full offline support. Add the JavaScript and TypeScript desktop example runner after its isolation tests pass. Keep Piston optional throughout.
