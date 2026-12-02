# A guided system design interview

Give candidates one interview question to answer at a time. Keep their earlier decisions and diagram available as they move between steps. Give feedback on the submitted answer while they can still revise it. Website and desktop should use the same question revision, evidence rules, and stage order. An account is optional for local practice. A candidate can enable the online interviewer for a session.

## What the current screen asks the candidate to do

The supplied image shows **Design a URL Shortener**. The candidate sees two examples, four requirements, four constraints, and three later scenarios on the left. The right side starts with an empty diagram, a component form, an optional prompt, and several note fields. The candidate can reasonably mistake **Add component** for the first required action. Nothing beside the requirements answer asks them to submit it for feedback.

At revision `9ec0571`, the website saves a draft and named checkpoints. A nonempty checkpoint can reveal a worked design for questions that have one. Desktop offers an optional model review and a local checkpoint review. The local review counts note sections with at least 60 characters. Its own limitation correctly describes that count as discussion coverage. A precise sentence can be short, and a long answer can violate the question. Treat the old counts as historical coverage. Design feedback needs evidence from this candidate’s decision. [Website studio](https://github.com/ArmandSyah/interview-mcp/blob/9ec0571/site/practice/design/studio.mjs) · [Desktop review](https://github.com/ArmandSyah/interview-mcp/blob/9ec0571/server/design/repo.py)

## What to borrow from interview practice

Hello Interview’s framework starts with scope, then establishes the main records and interfaces. The candidate draws an end-to-end path before the interviewer probes a constraint. Its guided practice pairs each stage with feedback. Workbench can adopt that sequence and give candidates freedom to revisit a decision. The platform’s published description establishes how its product works. It does not establish that its automated assessments are accurate. [Delivery framework](https://www.hellointerview.com/learn/system-design/in-a-hurry/delivery) · [Guided Practice](https://www.hellointerview.com/practice/overview)

The creator who matches the supplied examples publishes as **Jordan has no life**. His public catalog includes separate walkthroughs for URL shortening and request admission. His introductory video labels a chapter on conducting the interview at 2:01. Offer these as further study after an attempt. The links establish the topics and creator attribution. The exercise wording, timing, sample answers, and scoring choices below are Workbench proposals. [Interview chapter](https://www.youtube.com/watch?v=iYIjJ7utdDI&t=121s) · [URL shortener](https://www.youtube.com/watch?v=xFeWVugaouk) · [Rate limiter](https://www.youtube.com/watch?v=VzW41m4USGs)

## What one practice session looks like

Open the question on **Scope**. Show the situation, one prompt, and an answer box. Put supplied limits under **Question details**, accessible at any time. Show each new failure scenario when the interviewer introduces it. Keep a link to the whiteboard throughout. At the drawing stage, expand the board and retain the earlier answer nearby.

| Step | What the candidate does | What the interviewer can ask next |
| --- | --- | --- |
| 1. Scope | Describe the people using the service, their outcomes, and a boundary. Ask a clarification or record an assumption. | What must the publisher be able to change after printing the poster? |
| 2. Data | Name the records and the party that can change each record. Sketch the minimum state needed for a decision. | Which record says whether this link can still redirect visitors? |
| 3. Interfaces | Describe one request or event, response, and relevant error. A job, stream, command, or physical acknowledgement can be the interface. | Who may disable a link, and what does a successful reply promise? |
| 4. Request path | Trace a request or event from entry to result. Draw and label its components, or give an ordered text account. | Trace a scan of the poster from a new phone. Which step chooses the destination? |
| 5. Capacity and failures | Estimate a load that affects the design. Respond to a question-specific change. Revise the diagram or explain a different design. | One campaign receives 30% of the redirects. What becomes busy first, and what measurement would show it? |
| 6. Review | Summarize a decision, its cost, an unresolved risk, and the observation that would change the design. | If the team could test one assumption before launch, which would you choose? |

The six-screen workflow in this branch applies to the entire catalog in both apps. The URL shortener examples illustrate the decisions a candidate makes. Proposed additions include evidence-based online review, clarification dialogue, and numeric estimates with feedback. The sequence is a default. **Previous**, **Next**, and the short step list permit deliberate movement. Save when the candidate edits, navigates, or closes a step. Mark a skipped step as **Skipped**. Optional time guidance uses the question’s existing budget. Time expiry never discards work or locks the next screen. Provide a final **Finish interview** action distinct from leaving the session.

**Ask a clarification** shows an authored answer about the current question when one exists. For a rate limiter, distinguish “100 requests per second per customer across servers” from choices the candidate must make about time windows and bursts. A question with no supplied answer invites the candidate to state an assumption. The online interviewer may ask the candidate to justify an assumption. It cannot silently introduce a requirement into the pinned exercise.

## Submit an answer and get feedback

1. The candidate writes, draws, or enters a trace. They select **Check answer**.
2. The app saves a revision of the current stage. It acknowledges the saved input immediately.
3. Local checks can return a result immediately for explicit numbers, units, ordered decisions, or selected scenario outcomes. An open explanation can receive an authored self-check.
4. If the candidate enabled online review, the service evaluates the selected answer and diagram evidence against this stage’s criteria.
5. The reply cites the candidate’s words or points to a selected component. It names one decision to revisit and asks one next question.
6. **Revise** returns focus to the relevant answer or diagram. **Continue** advances even when the feedback is pending or the coach asks for more detail.

Label the source **Local check**, **Self-check**, or **Online feedback**. An authored self-check can ask “Where does your design enforce owner-only changes?” It cannot claim the candidate omitted that rule. A local unit calculation can report a concrete discrepancy. An online interpretation must identify the text or diagram evidence behind it. For ambiguous diagrams or an unrecognized viable answer, ask a clarification. The candidate can flag feedback against a specific criterion.

On an empty submission, preserve the draft and request a response. Accept a diagram or text when either expresses the decision. Source failures leave the local action available. On stale responses, display the earlier answer revision in history. Do not silently replace feedback on the edited answer. During delayed feedback, show a pending status and allow navigation. Responding to the online interviewer explicitly shares only the approved stage evidence.

### Example A. URL shortener

**Scope prompt.** “What can a publisher and a visitor do with the printed link? What behavior would the visitor expect after the publisher disables it?”

**Candidate.** “The publisher creates a link. Scanning it takes visitors to the destination.”

**Possible online feedback.** “You described creation and the visitor’s first scan. You wrote ‘takes visitors to the destination.’ What should a second visitor see after the owner disables the link?” The follow-up tests an outcome the question asks the candidate to define.

**Candidate revises.** “Only the owner may disable it. Once disabled, a visitor gets an unavailable page within 60 seconds.” The stage records the proposed deadline. An interviewer can later ask whether every cache and client can honor that promise.

**Capacity check.** Supply 20 million redirects per day and a peak of five times the average. Accept approximately 231 redirects per second on average and 1,157 per second at peak. If a candidate enters 231 in the **Peak requests per second** field, show their value and the fivefold multiplier. Accept an explicit rounding convention, such as 230 and 1,150. This calculation establishes load. Choosing a cache requires another argument.

**Deep dive.** Given a one-minute disable deadline, the candidate says an edge cache retains a location for five minutes and receives no invalidation. Ask them to trace a scan two minutes after disable. A bounded cache lifetime can work if downstream caches honor the deadline. A timely, acknowledged invalidation scheme can also work if its failure policy preserves the bound. A fresh authoritative read is another option. Ask which latency and availability costs their decision incurs.

### Example B. API rate limiter

**Prompt.** “A customer has one request left. Two servers check it at once. Show the decision on each server.”

**Candidate.** “Each server reads one, admits its caller, then writes zero.” If the candidate entered **admit, admit** in the two decision fields, the local check can demonstrate that two admissions consume a single remaining unit. It needs no model.

**Possible online feedback.** “You wrote ‘reads one’ before either server writes. At what operation does one server gain the last unit?” Accept an atomic conditional update. Also accept disjoint leased permits if the allocation prevents duplicate ownership and has an explicit rule for expired leases.

**Changed constraint.** Disconnect one availability zone from the shared counter. Candidates can reject new requests there or spend previously reserved permits within their allocation. Ask what each caller sees and what happens when permits run out. A claim to enforce a strict global limit while every isolated zone independently spends the whole limit warrants a counterexample. Ask for a clarification when the proposed quota allows a different burst or window.

### Example C. A physical system

For **Design a Refrigerated Shipment Monitor**, ask which shipment owned a sensor when it recorded an offline reading. Accept a timeline of sensor assignments or an immutable shipment assignment captured with each reading. The design must explain what happens when the assignment is uncertain. The deep dive introduces a corrected temperature that invalidates a report. Ask who receives the correction and how they distinguish it from the original. A text timeline can carry that evidence without an architecture drawing. [Question source](https://github.com/ArmandSyah/interview-mcp/blob/9ec0571/server/design/curriculum/operations.json)

## Store the design the candidate actually submitted

A session belongs to one question revision and one local workspace or authenticated owner. It contains zero or more stage submissions. Each submission holds the stage ID, answer revision, and evidence actually submitted. Diagram evidence references an immutable checkpoint plus selected element IDs. An answer can be submitted without a diagram. A diagram-only response can reference a checkpoint without text.

Keep the active step, autosaved text, drawing, hint history, and submission history separate. A check captures an immutable copy. Revising creates a new answer revision. Repeating the same check reuses its result while the evidence and review rules are unchanged. Two devices that edit the same online stage must surface both conflicting drafts. Resume the last explicit step after a reload. On a second device, resume only evidence the candidate chose to sync. Never silently replace a private local attempt with a cloud draft.

For old browser drafts, retain the `iw.design.v1.` record and named checkpoints. Map existing notes by key. Preserve the drawing, hints, and creation order. Create stage state on first guided use. Prior notes without a submission remain drafts. Desktop should use the pinned question snapshot and the existing immutable checkpoints. Preserve completed sessions and historical reviews in their original format. If a legacy browser record lacks a question revision, label that fact and retain the original record before creating a new guided attempt.

## Fit every question to the interview

At `9ec0571`, the browser export contains 136 system design questions. All six rubric keys exist. Of these, 131 contain a starter drawing, two scenarios, and three or four worked-design paragraphs. The five original exercises have three scenarios and lack both a starter diagram and a worked design. A missing worked design must never prevent a candidate from reaching the recap. Keep every authored scenario accessible in practice or subsequent review. [Source catalog](https://github.com/ArmandSyah/interview-mcp/tree/9ec0571/server/design) · [Browser export](https://github.com/ArmandSyah/interview-mcp/blob/9ec0571/site/practice/design/briefs.json)

Create a versioned question guide keyed by question ID and revision. Each stage needs a distinct prompt, accepted evidence, one discriminating case, defensible alternatives, an optional hint, and feedback rules. Reference existing scenario and criterion IDs. Mark a fact as supplied, revealed later, or deliberately left open. Authors can distinguish a hard constraint from an example architecture. The content gate should reject an exercise that grades an obligation the candidate never saw.

Use the current requirements note on **Scope**, data note on **Data**, and API note on **Interfaces**. Show the diagram on **Request path**. Bring capacity, failure, and tradeoff notes into **Capacity and failures** with their labels intact. Use evidence from these steps for **Review**. For data pipelines, describe events and acknowledgements. For physical systems, include physical actors and distinguish a command receipt from a confirmed action. For discovery systems, test eligibility and measurement choices. Preserve the candidate’s original terminology when it satisfies the stated behavior.

Keep the six stage names in shared code for both clients. Store authored prompts and criteria in the catalog. Give each criterion an evidence type, revision, and examples of acceptable variation. Build distinct examples for all five originals. Use the existing authored follow-ups for the other 131. Count only a question whose stage review has passed editorial and scenario checks as ready for guided practice.

## Controls and acceptance tests

At desktop widths, place the active prompt and response side by side with the diagram when appropriate. On small screens, show one reading column and a persistent link to the board. The active answer and **Check answer** must stay reachable with the keyboard. Support an ordered text trace as an alternative to pointer drawing. Label diagram element endpoints for screen readers. Announce saved and pending states once. Focus the step heading after navigation and the answer after **Revise**. Restore the answer and scroll position when the candidate returns.

| Test | Expected observation |
| --- | --- |
| First visit, URL shortener, desktop and narrow browser | The title, active prompt, answer control, and check action are reachable. Future scenarios stay collapsed until requested. |
| Submit a partial answer and revise it | Feedback cites that revision. A later reply for its earlier revision stays in history. A short valid answer can satisfy the criterion. |
| Enter 231 as the shortener’s peak rate | The local check identifies the field, units, expected range, and multiplier. The candidate can revise with no network. |
| Admit both callers to the last quota unit | The local trace identifies two admissions against one remaining unit. A viable leased design receives a follow-up about allocation bounds. |
| Skip, return, close, and reopen | Preserve the stage, text, graph, and revealed scenario. Skipped and checked stages have distinct labels. |
| Import one old browser draft and one completed desktop attempt | Preserve historical content and diagrams. New check history starts empty. Existing note length never becomes a correctness grade. |
| Verify all 136 guides | Check prompt ownership, references, scenario ordering, and at least two materially different defensible responses where the exercise permits alternatives. |
| Turn off the network or decline coaching | The candidate can finish the exercise and receive local checks or authored self-checks. Private drafts stay on the device. |
| Simulate two devices and a late reply | A scene change, account switch, or competing draft cannot attach another answer’s feedback to the active revision. |
| Observe new and experienced candidates | Measure time to first answer, whether they find feedback, and whether they can explain their revision. Investigate discrepancies between model feedback and independent interviewers. |

For the online review, test at least a concise valid answer, a different valid architecture, a plausible answer that breaks a stated constraint, and an ambiguous answer. Have reviewers identify supported evidence and plausible alternative interpretations before comparing model judgments. Measure unsupported claims, rejection of valid alternatives, feedback latency, and whether a revision answers the question asked. Report these by question family and stage. A successful network request says nothing about review quality.
