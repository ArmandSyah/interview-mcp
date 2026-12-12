# Resume one design interview across both clients

The [local check](../apps/desktop/scripts/check-local-interview.mjs) runs the design case from the [cross-device Playwright suite](../apps/desktop/tests/manual/supabase-interview.spec.ts).
It uses the built website, Electron, the Supabase interview handler and a new PostgreSQL database with all repository migrations.
It simulates password sign-in and supplies two separate tokens for one test account.
A second account attempts to read and revise the active interview.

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

The handler must reject both operations from the other account with `404 session_not_found`.
After Finish, the script sends all six original commands through the handler again.
Each replay must return the full original reply, including the saved answers and feedback.
The database must contain exactly one matching receipt and event for each command, in this order.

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
Both account checks passed. Six replays produced six original replies and left six events and six receipts.

This local test uses authored feedback. It does not contact hosted services or verify provider linking.
The public website, real sign-in and a recording with 30-second feedback pauses still need a separate check.
