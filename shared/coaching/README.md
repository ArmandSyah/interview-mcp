# How one coaching turn works

A turn starts when a candidate asks a question, checks a design, or records a prediction.
The client captures the current draft or design checkpoint.
The [shared graph](turn.ts) uses LangGraph for TypeScript to choose a reply.
The client saves the reply with the attempt.

```mermaid
flowchart LR
  start[Capture evidence] --> choose[Choose an authored question]
  choose -->|Local check or prediction| save[Save the result]
  choose -->|Candidate requested a model| respond[Ask the model]
  respond -->|Allowed tools available| tools[Check and run tool requests]
  tools --> respond
  respond -->|Final reply| validate[Validate the reply]
  validate -->|Usable| save
  validate -->|Invalid| fallback[Use the authored question]
  fallback --> save
```

## Where to follow a turn

| Action | Entry point | Evidence and effect |
| --- | --- | --- |
| Trace a coding example | [Website](../../site/practice/practice.mjs) and [desktop](../../apps/desktop/src/main/service.ts) | Each client checks the current run. The [shared helper](harness.ts) selects a failed case or a follow-up for a passing run. A prediction stays with its run and case. |
| Check a design | [Website](../../site/practice/design/studio.mjs) and [desktop](../../apps/desktop/src/renderer/GuidedDesign.tsx) | [Design checks](../design/guided.mjs) compare an answer with its question revision. An explicit difference takes priority over the usual stage prompt. |
| Ask the coach | [Browser](../../site/practice/conversation.mjs) and [desktop](../../apps/desktop/src/main/agent.ts) | The adapter supplies the model and allowed tools. Only desktop offers tools. The service binds each tool to captured work and asks before submission. |
| Request a review | [Desktop](../../apps/desktop/src/main/grading.ts) and [Supabase](../../supabase/functions/interview-session/review.ts) | A review uses one model call without tools. Each adapter verifies quotes against the captured work. Invalid output cannot create a grade. |

A turn permits six model calls, ten tool requests, and one hint.
Desktop asks once before it submits the draft for that turn.
If the model repeats the request, it receives the first result, including a refusal.
Each request counts toward the limit. A new turn requires fresh approval.
Only the first five model calls can request tools. The last call must return a reply.
A desktop stop request during design capture keeps the checkpoint and prevents the first model call.
A stopped turn ignores late tool results. It cannot undo work that a remote service already accepted.
The graph returns the authored question if the model returns an empty reply or prints tool instructions.
A transport error leaves the draft intact. The client reports the failure.
Supabase uses its existing job claim and settlement operations for hosted reviews.
It retains responsibility for consent, access, usage, retries, and feedback timing.

## After a passing run

The coach asks about one input and its expected output. Each new pass advances to the next case for this attempt.
After the last case, the coach uses the question author's follow-ups, then returns to the first case.
Older desktop attempts without author prompts cycle through their recorded cases.
A saved pass without a counter counts as the first pass. Opening the result again does not advance the counter.
Failed runs and results from an earlier draft do not advance it. Grades and prediction history remain separate.

## Check a change

Both clients install a local copy of this package.
After a change here, run `npm ci` in `site` and `apps/desktop`.
Rebuild each client with `npm run build` in its directory.
Run `npm test -- tests/coach-turn.test.ts tests/agent.test.ts tests/service.test.ts tests/grading.test.ts` in `apps/desktop`.
Run `deno task test` in `supabase` to test the hosted adapter.

Serve `site/dist` on port 4173 at `127.0.0.1`.
Run `npm run test:coach` in `site` to verify a failed example, a saved prediction, and a corrected result.
Run `DESIGN_STUDIO_URL=http://127.0.0.1:4173/practice/design/ npm run test:design` there to test design feedback.

[Compare authored and model replies](EVALUATION.md) with independent reviews and an unaided task the next day.
