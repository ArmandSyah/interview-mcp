# Question access

Use one catalog. The file `problems/access.json` assigns a tier to each stable coding and system design ID.
All current IDs start free. New IDs require an explicit `free` or `pro` choice.
The billing service verifies Paddle events separately. A sandbox purchase cannot grant live access.

## Publish a change

1. Check that you have permission to publish each new question.
2. Set its tier in `problems/access.json`. Update the candidate and grading catalogs together.
3. Run `python -m pytest tests/test_question_access.py` and the site tests.
4. Keep Pro source files, SQL imports, and answer keys in a private workspace.
5. Run `python -m tools.question_access` in that workspace. Send its output only to the protected database import process.
6. Apply the access import and matching catalog revision before publishing the new public build.
7. Check the output files and any recordings, screenshots, or links that refer to a changed question.

The import updates the labels and the restricted browser payloads in one statement.
A new ID without a database assignment cannot start a hosted session.
The website serves Free questions as files and requests Pro content after sign-in.
The desktop installer includes Free content and Pro search results. Its local library opens Pro questions in the browser.
A remote desktop connection uses the account on that server.

In offline mode, the desktop library marks earlier local attempts on Pro questions with **Saved copy**.
Open a saved copy to read or export your work. The copy can include a grade or a design checkpoint.
An earlier installation can still grade a saved Python solution with its original local cases.
An offline user cannot start a new Pro question or add another language to a saved Pro question.

An earlier download or public Git revision can retain a previously published question.
A tier change cannot remove these copies. An expired account keeps its saved work and earned reports.
A new report or comparison requires current access.

## Shared plan policy

The database stores limits in `iwb_private.plan_policy`. Increment the policy version when you change a limit.
The initial policy preserves the existing run ceiling. It also preserves the existing Pro review allowance.
A Free account has no hosted model allowance until the operator approves a preview.
The database checks the current subscription for each new request. It ignores client claims about the plan.
Both online panels use the same policy response to show the remaining allowance and the next reset.

## Hosted code limits

The private example service checks the current question tier before it reserves a start.
A subscription change can block new runs while the user still has the question open.
The website leaves the draft and earlier results available after a denial.

Each accepted request uses one start. Direct examples, queued examples, tests, and submissions share the limit.
A worker outage before admission uses no start. A cancellation or failure after admission still consumes one start.
Requests with the same owner, retry ID and matching input can recover a saved result without another start.
[Direct example results](../services/code_judge/README.md) expire after ten minutes. Older clients without request IDs consume one start per accepted request.
The database retains a short record of each start after interview deletion. It stores no code in this record.

The initial limits permit 100 starts per account and 2,000 across all accounts in a rolling 24-hour period.
At most three jobs per account and 48 jobs overall can remain active.
Each account must wait five seconds between new starts across all clients and languages.
The trusted examples service releases the active slot after completion. Unresolved slots expire after 120 seconds.
The [network and guest limits](distributed-submission-limits.md) apply independently. A remaining start does not guarantee that a guest can run.
Only the trusted service can call the reservation functions. A missing policy or an unconfirmed account blocks execution.
An operator can pause all new starts by setting `iwb_private.compute_limits.global_starts` to zero.
