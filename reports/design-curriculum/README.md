# System design question review

This revision adds 131 questions to the five original questions. Each new question has two follow-ups, an editable starter diagram, assessment criteria, and a worked design. In the browser, candidates can reveal the worked design after they save a checkpoint with notes or a diagram. Desktop shows it after they finish the session.

| Questions | Review |
| --- | --- |
| Product systems and data services | [Product and data](product-and-data-review.md) and [data operations](data-operations-review.md) |
| Physical systems | [Physical systems](physical-review.md) |
| Infrastructure | [Infrastructure](infrastructure-review.md) |
| Community products | [Community](community-review.md) |
| Research and public services | [Research](research-review.md) |
| Operations | [Operations](operations-review.md) |
| Recommendations and discovery | [Discovery](discovery-review.md) |

The reviews cover all 131 new question IDs. Each row describes a design choice or failure case for an interviewer to discuss. Review notes record issues found during drafting. The current question files contain the resulting edits.

To repeat the browser check, build and serve the site. From the site directory, set `DESIGN_STUDIO_URL` to the local design studio URL. Run `node test/design-curriculum-manual.mjs`. It opens each question, reveals the follow-ups, inserts the starter diagram, saves a checkpoint, and checks the worked answer for each new question.
