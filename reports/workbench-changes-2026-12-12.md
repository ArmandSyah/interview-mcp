# Interview Workbench changes · 12 December 2026

## Independent review of all 519 questions

These counts cover the [changes after the first reviews](https://github.com/ArmandSyah/interview-mcp/compare/b684cd6...3e91c72).

- Revised 92 coding questions to clarify inputs, examples and hints. The descriptions changed for 41.
- Revised 127 system design questions or their coaching material to resolve conflicting instructions. The opening text changed for 25.
- Explained how to check two kettles on one receipt so candidates know why each serial number matters.
- Specified the data and code versions behind each revenue report so analysts can trace yesterday’s result.
- Fixed six coding questions so large integer answers no longer lose precision or overflow.
- Added 26 cases so all 856 worked examples have a matching test.

## Practice

- Grouped 12 variants to reduce repetition without breaking links or saved attempts.
- Linked each variant to its main question in the desktop sidebar so candidates can compare the tasks.
- Added **Flag unclear wording** so candidates can report a question and section without sharing their answer.
- Shared one LangGraph workflow across both apps so candidates get the same coaching steps.
- Limited submissions to one per coaching turn so the coach cannot resubmit a draft or ignore a refusal.
- Labeled saved interviews **Guided** or **Mock** so candidates know when to expect feedback.
- Added turn numbers so candidates can match each comment to an answer or code run.
- Added sample answers to all 139 design questions so candidates can compare their decisions with an example.
- Used Monaco in both apps so Tab indents code and syntax colors stay visible in all eight languages.
- Fixed completion inside a word so accepting `return` in `retun` no longer produces `returnn`.
- Added source maps to local TypeScript custom runs so errors can distinguish two identical statements.
- Added [recorded Python steps](https://github.com/ArmandSyah/interview-mcp/blob/feat/workbench-rollout/docs/media/offline-debugger.png) on desktop so candidates can inspect variables without rerunning code.

## Access and hosting

- Published the [review site](https://review.interview-workbench-staging.pages.dev/practice/) so candidates can try the full catalog in a browser.
- Added deployment checks to catch outdated editors and interview controls.
- Added plan checks to one catalog so individual questions can change plans later. All 519 remain free.
- Added Supabase account checks and submission limits so clients cannot bypass quotas by reloading.
- Added a usage estimate and remaining allowance so candidates can decide whether to start a run or review.
- Disabled new runs after a failed limit check so an old balance cannot authorize a new request.
- Fixed delayed sign-out replies so switching accounts no longer closes the next account’s interview.
- Required an isolated runner for website submissions so candidate code runs outside the browser.
- Bundled Python with the desktop app so candidates can run Python tests offline without installing a server.

## Tests and startup

- Split desktop tests across jobs so platforms can run independently. Missing tests fail the check before the 99% threshold applies.
- Added one retry for score uploads so a network error does not force a full rerun.
- Corrected the Intel Mac report path so GitHub can save individual test times.
- Gave the sandbox restart test time to close its second window after all assertions pass.
- Reused one Windows installer and checked its checksum so the preview matches the file under test.
- Tested the editor with and without bundled Python because the available controls and keyboard focus differ.
- Removed a duplicate Linux build so the package tests check the same backend that ships.
- Separated catalog checks so all 519 questions can run without waiting for desktop installers.
- Simulated a lost reply to check that a retry saves one answer and uses no extra run.
- Corrected the TypeScript test so it checks the submitted solution instead of the source map helper.
- Grouped database changes in one transaction to speed up startup and roll back failed schema changes.

## Still open

- Eight AI reviewers checked all 519 questions. [Candidate review is still open.](https://github.com/ArmandSyah/interview-mcp/blob/feat/workbench-rollout/reports/adversarial-question-review-2026-12-12.md)
- Staging requires an invitation for account features. Social sign-in, payments and hosted grading remain off.
- [Draft pull request #97](https://github.com/ArmandSyah/interview-mcp/pull/97) tracks platform checks before release.
