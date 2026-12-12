# Resume one design interview across both clients

The [local check](../apps/desktop/scripts/check-local-interview.mjs) runs the design case from the [cross-device Playwright suite](../apps/desktop/tests/manual/supabase-interview.spec.ts).
It uses the built website, Electron and both Supabase handlers for `interview-session` and `code-runs`.
The script applies all repository migrations to a new PostgreSQL database.
A local endpoint connects the Supabase client to the database for the plan and latest run queries.
No hosted runner or model is available.
It simulates password sign-in and supplies two separate tokens for one test account.
A second account attempts to read and revise the active interview.

The [Desktop workflow](../.github/workflows/desktop.yml) runs this check after the second Linux group finishes.
It uses the same Debian package that passed the installed tests. The first group checks offline practice.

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

## What the check verifies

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

This local test uses authored feedback. It does not contact hosted services or verify provider linking.
The public website, real sign-in and a recording with 30-second feedback pauses still need a separate check.
