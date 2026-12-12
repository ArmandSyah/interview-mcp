# Interview Workbench changes · 12 December 2026

## Questions

- Eight [AI reviewers](https://github.com/ArmandSyah/interview-mcp/blob/feat/workbench-rollout/reports/adversarial-question-review-2026-12-12.md) checked all 519 questions for wording that a passing test could miss.
- Revised 92 coding questions to clarify inputs, results, examples and hints.
- Revised 127 system design questions or coaching notes to resolve conflicting instructions.
- Explained how to check two kettles on one receipt so readers know why each serial number matters.
- Fixed six coding questions so large integer answers no longer lose precision or overflow.
- Added 26 tests so the test suite checks all 856 worked examples.
- Grouped 12 variants to reduce repetition without breaking links or saved attempts.
- Added **Flag unclear wording** so candidates can identify a confusing passage without sharing their work.

## Practice and coaching

- Shared one LangGraph workflow across both apps so candidates get the same coaching steps.
- Limited submissions to one per coaching turn so the coach cannot resubmit a draft.
- Labeled guided and mock interviews so candidates know when to expect feedback.
- Added sample answers to all 139 design questions so candidates can compare design decisions.
- Used Monaco in both apps so Tab indents code and syntax colors stay visible in eight languages.
- Fixed completion inside a word so accepting `return` in `retun` no longer produces `returnn`.
- Added TypeScript source maps so error links can distinguish identical statements.

## Desktop debugging

- Added [recorded steps](https://github.com/ArmandSyah/interview-mcp/blob/feat/workbench-rollout/docs/coding-editor.md#step-through-a-desktop-run) in eight languages so you can inspect variables without repeating a run.
- Bundled Python for offline practice. The other seven languages need a local Piston server.
- Separated debugging from grading so experiments cannot replace a saved result.
- Limited recordings to 200 steps and 24 KiB to bound memory use during long loops.
- Checked 2,660 starters and fixed six C# cases where the debugger missed argument names.
- Separated partial recordings from timeout messages so you can still read the error.

## Accounts and hosting

- Updated the [review site](https://review.interview-workbench-staging.pages.dev/practice/) so candidates can browse all 519 free questions in one catalog.
- Added plan checks so individual questions can become premium later.
- Added Supabase account checks and submission limits so reloading cannot reset a quota.
- Blocked new runs when a limit check fails so an old balance cannot authorize a request.
- Fixed delayed sign-out replies so switching accounts cannot close the next interview.
- Required an isolated runner so the website never executes a submitted draft in the browser.

## Tests and startup

- Fixed two approval tests to check that a repeated request cannot override a refusal.
- Changed startup tests to continue as soon as the question list appears.
- Gave slow Windows launches more time to open the first question without extending the test deadline.
- Skipped Piston setup in two Linux groups because none of their tests use it.
- Added eight debugger tests to catch failures specific to each language.
- Split desktop tests by platform so one slow installer does not delay unrelated checks.
- Required every test group to report results so missing tests cannot pass the 99% check.
- Added one upload retry so a network error does not force a full rerun.
- Removed a duplicate Linux build so tests check the backend that ships.
- Grouped database changes in one transaction to speed up startup and undo failed upgrades.
- Tested all eight debuggers in source and packaged Linux builds to catch missing runtime files.

## Still open

- Candidate feedback is pending. The independent reviewers were AI agents.
- The debugger replays a finished run. Live pause and website debugging remain unavailable.
- Staging requires an invitation for account features. Social sign-in, payments and hosted grading remain off.
- [Draft pull request #97](https://github.com/ArmandSyah/interview-mcp/pull/97) tracks platform checks before release.
