# Interview Workbench changes · 12 December 2026

Eight AI reviewers read all 380 coding questions and 139 system design questions before they checked the answers.
They flagged 218 questions at `b684cd6`. Other reviewers checked their findings and proposed edits. No candidates took part.

## Questions

- Revised 92 coding questions to clarify inputs, results, examples or hints.
- Revised 127 system design questions or their coaching material to explain the task and correct conflicting advice.
- Explained how to check each kettle when the receipt lists two kettles without serial numbers.
- Added column history and code versions so an analyst can trace yesterday’s revenue to its source.
- Distinguished a shopper’s balance from the amount spent so the coach accepts a valid refund.
- Added 26 test cases so all 856 worked examples have matching inputs and answers.
- Documented new practice limits where missing bounds left candidates guessing which inputs to support.
- Limited the test output for 0175 to 300,000 characters per call because repeated matches can otherwise produce billions.
- Fixed large integer results in 0093, 0178, 0212, 0213, 0283 and 0345 to prevent rounding or overflow.
- Grouped 0097 with 0057 and 0149 with 0070 so mixed practice shows 368 distinct tasks.
- Preserved all 380 coding IDs so search and **Show variants** still open the original questions.

## Workbench and tests

- Added an example answer for the first step of every design question so candidates can compare their reasoning.
- Removed the 60-character rule because a long note does not show whether someone explained a decision.
- Updated indentation in all eight languages so a comment after a block opener does not break the next line.
- Added a retry for macOS test uploads so a transfer error does not discard a completed run.
- Prepared a local database update so new attempts use revised questions and saved attempts retain their original versions.

## Verification

- Matched 856 examples against 3,110 cases and verified that all 3,084 original cases remain unchanged.
- Checked 834 interview steps and both prediction outcomes for all 139 design questions in Chromium.
- Checked diagram insertion, checkpoints and worked designs for all 134 questions with starter diagrams.
- Ran 18 large integer checks in Piston across eight languages to verify exact output.
- Verified offline saves, review history and the design canvas in the Linux desktop app.
- Checked editor behavior in eight languages and restored saved drafts after imports and conflicting edits.
- Verified three flagged revision hashes so the secret scanner can ignore only those exact matches.

## Staging and follow-up changes

- Published the revised questions on the [review site](https://review.interview-workbench-staging.pages.dev/practice/) so candidates can try them before release.
- Matched all 519 revisions against Supabase staging so the website and interview service use the same questions.
- Recorded three answer comparisons with 32 seconds per result so reviewers can read the feedback.
- Added **Flag unclear wording** to both apps so candidates can copy the question ID and section without sharing an answer.
- Verified 397 responses against the preview build to detect outdated questions or a broken sign-in callback.
- Restored TypeScript error links when the compiler adds a semicolon and the statement matches one source line.
- Added one retry for Linux and Windows score uploads so a transfer error does not require another full test run.

The preview still requires an invitation for account features. Public registration, paid services and hosted grading remain off.
