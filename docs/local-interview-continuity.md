# Resume coding and design interviews across both clients

The [local check](../apps/desktop/scripts/check-local-interview.mjs) runs one case from the [cross-device Playwright suite](../apps/desktop/tests/manual/supabase-interview.spec.ts).
It uses the built website, Electron and both Supabase handlers for `interview-session` and `code-runs`.
The script applies all repository migrations to a new PostgreSQL database.
A local endpoint connects the Supabase client to the database for plan checks, grading and saved results.
The design test starts no judge. The coding test starts the local judge. Neither test contacts a model.
It simulates password sign-in and supplies two separate tokens for one test account.
A second account attempts to read and revise the active interview.
The test compares all visible history entries in order after the desktop app resumes the interview.
It repeats the comparison after the website loads the revision from desktop.
When code execution is off, the clients hide the run allowance. The database must still show the full allowance.

The [Desktop workflow](../.github/workflows/desktop.yml) runs these checks in the third Linux group.
It uses the same Debian package as the other installed tests. A separate job checks offline practice.

## Run on Linux

Use Node 24, PostgreSQL 16 and a graphical session.
Put `initdb`, `pg_ctl` and `psql` on `PATH`.
Use a regular user account because PostgreSQL rejects root.
Install the website and desktop dependencies and Playwright Chromium.
Build the desktop package with the [desktop instructions](../apps/desktop/README.md).

From the repository root, run these commands.

```sh
npm --prefix site run build
cd apps/desktop
INTERVIEW_DESKTOP_EXECUTABLE="$PWD/release/linux-unpacked/interview-workbench" \
  node scripts/check-local-interview.mjs
```

Omit `INTERVIEW_DESKTOP_EXECUTABLE` to test the built desktop source with Electron.
The script uses a temporary loopback port and a private PostgreSQL socket.
It stops PostgreSQL and removes the temporary database after the check.

## Check a mock interview

From `apps/desktop`, run the design check with the same desktop executable.

```sh
node scripts/check-local-interview.mjs --mock
```

The test returns HTTP 503 after the database saves the first answer.
The browser retries the same request and receives the original reply.
The test checks that the database records each answer once.
Both clients must hide feedback until the candidate selects **Finish**.
The final report must identify which answer or run each comment describes.

## Check every question

These checks need the website and desktop dependencies and PostgreSQL.
They use local test accounts and run without a browser, desktop package or judge.
From `apps/desktop`, run both commands.

```sh
node scripts/check-local-interview.mjs --catalog coding
node scripts/check-local-interview.mjs --catalog design
```

The coding check compares each saved interview with the published examples.
The design check submits and revises an answer at each step in guided and mock interviews.
Both checks delete the sessions they create and verify that the account used no runs or reviews.

## Check a saved report after Pro expires

From `apps/desktop`, run the design test with the optional report check.

```sh
INTERVIEW_DESKTOP_EXECUTABLE="$PWD/release/linux-unpacked/interview-workbench" \
  node scripts/check-local-interview.mjs --debrief
```

The script adds a simulated Pro subscription to its temporary database.
The account starts **Design an API Rate Limiter** on the website and revises its answer on desktop.
Both clients show Pro before the website creates the report.
The script ends the subscription immediately after the database saves that report.

Both clients must then show Free and disable new comparisons.
Each client reopens and downloads the report. Each JSON file must match the saved document.
The database must show one review for the report, no model requests and no code runs.
The script removes the temporary files and database after the check.

The subscription uses the `live` mode label because the plan query checks that label.
The script uses a local PostgreSQL socket and ignores database connection settings from the shell.
It never connects to Paddle or a hosted Supabase project.

## Run a coding interview

Select **Maximum Sum of Consecutive Readings** with one language per test.
The test uses the two [sample drafts](../services/code_judge/smoke.py) for that language.
Each test starts with an empty database and a new account.

From `apps/desktop`, select the Python interpreter that has the project dependencies.

```sh
export INTERVIEW_DESKTOP_PYTHON="$(cd ../.. && pwd)/.venv/bin/python"
export INTERVIEW_DESKTOP_EXECUTABLE="$PWD/release/linux-unpacked/interview-workbench"
```

For Piston, first [install the selected runtime](../services/code_judge/README.md#test-grading-locally) on the local service at port 2000.
The Linux workflow uses the Python runtime that it installed for the desktop tests.

```sh
node scripts/check-local-interview.mjs --coding python --runner piston
node scripts/check-local-interview.mjs --mock --coding python --runner piston
```

For a fresh virtual machine per case, [build the QEMU guest](../services/code_judge/firecracker/README.md#local-guest-check-without-kvm).
Set `IWB_QEMU_ROOTFS` to the absolute path of that filesystem.
Run this command for each language you want to test.

```sh
node scripts/check-local-interview.mjs --coding typescript --runner qemu
```

Both commands accept `python`, `cpp`, `go`, `java`, `csharp`, `rust`, `javascript` and `typescript`.
A missing runtime fails the startup check. The test does not switch runners.

### Expected coding results

1. The browser sends a draft that returns 3. The first example expects 7.
2. The candidate starts an interview, records a prediction and submits the same draft for the three examples.
3. The candidate shares the result, corrects the draft and submits it for all six grading cases.
4. The desktop app opens the interview and shows the prediction and both results.
5. The candidate adds a test idea on desktop and finishes the interview. The website displays that answer after refresh.

The browser sends all three runs through `/api/code-runs`.
The test supplies the gateway with local substitutes for the two HTTPS origins and the source address.
The gateway checks the database limit. The submission handler encrypts the draft for the worker.
The worker checks the selected language, claims each job and records the grade.
The database must clear the encrypted code after each run. Both clients must show 97 of 100 runs left.
Each of the six interview commands must return its original reply on replay. Each command creates one event and one receipt.

## What the default design check verifies

The website starts **Design an API Rate Limiter** and submits a quota of 60 requests per minute.
The coach identifies the required 100 requests per second.
The candidate advances to Data and describes how disconnected servers reject requests.
Desktop resumes revision 4, changes the decision to allow four requests and finishes the interview.
The website refreshes the same interview at revision 6.
The check compares both complete snapshots with the replies that saved those revisions.

The script sets `IWB_E2E_LOCAL_LIMITS=1` for the local journey.
The manual test skips these checks by default.
Each client checks the Free plan at sign-in and refreshes the limits after Finish.
Both must show 100 of 100 hosted runs remaining and no coach reviews on this plan.
The run count describes the allowance. The capabilities response must also show that no runner is available.

The handler must reject both operations from the other account with `404 session_not_found`.
After Finish, the script sends all six original commands through the handler again.
Each replay must return the full original reply, including the saved answers and feedback.
The database must contain no execution starts, code runs, review requests, debriefs or other coaching receipts.
It must contain exactly one matching interview receipt and event for each command, in this order.

| Revision | Client | Command |
| --- | --- | --- |
| 1 | Website | `start` |
| 2 | Website | `answer` |
| 3 | Website | `continue` |
| 4 | Website | `answer` |
| 5 | Desktop | `revise` |
| 6 | Desktop | `finish` |

## Scope

On December 12, 2026, this check passed with the website and unpacked Linux package built from `23eedd7`.
The run used Node 24.19.0, Playwright Chromium, Electron 44.5.1 and PostgreSQL 16.15.
Both account checks passed. Neither client spent allowance.
Six replays produced six original replies and left six events and six interview receipts.

These local tests use authored feedback. They do not verify live provider linking, Cloudflare routing or the Firecracker host.
The public website, real sign-in and a recording with 30-second feedback pauses still need a separate check.
