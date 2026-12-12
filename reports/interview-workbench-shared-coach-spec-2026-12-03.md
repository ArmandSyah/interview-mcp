# Interview Workbench shared coach and rollout plan

**Date:** December 3, 2026
**Status:** Local and invitation-only staging tests as of December 12, 2026

### What works and what remains

Sections 1 to 10 describe the original requirements and starting counts.
The complete Linux test run used `23eedd7`. The browser and package checks for result recovery used `a3ecdc1`.
The [local design interview](../docs/local-interview-continuity.md) used the package from `a3ecdc1` with the test script from `2eb785b`.
[Draft PR #97](https://github.com/ArmandSyah/interview-mcp/pull/97) contains the changes under review.
See the [deployment comparison](../docs/deployments/2026-12-12-staging-review.md) before any hosted change.
Both [PR #95](https://github.com/ArmandSyah/interview-mcp/pull/95) and [PR #96](https://github.com/ArmandSyah/interview-mcp/pull/96) are in the local history.
The branch has no new public release. The [runtime guide](../docs/runtime-stack.md) compares this source with the earlier browser runner.

| Feature | Test result | Next check |
| --- | --- | --- |
| Shared coach, sections 1–4 | Both clients use [one LangGraph workflow](../shared/coaching/README.md). After each pass, the coach asks about a different test case. In a local design interview, six retries returned six original replies without duplicate writes. The website and Linux desktop showed identical answers and feedback on staging in both directions. | Compare the same histories on Windows and macOS. |
| Offline practice, section 1 | The Linux package grades Python offline. All eight editors reopened their saved drafts. A failed run leaves the previous report available with its original input and code. After the [upgrade and rollback](../apps/desktop/tests/installers/linux-upgrade.spec.ts), the app reopened results and design checkpoints. | Repeat with signed Windows installers and both Mac architectures. |
| Accounts, section 5 | [Google and GitHub sign-in](../docs/provider-sign-in.md) passed with simulated providers. Both clients check that a linked identity belongs to the original user. The browser and Linux app resumed one interview. A second account could neither read nor change it. | Link both providers to one live test account. Check that each sign-in method opens the same saved interviews. |
| Free and Pro, section 6 | [One catalog](../problems/access.json) assigns plans. All 519 entries remain Free. A temporary Pro assignment excluded restricted questions, answers and media from public builds. | Choose existing IDs for Pro. Verify billing, renewal and cancellation with live test accounts before charging anyone. |
| Full website, section 7 | The [local Pages test](../site/staging/README.md) checked callbacks, old links, drafts and design links. Both routes rejected anonymous and cross-origin writes. | Publish the transfer control on GitHub Pages before moving public traffic. Test the live provider callbacks. |
| Question bank, section 8 | The [audit](../docs/question-catalog-audit.md) covers 380 coding questions and 139 design questions. All 856 worked examples matched grading cases. The [local database](../docs/supabase-hosting.md) returned all 3,040 starters and grading plans. The default list groups 12 variants with their main questions. | Review the variants with candidates. Record confusing wording by question ID. Matching outputs cannot confirm that a prompt is clear. |
| Editors, section 9 | [Both editors](../docs/coding-editor.md) support eight languages. Piston returned compiler locations for all eight. Runtime links worked for Python, Go, Java, Rust and JavaScript. Local TypeScript 5.0.3 custom runs can distinguish identical statements when the source map matches the compiler output. | Verify the hosted runner. Piston identified failed C++ assertions. Uncaught C++ and C# exceptions lacked line numbers. Without a matching map, TypeScript needs an unambiguous statement. Desktop supports recorded breakpoints, stepping and variable inspection in all eight languages. Live pause and hosted debugging remain open. |
| Grading, section 10 | The [local grading test](../services/code_judge/README.md#test-grading-locally) ran 96 cases in separate QEMU guests and repeated them through Piston. All 33 [Piston tests](../tests/test_piston_languages.py) passed. The [queue report](../docs/design-and-coaching/judge-cost.sql) leaves unmeasured costs blank. The worker tests used PostgreSQL. All eight languages also passed the browser and desktop interview with Piston. | Measure hosted latency and cost. This machine lacks /dev/kvm for Firecracker. Agree on a spending limit before starting a paid host. |
| Release checks, section 10 | The [workflow](../.github/workflows/desktop.yml) uses three source jobs on Linux and two on Windows. Both systems use three installed jobs. Full Mac runs use three source and two installed jobs. The [99% gate](../.github/scripts/check-desktop-shards.py) checks coverage first. | Verify Windows and both Mac architectures in GitHub Actions. Compare the times with the local Linux run below. |
| Desktop updates, section 10 | [Recovery](../docs/desktop-updates.md) imports drafts into a new offline profile and preserves the damaged file. Grades and chat stay in the backup. The [release verifier](../apps/desktop/scripts/verify-release.ts) checks file sizes and checksums against a signed manifest. At `9c400c2`, all 15 updater tests passed. When both files exist, AppImage users receive the AppImage. Other Linux users receive the Debian package. | Verify signatures, checksums, installer replacement and recovery before enabling automatic updates. |
| Pilot and feedback, section 10 | The [pilot report](../docs/friends-pilot.md#summarize-voluntary-results-offline) separates incomplete weeks and unknown outcomes. The [comparison tool](../shared/coaching/EVALUATION.md) supports blinded reviews. Tests used synthetic data. | Recruit ten volunteers and observe five sessions. Measure next-day performance and seven-day returns before choosing prices or allowances. |

### Free website and desktop checks on December 12

The [review site](https://review.interview-workbench-staging.pages.dev/practice/) now uses `0448123`. All 400 responses matched the build, including the editor, its worker and the interview controls.
See the [one-line changes](workbench-changes-2026-12-12.md) for a summary.
The Windows workflow uses one installer for the preview and all three installed test groups.
Each group checks the build checksum. The preview job repeats that check after reinstallation.
The [Intel Mac restart test](https://github.com/ArmandSyah/interview-mcp/actions/runs/49022138967/job/150786216022) timed out during cleanup after all assertions passed.
Only this test now has 120 seconds for its two sessions. It passed three consecutive Linux runs. Native checks remain open.

The [production workflow](../site/production/README.md) builds the anonymous site and prepares [launch drafts](../docs/launch/README.md) for the same address.
The Cloudflare Pages emulator returned the expected contents and headers for 15 public paths and one missing page.
The browser saved and restored code, custom inputs and design checkpoints. The [public preview](https://review.interview-workbench-staging.pages.dev/) passed the same 16 checks at `34a41ab`.
The [review site](https://review.interview-workbench-staging.pages.dev/) now accepts invited accounts through a separate Supabase project.
Public registration, Google and GitHub sign-in, payments, hosted code execution and model calls remain off.
The GitHub Pages version lacks the transfer button. Users can copy code and notes manually.
Full transfers between two simulated sites preserved both versions of each conflicting draft.

The [question review](question-review-2026-12-12.md) covers 519 questions. The first review changed 142 coding questions and 103 system design questions.
A second review revised 132 of the 139 design records. These counts overlap.
The [adversarial review](adversarial-question-review-2026-12-12.md) added 26 test cases. All 856 worked examples match a test case. Existing interviews retain the question revision that started the interview.

**Compare answer** opens a self-check for the current design step.
The app can flag some changes to stated quantities or requests to omit a required feature.
Otherwise, it displays the question and reference text for that step.
The app assigns no score to the written answer. Only the separate prediction has a fixed answer.
The browser test covered 834 steps and both prediction choices for all 139 design questions.

Six Linux package checks passed with only loopback access. Two tests require the source build and ran separately with a simulated Piston service.
The app restored unfinished input after restart. A retry used the earlier arguments without replacing the new input.
Older workspaces use the previous result until the user edits the input.
All eight languages returned separate output streams in local virtual machines. Graded submissions omit those streams.

Two earlier GitHub runs reported failed checks after newer commits replaced queued platform tests.
The workflow now checks the current pull request commit before it skips a cancelled suite.
A cancellation on the current commit still fails the check.

### Desktop test changes on December 12

The Linux groups now include 101, 93 and 96 tests. All 290 IDs match the previous list.
[Playwright tags](../apps/desktop/scripts/needs-piston.mjs) identify groups that need a live Piston service.
The first source group and third installed group also use it for checks outside Playwright.
With Piston stopped, group two passed 92 source checks and 81 installed checks. One source test and 12 installed tests skipped.
Source took 526 seconds. The unpacked Linux build took 479 seconds. Neither group needed a retry.
Only the offline editor test skipped in both groups. It passed on a private display in a separate network namespace with only loopback.
With Piston running, both tagged source tests and all eight debugger checks passed.
The [eight-language workflow](../.github/workflows/desktop.yml) now includes 17 runtime checks and eight debugger tests.
It runs only when an operator selects the Docker integration.

The first run of 254 desktop tests passed 249, skipped three and failed two.
The two Piston tests passed separately with the service running.
The third skipped test requires the Linux package. It checks error recovery and debugging in offline Python.
An older local package lacked the **Debug custom input** button. The test timed out after 30 seconds at that step.
The same test passed in 10.4 seconds on the current package.

Two [approval tests](../apps/desktop/tests/e2e/approval-stories.spec.ts) expected a second dialog after a refusal in one turn.
Both failed because the coach returned the original refusal to the model.
The tests now check both refusals and hold the original reply until the next user message opens a fresh dialog.
Each test passed three times in the Linux source app and three times in the unpacked build.

Five paired Linux launches compared the old catalog check with the [shared check](../apps/desktop/tests/e2e/desktop.ts).
The new check detected the catalog a median 263 ms sooner. One launch took 9 ms longer.
This comparison measures the check only. It does not establish a reduction in total CI time.
Tests of the Windows package now allow 30 seconds for the catalog and 20 seconds to open a question.
The overall test deadline still applies. Windows verification remains open.

### Linux test results on December 12

At `0448123`, 614 backend tests passed and 350 skipped. The desktop suite passed 420 tests and skipped three.
The [recorded Python run](../docs/coding-editor.md#step-through-a-desktop-run) showed `end` changing from 450 to 465.
The packaged Linux app moved forward, back and to a breakpoint after one run. Closing the debugger preserved the grade and last custom result.
Local Piston also recorded the assignment and a division error. The new [debugger tests](../apps/desktop/tests/manual/piston-debugger.spec.ts) cover all eight languages.
All eight debugger tests passed in the source app and the unpacked Linux build.
Source used local Piston for all eight. The Linux package used bundled Python and local Piston for the other seven.
The focused suite passed 95 checks, including the local Piston runs.
The starter check compares the entry arguments for 380 questions across the seven new languages.
After the workflow changes, the backend suite passed 658 tests and skipped 367. The desktop suite passed 421 tests and skipped three.

The TypeScript test read the source map helper as the solution. It now checks the draft file.
All four applicable source tests passed. The installed checks covered offline Python, saved arguments and all 12 variant links.

The table shows the earlier split into two groups per suite.
The first three-way split assigned 98, 92 and 95 tests to each suite’s three groups.
The longest group included 10 minutes 37 seconds of tests at the earlier measured speeds.
That estimate excludes setup, queue time and the interview checks in the third group.

All four original groups used separate displays on the same Linux machine. Each group ran one Playwright worker.
The elapsed time excludes the build, the package download and the wait for a GitHub runner.

| Group | Passed | Skipped | Failed | Time |
| --- | ---: | ---: | ---: | ---: |
| Source 1 | 139 | 4 | 0 | 14 min 29 s |
| Source 2 | 142 | 0 | 0 | 12 min 14 s |
| Installed 1 | 125 | 18 | 0 | 13 min 53 s |
| Installed 2 | 119 | 23 | 0 | 11 min 5 s |

The two suites share tests. Of 285 distinct tests, 284 ran in at least one group. None required a retry.
The remaining test requires a Linux network namespace with only loopback access. It passed in the separate offline suite.
The complete run used an unpacked app. The interview test also passed after extraction from a Debian package.
CI now reports the five slowest tests in each job and lists tests that passed on retry.

The [slow Intel Mac job](https://github.com/ArmandSyah/interview-mcp/actions/runs/49022138967) spent 34 minutes 53 seconds in Playwright.
Two backend connections took 10.3 and 8.9 seconds. No three-way split improved all three historical timing reports.
The next comparison needs the corrected Intel timing reports.

After the installer fix at `9c400c2`, 386 unit tests and seven Electron tests passed in the Linux source build.
Three unit tests and one package test skipped. The signed update test used temporary keys and simulated downloads.

### Grading and CI checks on December 12

For each language, the test submitted a wrong answer to *Maximum Sum of Consecutive Readings*.
The test expired the first worker lease after one progress update and repeated the request.
The next worker ran the first draft. It failed all six cases. The corrected draft passed all six and completed the original attempt.
Each language used two submission credits and three guest reservations. Each reservation covered six cases.
The replacement worker reserved compute time again. Repeating the original request did not deduct another submission credit.

The QEMU tests used the changes in `192da53`. All eight tests ran in parallel against separate PostgreSQL databases.
They took 4 minutes 46 seconds to 8 minutes 29 seconds. The eight Piston queue checks also passed at `7f692e0`.
Local timings cannot establish hosted cost or capacity. Both tests simulated the HTTP connection to PostgreSQL.

At `a990ebf`, 666 backend tests passed and 133 skipped. Separate runs covered 82 compiler tests, 32 Piston checks and eight guest probes.
That gives 788 distinct passes. Ten paid model tests and one optional document test did not run.
The updated desktop build passed 403 unit tests and 16 Electron tests. Three unit tests skipped.

The [manual Piston workflow](../.github/workflows/desktop.yml) assigns two languages to each of four jobs.
The [database workflow](../.github/workflows/supabase.yml) runs practice and billing checks in parallel.
All 37 practice checks and 136 billing checks passed locally and in [GitHub Actions](https://github.com/ArmandSyah/interview-mcp/actions/runs/48998896914).

A delayed HTTP close event reproduced a failure in `chat-cancellation.spec.ts`.
The test now waits for that event. It passed twice with a 500 ms delay and failed when the event never arrived.
All 45 related source checks and 45 Linux package checks passed. Median coach setup time fell from 2.28 to 1.69 seconds over eight trials.

### Cross-device checks and CI findings from PR #97

The [catalog checks](../docs/local-interview-continuity.md#check-every-question) matched 856 published examples across 380 coding interviews.
All 139 design questions passed in guided and mock mode. Each mode covered 834 steps, including revisions and exports.
These tests used local accounts and PostgreSQL. They did not assess whether a candidate understood the question.

The [mock interview check](../docs/local-interview-continuity.md#check-a-mock-interview) discarded a reply after the database saved an answer.
The retry returned the same answer. Both apps hid feedback until the candidate finished the interview.
The browser and Linux app also reopened the same design report after a simulated Pro subscription expired.

The [coding test](../docs/local-interview-continuity.md#run-a-coding-interview) used a local build, simulated sign-in and the real submission handler.
All 16 coding interviews passed across eight languages with Piston and QEMU.
Each interview used a separate PostgreSQL database. QEMU started a new virtual machine for each case.
The browser sent three drafts through the gateway. Two runs tested the same incorrect solution. The third submitted the correction.
Both clients showed 97 of 100 starts remaining. Six retries created no extra events or receipts.
The [guest checks](../tests/test_diagnostics.py) identified the draft line for one compiler or syntax error and one runtime error in each language.

Two assertions in `sandbox-setup.spec.ts` expected old messages on [Windows](https://github.com/ArmandSyah/interview-mcp/actions/runs/48998896989/job/150710815189) and [Linux](https://github.com/ArmandSyah/interview-mcp/actions/runs/48998896989/job/150710815219).
The new tests check the message, successful retry and saved work. All 14 sandbox scenarios passed locally on Linux without a retry.
The revised reporter identifies failed tests and retries in GitHub warnings, including when the overall suite reaches 99%.

The [backend log](https://github.com/ArmandSyah/interview-mcp/actions/runs/48998368219/job/150708892547) contained a test name over 524,000 characters long.
The timestamps around that line spanned eight minutes and 37 seconds. Pytest reported 13.71 seconds for the suite.
Short test names replace the long input strings. The workflow saves individual test results in `backend.xml`.
The [next backend test step](https://github.com/ArmandSyah/interview-mcp/actions/runs/49001037368) took 15 seconds and passed 506 tests.

The [Windows custom case test](https://github.com/ArmandSyah/interview-mcp/actions/runs/49001037332/job/150717923021) did not show an error on the Java line.
The parser recognized `Solution.java` and missed `solution.java`. It now recognizes both filenames.
The original desktop test passed twice on Linux across all eight languages without retries.

At 1440 × 900, the rate limiter interview clipped the next question after the candidate read the feedback.
Both clients now center the question when the stage changes. The same test passed with the entire question visible.
The interview history shows the first 12 characters of a draft hash. The export still contains the full value.

## 1. Outcome

The website and desktop app must run the same coaching workflow. The workflow must use one model call path and one definition of the next coaching step. Both clients must show the same result given the same evidence, available tools, and model response.

The desktop app must support practice without a network connection or a local model. The website must keep anonymous practice available. Existing drafts, attempts, predictions, hints, interview events, and exports must stay readable.

At the December 3 baseline, the clients shared a test-result helper. The website called its model from the conversation view. Desktop had its own model and tool loop. Supabase had an interview review worker. The AWS prototype selected an authored question from a list. [Shared test-result helper](https://github.com/ArmandSyah/interview-mcp/blob/982dfa9/shared/coaching/harness.ts) · [Desktop agent](https://github.com/ArmandSyah/interview-mcp/blob/982dfa9/apps/desktop/src/main/agent.ts) · [Supabase review worker](https://github.com/ArmandSyah/interview-mcp/blob/982dfa9/supabase/functions/interview-session/review.ts) · [AgentCore prototype](https://github.com/ArmandSyah/interview-mcp/blob/982dfa9/services/coach_flow/app.py)

## 2. Framework and ownership

Use **LangGraph for TypeScript** for the first implementation. The website and Electron can load the same workflow package. Keep Python for grading and the existing Model Context Protocol (MCP) server. Use a test model to learn how nodes, conditional edges, and tool feedback work before connecting a paid provider. [LangGraph workflow guide](https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph)

| Component | Owns |
| --- | --- |
| Shared coaching package | Turn state, evidence checks, coaching prompt, model invocation, tool budget, result checks, and authored fallback |
| Website and desktop | Capture inputs and sharing choices, display responses, adapt platform capabilities, and save local state |
| Supabase | Authentication, ownership, account history, receipt replay, review allowances, and the hosted model connection |
| MCP server and judge | Question facts, hints, and code execution. The judge supplies the grade for the submitted revision. |

Platform adapters tell the shared workflow which model and tools are available. A hosted adapter keeps provider credentials on the server. A local adapter can call a configured model on the device. Both clients pass only the evidence permitted for that turn.

## 3. Flow for one turn

1. **Capture.** Read the question version, candidate message, sharing choice, and current draft or design checkpoint.
2. **Check evidence.** Match each test result to its draft and question. Offer a new run if the result is missing or stale.
3. **Choose the coaching step.** Select one failed case, passing boundary case, or system design decision. Keep authored guidance available.
4. **Ask the model when available.** Give it the current step, permitted evidence, and the tools available for that turn.
5. **Handle a tool request.** Validate its name and arguments. Bind it to the captured attempt or checkpoint. Return its result to the model.
6. **Check the reply.** Require a usable reply tied to the evidence. Use the authored question when the model is unavailable or returns an unusable reply.
7. **Save and wait.** Save the result once. The next candidate answer, hint request, or rerun starts another turn.

The model and tool steps may repeat within a turn. Keep the current upper limits of six model rounds, ten tool calls, and one hint. Require candidate approval before a tool submits a solution. Stop the turn on cancellation, account change, or a switch to another attempt.

### Turn input and result

- **Input.** Each turn has an ID, question ID and revision, mode, and candidate action. A coding turn can include a run and case. A design turn can include a checkpoint. Both can include consent, selected history, and a model choice.
- **Result.** Each turn returns a reply or an action for the candidate, such as running the current draft. It can include evidence references and a prediction prompt.
- **Retry.** A duplicate request returns the existing receipt. It cannot spend another allowance, advance a hint, or write another grade.
- **Resume.** An older record keeps its original prompt and answer. On rerun, compare a saved prediction with the same case. If the case changed, ask for a new prediction.

### Coding and system design

For coding, keep the prediction, submitted revision, expected return, and actual return linked. A model reply cannot change a test result. For design, compare the proposed decision with the pinned question requirements. Accept equivalent units and ask about meaningful differences. Apply this flow to all system design questions. Guided mode can show feedback during the interview. Mock mode keeps it until Finish.

## 4. Implementation order

1. **Agree on examples and expected results.** Trace one failing coding case from first run to corrected rerun. Trace one design interview from changed quota to revision and finish. Identify the records and published tests each path must preserve.
2. **Build the shared graph.** Start with an authored response, followed by a model adapter and the bounded tool cycle. Test the same input with the same test model from both clients.
3. **Connect real client entry points.** Route new practice turns and model chat through the shared graph. Keep each client’s evidence capture, provider settings, and storage behind adapters. Verify desktop without a network connection and the website without an account.
4. **Migrate hosted coaching.** Use the graph for new hosted reviews through Supabase. Retain existing consent, deferred mock feedback, account checks, and receipts. Verify old and new clients during rollout.
5. **Remove superseded control flow.** Remove the separate model loops when their callers use the shared graph. Keep the AWS prototype out of the normal path until it can invoke the same workflow.
6. **Watch one full test.** Record the public website, packaged desktop app, and return to the website at a readable pace. Hold feedback for at least 30 seconds. Confirm ordered, single writes in Supabase.

## 5. Social sign-in and account access

Use Supabase Auth for federated sign-in. Start with Google and GitHub on web and desktop. Retain email sign-in for existing users. On desktop, open the operating system browser and reuse the loopback callback. Use OAuth code exchange with Proof Key for Code Exchange (PKCE). Allow only configured callback URLs for each environment. [Supabase social sign-in](https://supabase.com/docs/guides/auth/social-sign-in) · [Native app OAuth](https://www.rfc-editor.org/rfc/rfc8252.html)

Keep the same Supabase user ID, subscriptions, and interview history when users link identities. Use Supabase identity linking for verified identities. Require the user to sign in before linking a provider with a different email. Ask before sending locally saved work to the account. [Supabase identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking)

Supabase verifies who signed in. The server checks who owns the interview and which actions the account can take. Apply PostgreSQL row-level security to exposed account tables. Keep billing records, usage counts, and service credentials private. Test first and returning sign-in, conflicting identities, cancellation, expiry, and account changes on both clients. Verify that a second account cannot read or modify the first account’s work. [Supabase production checklist](https://supabase.com/docs/guides/security/production-checklist)

## 6. Free and premium plan

Start with one optional Pro plan. Use one subscription and the same allowances across web and desktop. Treat the earlier **$10/month** idea as a pricing hypothesis. Test checkout and subscription changes with Paddle sandbox and the existing Supabase billing integration. [Billing integration](https://github.com/ArmandSyah/interview-mcp/blob/982dfa9/docs/paddle-integration.md)

| Feature | Proposed starting access |
| --- | --- |
| Free coding and system design questions, worked examples, authored hints, local drafts, and design tools | Free without an account on the website and desktop |
| Desktop offline grading and optional local model use | Free with the app. Candidates supply any optional model. |
| Account history and cross-device resume | Free with an account. Set storage limits after the pilot measures use. |
| Export of saved work and earned reports | Available to the owner after cancellation or expiry |
| Hosted grading for all eight languages | Test a small free allowance after staging verification. Pro adds a larger allowance if costs support it. |
| Hosted model coaching | Offer a limited free preview. Include more reviews in Pro. Ask before sharing evidence with the model. |
| Mock debriefs and design revision comparisons | Show a free sample. Include generated debriefs in Pro with a clear allowance. |
| Advanced interview formats | Decide after the pilot. Set access to each question separately. |

Use one catalog for both plans. Assign Free or Pro to each coding and system design question by its stable ID. Review the existing questions for both tiers later. Require an explicit choice for new questions. Until the review, preserve current access. Keep existing grades, drafts, and exports readable after a change of plan or question tier.

Show both tiers in search. Label Pro questions before the candidate opens one. Authorize access to Pro content on the server. Exclude restricted prompts, hints, and cases from anonymous downloads and public builds. Previously published copies can remain on user devices. Keep Free practice available offline.

Keep feature eligibility, limits, and reset periods in a server-side plan policy. Use it to show access on both clients and to enforce access at the API. Update subscriptions from verified billing events. Reserve usage once for each run or review. Count a completed result once. Release the reservation when the service fails. Show the remaining allowance and its next reset before the user starts a paid action.

Change one feature or allowance at a time. Record the policy version and measure completion, repeat use, conversion, refunds, and cost per result. Test checkout, renewal, cancellation, expiry, and duplicate events. After expiry, the account can still read and export its work. New paid actions use the current policy.

## 7. Website hosting

The [free hosting plan](../docs/free-tier-hosting.md) covers account setup, capacity, cost controls and rollback.
The [two-week launch plan](../docs/launch-plan.md) covers recruitment, search visibility, demonstrations and return visits.
Use the [publication instructions](../site/production/README.md) to verify and publish the anonymous build.
The [launch kit](../docs/launch/README.md) and [pilot tables](../docs/pilot/README.md) support the first ten volunteers.
Start on the included Cloudflare address. Move to a custom domain after the transfer and account checks pass.

### Open the full app directly

Share the [web app](https://armandsyah.github.io/interview-mcp/practice/) or the desktop download with volunteers. Remove the separate friends preview page. Point the main website action, README, and invitations to the regular app. Keep the two sample sessions as optional demonstrations.

Let anyone browse and search the full catalog. Allow anonymous practice on all Free questions. Show both categories in the library. Let people switch questions, save work locally, and resume later. Apply hosted service limits only when someone requests that service.

Redirect `/previews/friends/` to the library. Preserve the question ID, language, and query parameters in old question links. The preview stores work separately. Offer to import its drafts, notes, and progress before retiring that storage. Keep both copies if a draft conflicts.

**Acceptance.** Compare both libraries with the full catalog. Verify access for anonymous, Free, Pro, and expired accounts by question ID. Verify that new questions appear without a separate preview update. On each client, choose any coding and design question outside the two demos. Save work on each, restart, and resume both. Test old links with existing preview and app drafts in the same browser.

### Hosting and domain migration

Evaluate **Cloudflare Pages on a custom domain** as the first public host. Publish the existing static build from continuous integration. Keep Supabase as the account and interview backend. Serve desktop installers and checksums from GitHub Releases during the first cutover. [Cloudflare custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/)

Deploy a preview with staging settings before connecting the production domain. Allow only approved origins for sign-in, checkout, and API requests. Review links and assets that depend on the GitHub Pages repository path. Verify examples in every supported language, direct question links, refresh, demos, installer downloads, and web-to-desktop sign-in. [Cloudflare preview deployments](https://developers.cloudflare.com/pages/configuration/preview-deployments/)

The browser stores drafts under the current website origin. Keep that page available during cutover. Test export and import from the old site, and explain which data transfers. Rehearse rollback to the last working deployment before switching the main links.

## 8. Repair and expand the question bank

Use LeetCode and NeetCode to find recognizable coding questions and gaps in topic coverage. Use Hello Interview and system design educators for familiar design questions. Review the existing 370 coding and 136 design questions while adding new ones. Prioritize confusing titles, mismatched openings, and rules candidates can only find in tests.

Record the source link and reuse terms for each addition. Use a verbatim prompt when its license or permission allows redistribution. Otherwise, use the familiar task and write a clear prompt, original examples, and hints. Link to the source. [LeetCode terms](https://leetcode.com/terms/) · [NeetCode practice](https://neetcode.io/practice) · [Hello Interview question breakdowns](https://www.hellointerview.com/learn/system-design/in-a-hurry/problem-breakdowns)

Start coding questions with what the function must return. Define the inputs, rules, and constraints. Separate example input, output, and explanation. Put a concrete call and expected return in the function docstring. Start system design questions with a familiar title, required behavior, and a concrete follow-up. Use PlantUML diagrams when they help explain the scenario.

Review each question by ID before publishing. Check the examples against the grader and the description and hints against the task. Preserve question IDs and saved attempts. Publish contract changes under a new revision. Ask candidates to rerun affected examples. Verify the website and desktop, including narrow layouts and offline desktop.

### Reduce repetition in the library and practice queue

Audit the bank for questions that change the story but ask for the same behavior and use the same reasoning. Record the question IDs, required behavior, main constraint, and expected reasoning for each group. Use exact and approximate text matches to find candidates. Confirm each group by reading the question and its worked cases. A shared topic alone does not make two questions duplicates.

Keep one clear entry as the default for each group. Keep variants when they change the contract, add a meaningful constraint, or teach a different decision. Label related variants and link them to the default entry. Preserve existing links, drafts, and grades if a variant leaves the default library or queue.

Compare representative topic lists and study paths with LeetCode and NeetCode. Use them to find gaps in problem types, difficulty, and reasoning. Add questions that fill those gaps before adding more variants. In the default queue, switch reasoning patterns between consecutive recommendations when suitable questions are available. A learner can still choose focused practice within one pattern. [LeetCode study plans](https://leetcode.com/studyplan/) · [NeetCode roadmap](https://neetcode.io/roadmap)

Record a baseline of confirmed duplicate groups and the proportion of adjacent recommendations from the same group. Compare the same topic filters and practice paths after the changes. Count distinct tasks as well as question totals. Before publishing, verify that every default queue avoids offering two entries from a confirmed duplicate group and that retained variants explain what changes.

## 9. Coding IDE on the website and desktop

Candidates must be able to open a question, write code, reproduce a failure, debug it, rerun, submit, and resume in either client. Apply these requirements to Python, C++, Go, Java, C#, Rust, JavaScript, and TypeScript. Workbench adds guided diagnosis tied to an actual test result, and desktop supports practice offline with its bundled runner.

### Build, run, and debug

| Area | Required behavior |
| --- | --- |
| Editing and navigation | Show line numbers and matching brackets. Support find and replace, go to line, comment and uncomment, undo and redo, and copy and paste. Preserve the draft, caret, and scroll position when switching between the question and results. |
| Language support | Provide starter code, syntax colors, automatic indentation, completion, and diagnostics for the selected language. Keep a separate saved draft for each language. Verify the supported editing features on both clients. |
| Test and submit | Run worked examples and candidate-supplied input. Show expected and actual values, output, and compiler or runtime errors. Link diagnostics to source lines when the runner supplies locations. Preserve the code revision and input for each result. Run graded cases when the candidate submits. |
| Debug | Let the candidate rerun the exact failed case and inspect it without losing the draft. Add breakpoints, step controls, and variable inspection where the runner supports them. For each remaining language, record the debugger work and provide its diagnostics and exact-case rerun during rollout. |
| Save and recover | Autosave, reopen, and export drafts. Confirm before replacing a draft with starter code. A failed or canceled run leaves the draft and prior results available. |
| Runner availability | Show before Run or Submit whether a language uses local or hosted execution. Show an actionable state if its runner is unavailable. Keep editing, draft recovery, and export available offline across all languages. |

Start with the editing and run workflow for all eight languages. Then test debugger support per runner on both clients. Publish the supported features by language and platform, with a tracked task for each missing capability. Keep shared editor behavior and language defaults in one implementation where the two clients can use it.

### Code execution and isolation

Use the same test matrix for Python, C++, Go, Java, C#, Rust, JavaScript, and TypeScript. Test examples, grading, timeouts, cancellation, recovery, and failed installations for each runtime. Show each runtime’s availability before the candidate sends code. Keep saved work available when a runtime stops.

Send browser examples to the Workbench server after confirmation. Run each case in a fresh microVM without network access. Never execute drafts in a browser. Keep Piston for local development and desktop practice. Treat all client results as unverified. Never give candidate code access to credentials, the application document, or a host process. Require consent before remote execution. Run hosted submissions in isolated runtimes with resource limits. Check each runtime before the worker accepts jobs for that language.

### Keyboard and indentation

- In any editable solution, Tab inserts one indent or advances to the next indentation stop. Focus stays in the editor. With multiple lines selected, Tab indents those lines and preserves their text.
- Shift+Tab removes one level of indentation where possible. Preserve the selection and caret. Undo reverses the indentation in one step.
- Share one set of language defaults across both editors. Match indentation to the language and starter file. Use four spaces in Python and tabs for Go indentation. Preserve existing draft text on load. [Python indentation](https://peps.python.org/pep-0008/#indentation) · [Go formatting](https://go.dev/doc/effective_go#formatting)
- Enter preserves the current indentation and adds a level after a block opener. Test Python colon blocks and brace-delimited blocks. Paste preserves the indentation of the pasted text.
- Provide one documented keyboard method to leave the editor. Propose Escape followed by Tab or Shift+Tab. Outside the editor, Tab follows the usual focus order. Use fixed defaults for these actions. [VS Code keyboard and Tab behavior](https://code.visualstudio.com/docs/configure/accessibility/accessibility#tab-trapping)

### Syntax colors

Use distinct colors for keywords, strings, numbers, comments, and function names in each language. Preserve these colors on click, during typing, while code is selected, and after focus moves away. Keep the caret and selection readable in light and dark themes. Honor the operating system’s forced-color settings. When a candidate changes language, use that language’s syntax and restore its saved draft.

In Chromium, Tab moved focus from the public website editor to **Save file** and left the code unchanged. Select All hid syntax colors. The website highlighter switches to plain text during selection, text composition, or while colors catch up with an edit. Verify the reported plain click and check the packaged desktop editor separately. [Website keyboard handler](https://github.com/ArmandSyah/interview-mcp/blob/982dfa9/site/practice/practice.mjs#L146) · [Website highlighting](https://github.com/ArmandSyah/interview-mcp/blob/982dfa9/site/practice/syntax-editor.mjs#L12-L56) · [Desktop editor](https://github.com/ArmandSyah/interview-mcp/blob/982dfa9/apps/desktop/src/renderer/Editor.tsx)

### Research and acceptance

Use VS Code’s documented indentation and focus behavior as a reference. In NeetCode, Tab indented Python and JavaScript code. The cursor stayed in the editor. Shift+Tab removed one indent in Python. The selected text showed the syntax colors in both languages. LeetCode documents tab size and themes. Its editor did not load for the direct check. [VS Code indentation](https://code.visualstudio.com/docs/editing/codebasics#_indentation) · [LeetCode editor guide](https://support.leetcode.com/hc/en-us/articles/360012016874-Start-your-Coding-Practice) · [NeetCode editor exercise](https://neetcode.io/problems/duplicate-integer/question)

Use real keypresses in the browser and packaged desktop app for all eight languages. Verify indent, outdent, block indentation, undo, paste, and keyboard access to the toolbar. Click a token and select several lines. Verify colors, contrast, and caret alignment in both themes. Switch languages and reopen saved drafts. Run the desktop editor checks offline, including for languages that cannot grade offline.

For the full workflow, open a question, write a draft that fails, run it, follow the diagnostic, and rerun the same input after a fix. Submit the corrected draft, reopen it, and verify that the saved result identifies the code that produced it. Exercise compiler errors, wrong answers, canceled runs, and unavailable runners. Test each supported debugger with a breakpoint and a variable change.

## 10. Combined task list

| Order | Task | Done when |
| --- | --- | --- |
| 1 | Publish verified desktop updates from PR #96 | Each download serves the tested build with its checksum. Resolve the canceled Apple silicon installed check and diagnose the remote sandbox Python installation failure. [Desktop CI](https://github.com/ArmandSyah/interview-mcp/actions/runs/46913243577) · [Remote CI](https://github.com/ArmandSyah/interview-mcp/actions/runs/46913242968) |
| 2 | Review draft PR #95 with PR #96 integrated | Topic search, resume, mobile answers, prediction history, and export pass. Check the Online interview button at cold startup and investigate the Apple silicon source failure. [PR #95](https://github.com/ArmandSyah/interview-mcp/pull/95) |
| 3 | Run the pilot in the full app | Verify the access and migration checks in section 7. Let ten volunteers choose any question. Observe five sessions and measure question discovery, saved attempts, and seven-day returns. |
| 4 | Implement and validate the shared coach | The two clients exercise the same graph. Existing attempts, offline grading, and account history pass regression tests. |
| 5 | Test hosted grading for all eight languages before launch | For each language, verify a wrong answer, a correction, and a retry after interruption. Check each grade and usage charge. Record queue time, idle cost, and cost per completed grade. Select a cost ceiling and request approval before starting paid infrastructure. [AWS worker proposal](https://github.com/ArmandSyah/interview-mcp/pull/92) |
| 6 | Review the catalog and measure the coach | Track issues by question ID across 370 coding and 136 design questions. Compare authored and model feedback for accuracy, answer disclosure, and next-day unaided performance. Use real bank prompts in demos. [Product review](interview-workbench-product-review-2026-12-02.md) |
| 7 | Decide on paid debriefs and automatic updates | Use pilot data and actual costs before setting a price or allowance. Verify package signing, update manifests, rollback, and saved practice after an update before enabling automatic updates. |
| Parallel with 1–3 | Repair and diversify the question bank | Publish the duplicate review, topic coverage, and queue results. Preserve old links and attempts. Fill confirmed gaps with distinct tasks. |
| Parallel with release checks | Build the coding IDE on web and desktop | All eight languages pass the editing and run workflow. Verify debugging per supported runner and track missing capabilities by language. |
| Before public social login | Stage the new website and verify account access | Both clients sign in and resume the same account. The cutover preserves direct links and gives users a way to move local drafts. |
| Before the paid pilot | Enforce and test Free and Pro policies | Both clients show the same allowance. Usage, cancellations, and renewals pass the tests in section 6. |

AgentCore deployment requires test results and an approved cost ceiling. The judge and coach have separate availability and cost measurements.

Share the regular app with one coding group and one design group before buying traffic. Include a phone user and a keyboard or screen-reader user. Let each person choose a different question the next day.

Before removing older integrations, list what the website, desktop app, and Supabase each call today. Mark the active entry points and their replacements in the change that switches them over. Use the resulting map to update the README and demo links.
