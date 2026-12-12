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

An earlier download or public Git revision can retain a previously published question.
A tier change cannot remove these copies. An expired account keeps its saved work and earned reports.
A new report or comparison requires current access.

## Shared plan policy

The database stores limits in `iwb_private.plan_policy`. Increment the policy version when you change a limit.
The initial policy preserves the existing run ceiling. It also preserves the existing Pro review allowance.
A Free account has no hosted model allowance until the operator approves a preview.
The database checks the current subscription for each new request. It ignores client claims about the plan.
Both online panels use the same policy response to show the remaining allowance and the next reset.
