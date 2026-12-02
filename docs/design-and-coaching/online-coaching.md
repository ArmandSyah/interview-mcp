# Online interview coaching with Supabase

## Product contract

Both apps offer **Practice on this device** and **Practice with an online coach**. Local practice starts immediately. Online practice starts one account-owned interview that can span many answers, runs, revisions, and devices. The candidate controls when to finish. In guided practice, submitting an answer gives feedback immediately. In mock interview mode, the candidate can defer feedback until the end. Timing is optional. These are proposed product choices.

The reviewed baseline is commit `9ec0571` in pull request 87. Its shared rules compare a prediction with the result for the same public case. Its hosted example endpoint accepts one public example, applies consent and quota checks, and returns one prompt ID. Its receipt expires after seven days and its running state has a 40-second deadline. Design checkpoints already have immutable notes and diagrams. Their existing review measures discussion coverage. An online interview needs durable answers, authorizations, branch outcomes and revision history beyond these existing records. [Shared rules](https://github.com/ArmandSyah/interview-mcp/blob/9ec0571/shared/coaching/harness.ts) · [Receipt migration](https://github.com/ArmandSyah/interview-mcp/blob/9ec0571/supabase/migrations/20261202114411_coach_turn_receipts.sql) · [Design tools](https://github.com/ArmandSyah/interview-mcp/blob/9ec0571/supabase/functions/interview-mcp/practice.ts)

A candidate can link an existing local attempt by choosing what to share. An account session can also start empty. Old local drafts, predictions, hints, submitted grades and checkpoints keep their original meaning. An old single-turn receipt contains too little evidence to reconstruct a conversation. Keep the old endpoint available to shipped clients. Each new session pins its catalog revision, graph version, rubric version and feedback policy. Resume old sessions with compatible readers and rules.

## Choose the execution model

Use Supabase Auth, Postgres, Edge Functions and Queues. Keep interview rules in a shared TypeScript module. Store the current session and ordered events in Postgres. Execute one bounded graph for each accepted human action or trusted job completion. The graph can branch and join. A later event starts a new graph. This gives the candidate a continuing conversation without keeping a function open while they think. Queues supply durable delivery and a visibility window. A worker must still make side effects safe when delivery repeats. Edge Functions have wall-clock and CPU limits. [Queues](https://supabase.com/docs/guides/queues) · [Edge limits](https://supabase.com/docs/guides/functions/limits)

Use a private queue for pending model reviews and execution jobs, with separate concurrency and spend limits. Store the event, next session revision and queue message in one transaction. Wake a worker after commit for a prompt response. Use a scheduled worker to drain messages after a lost wake-up and recover expired leases. The wake-up only reduces delay. An authenticated channel can notify clients of a new revision. A snapshot and event cursor recover missed notifications. [Scheduling Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions) · [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)

A viable alternative for the worker graph is pgflow. It is an independently maintained package installed in a Supabase project. It supports TypeScript dependencies, parallel steps, per-step retries and persisted outputs. Use it if distinct step retries and fan-out become difficult to maintain. Keep candidate waits, sharing choices and user-visible progress in the application schema. This also permits an operator to replace the worker engine. DBOS is another integration if we later run separately deployed durable application processes. Neither dependency is required for the proposed shared session contract. [pgflow source](https://github.com/pgflow-dev/pgflow) · [Supabase DBOS guide](https://supabase.com/blog/durable-workflows-in-postgres-dbos)

## Interview flow

```mermaid
flowchart TD
  A[Candidate action or judge result] --> B[Authenticate and bind to session revision]
  B --> C[Load pinned question and public examples]
  B --> D[Load shared attempt history and permissions]
  C --> E[Choose the current interview step]
  D --> E
  E --> F[Coding: classify the run or answer]
  E --> G[Design: inspect the stage answer and diagram]
  F --> H[Run deterministic checks]
  G --> H
  H --> I[Save prompt, evidence and immediate feedback]
  I --> J{Requested action}
  J -->|Discuss or revise| K[Wait for candidate]
  J -->|Online review allowed| L[Queue model review]
  J -->|Candidate requested a run| M[Queue isolated execution]
  J -->|Finish| N[Save interview summary]
  L --> O[Validate feedback against evidence and publish]
  M --> P[Verify result and publish]
```

Every terminal box ends this invocation. A saved human response, review, or execution result can start the next graph. A worker receives only the evidence needed for its node. A provider can suggest a follow-up, explain a mismatch, or identify a tradeoff. Application code validates its response and controls all writes, language selection, grading and money. A model cannot start a billable run, submit an answer, finish an attempt, or read another session.

| Phase | Candidate action | Feedback and next choice |
| --- | --- | --- |
| Coding intake | State the input, desired result and a test case. Ask a clarification if the contract is ambiguous. | Display the relevant contract and distinguish confirmed requirements from assumptions. Record the candidate's example as their own. |
| Approach | Outline an algorithm, predict a boundary case and explain time and space costs. | Identify one assumption worth testing. Offer an authored hint, a request for a trace, or a chance to revise. Preserve an alternative valid approach. |
| Implementation | Edit a draft. Run locally or explicitly request hosted execution. | Bind the result to the draft and runtime revision. Distinguish wrong output, execution error, timeout and service failure. Service failure has no correctness grade. |
| Debugging | Predict what happened on one public example. Share the next run if desired. | Track the same input and expected value. Compare old and new results. For a different case, open a separate discussion. Let the candidate ask for a smaller hint. |
| Transfer | Explain a fix, add a case, or compare two algorithms. | Ask for a counterexample or complexity argument tied to the candidate's claim. Record a demonstrated concept only when there is supporting evidence. |
| Design | Submit one stage answer or a diagram revision. Ask a clarifying question, revise, or continue. | Return one observation, its evidence and one interview follow-up. Later stages can refer to an earlier constraint or decision. Retain alternatives and decisions the candidate deferred. |
| Finish | Select **Finish interview**. | Summarize demonstrated reasoning, unresolved concerns and one next exercise with a reason. Link every claim to an answer, checkpoint or run. Record whether the candidate skipped a stage. |

**Coding example.** A candidate's local run returns 3 for the maximum adjacent-pair sum of `[2, -1, 4, 3]`. The public expected answer is 7. The coach can immediately report that mismatch. It asks which pair the candidate inspected last. The candidate predicts “−1 and 4,” edits their loop, and explicitly shares a new run. The coach checks the case key and revision. If the result is 7, it asks for a boundary test. An unchanged result prompts a trace of the final pair. It cannot infer which loop iterations actually ran without trace evidence.

**Design example.** Two callers reach different servers with one request left on a shared limit. The candidate writes, “Each server decrements its counter.” The prompt asks for a shared strict limit. Feedback quotes that sentence and asks which operation chooses the one admitted caller. A candidate may propose an atomic owner or disjoint token allocations. For token allocation the next question examines how unused tokens return safely. If the candidate instead states that approximation is acceptable, ask them to negotiate that change with the interviewer. This preserves the question's explicit contract while supporting realistic discussion.

## One client contract

Use these proposed actions behind one versioned Edge endpoint. The website uses its existing Supabase login. Desktop opens the system browser for account login using an authorization code and proof key (PKCE). Bind the redirect to the initiating request, validate the configured origin and keep refresh tokens in the OS credential store. The Electron main process owns the network client. Expose only typed interview actions to the renderer. An account may have zero or many interviews. Each online interview belongs to exactly one verified account.

| Action | Input | Return and effect |
| --- | --- | --- |
| Start | Client command ID, question and revision, coding or design, mode, sharing choices | Return a session ID, revision and current prompt. Persist the choices and pin the question. An owner-scoped retry returns the original receipt. |
| Read or list | Session ID and optional last event sequence, or a paged account query | Return an owner-filtered snapshot or subsequent events in order. Reading has no quota cost. A new device can read explicitly shared content after sign-in. |
| Answer or revise | Session, command ID, expected revision, stage or prompt ID, response and explicit attachments | Save an immutable answer revision. Return the next revision, immediate feedback and allowed actions. A revision links to the answer it replaces. |
| Request hint, clarification, or model review | Session, command ID, expected revision, question or stage, requested depth | Return an authored response or a pending review with an operation ID. The interview can continue while the provider works. |
| Request execution | Session, command ID, expected revision, pinned language/runtime, draft snapshot, visible or submission mode, execution consent | Return a job ID and evidence revision. The judge endpoint and service own execution. A trusted result binds to this job. |
| Share local run | Session, command ID, expected revision, public case, draft revision, data preview | Return a recorded candidate-reported result. Only a trusted judge result can set an official online grade. |
| Continue, skip, revisit, finish | Session, command ID, expected revision, relevant stage | Record the explicit choice. Finish returns a final summary or a pending optional detailed review. Reopening a finished session shows history. Starting another attempt creates a separate interview. |
| Cancel work, change sharing, delete | Session and command ID, expected revision, operation ID or scope if needed | Stop further dispatch within scope. Reject stale worker publication. Deletion removes the shared session and makes completed work inaccessible. Return a deletion receipt. |

`commandId` is a client UUID for one intent. The server obtains the owner from the verified access token. `revision` orders committed session changes. `eventSeq` is the pagination cursor. A draft revision identifies content, while an answer revision identifies the response being evaluated. The server loads any referenced row through the same account and session. Reuse an existing practice ID only after the ownership check. A local-only UUID cannot grant access.

A successful command returns its receipt before model work finishes. A duplicate with identical inputs gets the original result even when the session advanced. Reusing an ID with different input returns HTTP 409. A stale base revision on a new command returns 409 with the latest revision and available recovery actions. The UI retains the unsent text and asks whether to revise the latest answer. A malformed event returns 400. An expired token returns 401. An inaccessible session returns 404. Missing consent or entitlement returns 403. Exceeding quota returns 429. Each rejection leaves the interview history intact.

### Example request and receipt

The candidate saved a rate-limiter diagram on desktop and opened its interview in the browser. The session is at revision 8. Both clients use this proposed request shape. The identifiers below are illustrative.

```json
{
  "action": "answer",
  "commandId": "777db525-e5e3-408c-9c6a-a36bd83eb61d",
  "sessionId": "33f08712-286e-4574-a1f4-259e03d00724",
  "expectedRevision": 8,
  "promptId": "strict-limit-concurrency",
  "answer": "Each server decrements its counter.",
  "evidenceIds": ["2ac30710-2613-4829-bdd0-d7da551c13ef"]
}
```

The user already authorized online storage of the answer and selected checkpoint. The server verifies that both the prompt and checkpoint belong to this interview. It saves the answer and returns an authored question immediately. Here is one proposed response.

```json
{
  "sessionId": "33f08712-286e-4574-a1f4-259e03d00724",
  "revision": 9,
  "eventSeq": 15,
  "answerRevision": 1,
  "feedback": {
    "source": "authored",
    "evidenceIds": ["2ac30710-2613-4829-bdd0-d7da551c13ef"],
    "question": "Two servers see one request left. Where does the decision to admit one caller happen?"
  },
  "allowedActions": ["revise", "requestReview", "continue"]
}
```

If the browser loses this response, it retries with the same command ID and body. The server returns the revision 9 receipt. If desktop submits a different command based on revision 8, the server rejects that stale edit. Desktop keeps the candidate's unsent answer while they inspect revision 9. Neither conflict resolution nor feedback evaluation requires running candidate code.

## Memory, privacy and recovery

Store sessions, ordered events, answer versions, evidence references, job receipts and feedback records in Postgres. The session owns its graph version, current prompt and consent version. An event belongs to one session. Feedback cites one answer revision and zero or more immutable evidence records. Zero evidence permits a clarification question. A factual critique requires cited evidence.

Tag evidence as **authored**, **candidate-reported**, or **judge-verified**. Distinguish public examples from full grading results. Current full grading cases are present in this repository. Only the judge issues a verified result. A future private case bank would require separate access controls. A learner can share answers for feedback while keeping source code private. Source snippets for model review and source sent for execution are distinct permissions. Add a separate opt-in for a cross-interview learning profile. Without it, use history from the current interview only. An opt-in profile stores candidate-visible concepts with evidence and allows correction or deletion.

Show the fields, destination and purpose before online coaching begins. Candidates can expand or reduce sharing later. Never upload old drafts or offline edits merely because connectivity returns. On reconnect, preview pending changes, check account and revision, and let the candidate select what to sync. A second device resumes the shared interview. Code or private notes that the candidate kept local remain accessible on the original device. Revoking consent prevents new use of affected evidence. Explain that deletion of provider copies already transmitted follows the provider retention agreement.

Use private tables for work, receipts and raw evidence. Expose only approved owner-scoped views or authenticated functions. Apply row-level security to any exposed records and room-specific authorization to private Realtime channels. Keep service credentials out of both clients. Strip model keys, hidden tests, raw prompts, code and outputs from operational logs. Run retention cleanup on a schedule, including idle accounts. Agree on retention before launch. A proposed starting policy keeps shared interviews for 30 days after inactivity and only the approved result summary after grading. The execution service deletes raw source and sandbox artifacts under the shorter policy in [Hosted code execution](code-execution.md). Show the expiry in the UI. [Data API security](https://supabase.com/docs/guides/api/securing-your-api) · [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)

Atomically reserve one quota unit per accepted billable action. Persist its owner, command key, canonical fingerprint and outcome. Separate model tokens, judge resources and user-visible allowance. Bound model selection and review calls by task, token count, total cost and deadline. Duplicate deliveries can repeat provider work after an ambiguous timeout. Reuse the same provider idempotency key where supported. Otherwise record an uncertain outcome and reconcile, or return an authored fallback within budget. A unique database effect key prevents a second user charge or second published result. It cannot guarantee exactly-once external billing.

Workers claim jobs with a lease and generation. Delay acknowledgement until the state change commits. Retry transient errors within the deadline. After the retry limit, preserve the failure record, stop dispatch and show the available local fallback. Check consent, cancellation and evidence revision before dispatch and before publishing. A late critique of an older answer belongs only to that answer’s history. A late critique after deletion must be discarded. A run canceled after dispatch can still consume compute.

## Immediate feedback and quality

The clients run cheap deterministic checks as the candidate submits. They can report a specific mismatch, a missing required field, or an unresolved connection in a diagram. They must not label a design incorrect based on length, keyword presence, or one preferred implementation. Preserve the candidate's text during retries and let them continue when a model is unavailable.

For model review, supply the pinned question, selected criterion, submitted answer and permitted evidence. Require structured feedback with a criterion, evidence reference, observation and one follow-up. Accept a quoted passage only when it occurs in the submitted revision. Check diagram element references against that checkpoint. Reject unsupported claims about executed code or hidden test contents. Validate provider output before display. Show an authored follow-up when output fails validation. Mark subjective design critique as coaching feedback. Keep that result separate from a judge score.

Measure local response time, admission latency, first useful feedback, total review time, citation failures, stale results, duplicate handling, sandbox failures and spend per completed interview. Proposed targets are 150 ms p95 for local structural feedback, one second p95 for a hosted receipt, and ten seconds p95 for a model critique. Benchmark these on agreed devices and network profiles. Display pending status immediately and preserve local feedback when the target is exceeded.

## Implementation and acceptance

| Existing location | Change |
| --- | --- |
| `shared/coaching/harness.ts` | Reuse case identity and recommendation rules. Add versioned interview events, branching, evidence selection and feedback shapes under `shared/coaching/`. |
| `site/src/hosted-session.js`, `site/practice/` | Reuse browser account sign-in. Add event submission, receipt replay, session list, recovery and sharing previews. Connect each practice stage to the same client contract. |
| `apps/desktop/src/main/`, `apps/desktop/src/renderer/` | Add a hosted interview client independent of the local MCP connection. Keep credentials in the main process. Feed verified state changes into the same session and stage views. |
| `supabase/functions/coach-turn/`, `supabase/functions/interview-mcp/` | Keep old contracts. Place new interview actions under a versioned function. Reuse request limits, authentication, rate checks and ownership patterns. |
| `supabase/migrations/` | Add the new state, queue permissions, transaction functions, uniqueness rules, cancellation checks, retention and cleanup. Reuse pinned practice content and checkpoint records where the account already owns them. |
| Judge and provider adapters | Give each adapter a strict request and response type. Inject fake adapters for replay, failure and cancellation tests. Route trusted execution through the separate judge specification. |

1. Replay a complete coding interview with wrong output, prediction, edit, corrected run, complexity discussion and summary. Repeat with an execution error and an infrastructure timeout.
2. Complete a staged design interview with one partially supported answer, one valid alternate design and one conflicting requirement. Check that revisions change the follow-up and preserve the original feedback.
3. Start on web, reopen on desktop, revise there and read the revision on web. Repeat with the device offline, different accounts, expired login, simultaneous updates and duplicate commands.
4. Stop a worker after dispatch and after database commit. Verify recovery, one visible result, one user charge, and accurate accounting for uncertain provider work.
5. Disable the model, revoke consent during a pending request and delete an interview during a run. Verify local practice, output suppression and retention.
6. Test private row, function, queue and subscription access with two real staging accounts. Confirm the second account learns no data from IDs or notifications.
7. Compare authored and model feedback against independently reviewed transcripts. Include plausible alternate designs, irrelevant answers and ambiguous evidence. Track usefulness, correctness, leakage and unsupported conclusions by question and stage.
8. Run manual browser and packaged desktop interviews against the same staging project. Keep these end-to-end tests outside CI. Run fast graph, schema, ownership and migration checks on every change.

Start service rollout with a feature flag for the whole multi-turn experience. Pin compatible client and graph versions, monitor the acceptance measures and exercise rollback with active interviews. Disabling new admissions should let existing users read or export shared work. The backend should honor in-flight cancellation. Deployment requires a staging project, a configured model provider, a separately verified execution service, and approved quotas.
