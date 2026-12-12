# System design additions for 12 December 2026

All three questions use the Free tier. Each has a new ID and its own revision.
The [question records](../../server/design/curriculum/service-patterns.json) include editable diagrams, two follow-ups, three hints and a worked design.

| Question ID | Topic reference | Difference from the existing catalog | Worked check |
| --- | --- | --- | --- |
| `design-distributed-cache` | [Distributed cache](https://www.hellointerview.com/learn/system-design/problem-breakdowns/distributed-cache) | The build cache tests whether inputs match. This question tests simultaneous cache misses, expiry and a change of owner. | At 8,000 lookups per second, 640 callers can share an 80 millisecond fetch. |
| `design-trending-videos` | [YouTube Top K](https://www.hellointerview.com/learn/system-design/problem-breakdowns/top-k) | The season leaderboard keeps cumulative scores. This chart drops one minute at a time and must combine regional counts. | A video with 90 views in each region beats videos with 100 views in only one region. |
| `design-price-tracker` | [Price tracking](https://www.hellointerview.com/learn/system-design/problem-breakdowns/camelcamelcamel) | The delivery question starts with an existing message. This question asks which price changes create a message. | A watch at $80 alerts on $95 to $80, stays silent at $75 and alerts again after $90 falls to $79. |

## Reuse terms

For each row, the reference identifies the topic only. [Hello Interview's terms](https://www.hellointerview.com/terms) restrict reuse of its materials.
No permission to redistribute those materials is assumed. The prompts, examples, diagrams, checks and worked designs are original to this repository.

## Verification

Run `node site/test/guided-catalog.test.mjs` with Node 24 after exporting the catalog.
The checks compare equivalent rates and changed rates. They also check the prediction and worked answer against the same question.
The [browser check](../../site/test/design-curriculum-manual.mjs) exercises each guided step, both prediction choices, the editable diagram and the saved checkpoint.
