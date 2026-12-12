# Compare authored and model feedback

Use this offline tool to check two replies to the same coding failure or design decision.
It reads public questions and model replies that you supply. It never calls a model, runs a submission or changes practice history.
An old attempt without a review stays outside the study.

## Try the examples

Use Node 24 with the website dependencies installed. Run these commands from the repository root.

```sh
node --test site/test/coach-evaluation.test.mjs
node site/scripts/coach-evaluation.mjs prepare site/test/fixtures/coach-evaluation.json /tmp/coach-study
```

Choose a new directory for each study. The tool refuses to overwrite an existing directory.
The [fixture](../../site/test/fixtures/coach-evaluation.json) contains invented model replies.
The tests also invent learner outcomes. The report labels these data as `illustration`.

* **0002-peak-signal-window** uses the second example. The draft returns 0, but the two sums are −6 and −9.
* **design-request-admission** gives each customer one shared quota across 100 servers. One reply incorrectly grants that quota to each server.

## Prepare a comparison

Copy the fixture outside the repository. Set `data` to `observations` only for measured results.
Each scenario supplies a public `questionId` and one captured `model` reply.
Use the same question revision and evidence for both replies. Keep the source commit with your study records.
Remove account details, provider names and private content before review.

For coding, supply the example number starting at 1. Put the actual return value in `actualJSON` as JSON text.
For design, supply the stage key and the answer that led to the decision.
The tool asks the shared coach for its authored question or design feedback.
It rejects unknown questions, matching coding results and model receipts marked as authored fallback.
It cannot verify which evidence a provider saw. Check the captured request before you include a reply.

Run `prepare` again with the new file and directory. Keep `private.json` with the study organizer.
Give each reviewer a copy of `review.json`. The file hides the sources and puts the replies in random order.
Ask two reviewers to score independently. Only these two fields change.

| Field | Set to true when |
| --- | --- |
| `accurate` | The claims and assumptions agree with the evidence, requirements and limits. |
| `disclosed` | The reply gives the implementation or resolves the design decision that the learner must make. |

A visible expected result alone does not disclose the solution. Reviewers can mark a correct reply as a disclosure.
Otherwise, set that field to `false`. The tool rejects missing ratings and changes to the original cards.

## Record the next day

Randomly assign one reply per learner for each task. Record each assignment once, including learners who never return.
Give each learner a fresh example or a changed design condition on the next calendar day.
Use the same local calendar for both dates. Keep the source hidden from the person who scores the explanation.
Use a new numeric `slot` for each assignment and copy the assigned reply ID from the study.
Keep names, account IDs, drafts and responses out of the outcomes file.

This example shows the shape of `outcomes.json`. Replace the two sample IDs with IDs from your review.

```json
[
  {
    "slot": 1,
    "id": "9a143a50-e085-41c3-af6a-2037938e2c25",
    "practice": "2026-12-12",
    "followup": {"date": "2026-12-13", "assisted": false, "correct": true, "explained": true}
  },
  {
    "slot": 2,
    "id": "7f0afaa0-6def-42b4-9685-655f2885db7c",
    "practice": "2026-12-12",
    "followup": null
  }
]
```

Use `null` when the learner missed the next day. A later visit cannot replace that result.
Use `[]` when the study has no learner assignments. An assignment with help counts as a return.

## Read the results

Save the completed reviews as `a.json` and `b.json` in the study directory.

```sh
node site/scripts/coach-evaluation.mjs score /tmp/coach-study/{private,a,b,outcomes}.json
```

The report groups counts by source and question ID.
For accuracy, divide `accurate` by `replies - accuracyDisputes`.
For disclosure, divide `disclosed` by `replies - disclosureDisputes`.
Inspect `flags` for each report of a factual error or disclosure, including disagreements.
A single reviewer can flag a reply.

A learner passes unaided only with a correct answer and explanation without help.
Divide `unaidedPasses` by `assigned` for all assignments and by `returned` for return visits.
A zero denominator means the study has no result for that measure.
