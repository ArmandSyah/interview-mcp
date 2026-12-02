# Guided interviews and optional online coaching

## Try the guided interview

Open **System design** in the browser or desktop app. Select any question. Start with **Scope**, then work through **Data**, **Interfaces**, **Request path**, **Capacity and failures**, and **Review**. You can revisit earlier decisions. The full workspace remains available for drawing and freeform practice.

Every question in this revision has its own data example, interface example, decision scenario, and prediction with an explanation. Try the rate limiter with two servers competing for one remaining request. On the data step, describe who can spend that unit. Compare your answer with the example. On the review step, predict an outcome and try the other choice. Both choices give immediate feedback. The open-ended comparison leaves room for a different viable design.

The shared guide builds the six steps from the question attached to the session. A catalog check requires a matching reviewed prediction for every shipped question revision. A session from a different revision can continue with the requirements and rubric it already contains. [Shared guide](../../shared/design/guided.mjs) · [Catalog check](../../site/test/guided-catalog.test.mjs)

## Run an online interview

Candidates can start an account-owned interview on the website and resume it in the desktop app. Both clients use the same two Supabase Edge Functions. Postgres stores the transcript and pending work. A separate worker runs Python grading cases. Model feedback is optional. See the [setup and end-to-end test](deployment.md).

| Design decision | Implementation reference |
| --- | --- |
| Use one account-owned interview across the web and desktop. Save candidate events, prompt decisions, evidence, and revisions in Supabase Postgres. Workers claim pending jobs in Postgres with a time-limited lease. | [Online session, graph, API, and failure handling](online-coaching.md) |
| Give a candidate an immediate local response to a prediction. Offer optional online feedback on the actual submitted text or diagram. Require the reviewer to point to evidence before making a claim. | [Interaction research, examples, accessibility, and evaluation](guided-practice.md) |
| An authenticated Edge Function accepts a run. A trusted dispatcher sends it to a disposable, restricted execution environment. Return the result to either app and to the coach only when authorized. | [Online judge, sandbox requirements, and qualification](code-execution.md) |

A useful staging exercise follows one candidate across devices. On the web, submit a rate limiter design that reads a count and increments it later. Ask the online interviewer to review that answer. It should quote the two separate operations and ask what happens if the requests overlap. Open the same interview on desktop and replace that decision with a conditional decrement. The next review should address the new guarantee. Earlier feedback should still identify the original answer. Retrying the submission must produce one visible review and one charge.

For coding, the same session can request an authorized run, ask for a prediction about a failed case, then compare that case after an edit. A network failure must leave the saved draft available. A failed execution service must produce an infrastructure error. The candidate's submission should not receive a wrong-answer verdict for that failure.
