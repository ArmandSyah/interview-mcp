# Interview Workbench product roadmap

**Planning date:** 1 December 2026
**Status:** Proposal for future implementation. Catalog counts describe the reviewed preview at commit `981c3b1`.

Make offline desktop practice a paid feature in future official builds. Keep the public question library and browser practice free. Build a shared cloud judge for both clients. Expand the catalog until candidates can prepare across the same topics and depths as the reference curricula.

## 1. Give the website and desktop app one cloud judge

The website runs public examples locally for Python, JavaScript, and TypeScript. It can send C++, C#, Go, Java, and Rust examples to Wandbox with permission. The desktop preview already grades Python offline. Start cloud grading with **Python and C++**. Python gives us a tested local judge for comparison. C++ gives users of both clients full grading without a local Docker installation. [Browser runner](https://github.com/ArmandSyah/interview-mcp/blob/981c3b1859734b6189e1c8a42000cf546f2cd2f2/site/practice/runner/README.md) · [Desktop guide](https://github.com/ArmandSyah/interview-mcp/blob/981c3b1859734b6189e1c8a42000cf546f2cd2f2/apps/desktop/README.md)

- **User experience.** Distinguish running public examples from submitting a solution for a full grade. Show where code will run before the user sends it. Signing in or activating Pro must never upload existing drafts. Offline desktop practice must work without the cloud judge.
- **Shared contract.** Both clients send the question ID, question version, language, source code, and a submission identifier to one authenticated API. The server selects the grading cases. Both clients receive the same verdict and case results. Distinguish a wrong answer, compilation error, time limit, and service failure.
- **Proposed AWS setup.** Put accepted submissions on an Amazon SQS queue. Start with a dedicated EC2 worker running our own Piston instance. Keep the judge private. Isolate submitted programs from one another, external networks, account data, and billing credentials. Limit execution time, memory, processes, and output. Piston's public API restricts commercial use. Its standard deployment requires privileges unavailable on Fargate. [Piston deployment](https://github.com/engineer-man/piston/blob/master/readme.md) · [AWS container guidance](https://docs.aws.amazon.com/pdfs/AmazonECS/latest/bestpracticesguide/bestpracticesguide.pdf#page=127)
- **Release test.** Submit correct and incorrect Python and C++ solutions from both clients. Compare every verdict for the same question version. Stop a worker during a run and retry the submission. A retry must produce one recorded result and consume at most one allowance. A service failure must not become a failed grade. [SQS delivery behavior](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)

## 2. Expand coding coverage and remove accidental repetition

The reviewed catalog contains **370 coding questions**. Of these, **32** have at least one pattern tag containing `window`. That count flags candidates for review. It does not establish that all 32 are duplicates. One confirmed pair asks for the longest consecutive sequence in which each category occurs at most *k* times. One question uses events. The other uses lessons. The solution decision and return value are the same. [Event question](https://github.com/ArmandSyah/interview-mcp/blob/981c3b1859734b6189e1c8a42000cf546f2cd2f2/problems/catalog/0001-category-burst-window.json) · [Lesson question](https://github.com/ArmandSyah/interview-mcp/blob/981c3b1859734b6189e1c8a42000cf546f2cd2f2/problems/examples/0012-training-mix-segment.json)

| Goal | Proposed measure |
| --- | --- |
| Coding curriculum parity | Map every distinct learning objective in NeetCode 250 and LeetCode Top Interview 150 to a reviewed Workbench question. Count overlapping objectives once. Publish covered objectives and remaining gaps. |
| Library breadth | Aim for **1,000 accepted original coding questions in total**. Report difficulty, technique, and question family alongside the total. Full LeetCode catalog parity requires a separate comparison against its full library. |
| First-week experience | Offer **Core 40** as an optional starting sequence within the larger library. Put deliberate variants behind **Practice this technique**. Preserve question IDs, saved solutions, and access to older variants. |

Start with the existing 370. Group them by input, required output, constraints, and the decisions needed to solve them. Use titles and tags to find candidates, then compare the actual solutions. A fixed-size sum and a variable-size frequency limit teach different decisions. Changing the nouns in a prompt does not. Write the next 50 questions against verified gaps. Use familiar language, numbered examples, separate input, output, and explanation, and a concrete call with its expected return.

Use external curricula to identify techniques, difficulty progression, and omissions. Write original prompts, examples, tests, diagrams, and explanations. [NeetCode 250](https://neetcode.io/practice/practice/neetcode250) · [LeetCode Top Interview 150](https://leetcode.com/studyplan/top-interview-150/)

## 3. Grow from five to 100 system design questions

The preview contains a URL shortener, API rate limiter, notification service, chronological feed, and object storage service. Aim for **100 accepted original system design questions in total**. Cover product systems, storage, distributed infrastructure, data processing, search, and developer tools. [Existing system design catalog](https://github.com/ArmandSyah/interview-mcp/blob/981c3b1859734b6189e1c8a42000cf546f2cd2f2/server/design/catalog.py)

Commission **20 new questions** in the first batch. Start with ticket reservations and webhook delivery. These six topics illustrate the depth expected across that batch.

| System design question | Interview decision |
| --- | --- |
| Design a ticket reservation service | Two buyers request the last seat. What happens if payment succeeds just after a hold expires? |
| Design a webhook delivery service | A receiver processes an event, but its acknowledgment is lost. What should each side do? |
| Design a file synchronization service | Two devices edit the same file offline. How does each device recover the changes? |
| Design a chat service | A device reconnects. Which message ordering guarantees can it expect? |
| Design a search autocomplete service | How quickly should new queries affect suggestions while users type? |
| Design a metrics service | How do storage and query costs change as customers add distinct label values? |

Each question needs an original prompt, explicit scale assumptions, two staged follow-ups, an editable diagram, and a worked design available after the attempt. Use PlantUML for authored figures where useful. Bundle required figures for offline use. The rubric should explain what earns credit and accept multiple designs when their trade-offs satisfy the requirements. Use Hello Interview, Mikhail Smarshchok, and Jordan Has No Life to identify topics and follow-up depth. [Hello Interview guided practice](https://www.hellointerview.com/practice/overview) · [Jordan's system design walkthrough](https://www.youtube.com/watch?v=iYIjJ7utdDI)

## 4. Use independent agents to challenge each draft

| Reviewer | Evidence required before acceptance |
| --- | --- |
| Blind solver | Give the reviewer only the prompt and public examples. Require a solution and a list of assumptions. Send the draft back if the grader depends on an unstated rule. |
| Grader reviewer | Write an independent reference solution and plausible wrong answers. Find an input that exposes each wrong answer. Check that the grader catches it. Compare small inputs against brute force where practical. |
| Duplicate reviewer | Name the closest existing question. Compare the contracts and solutions. Identify the new decision the candidate learns, or recommend grouping the question as a variant. |
| System design interviewer | Present two defensible architectures and a concrete failure scenario. Challenge the rubric wherever it rejects a design that meets the stated requirements. |

Track each finding by question ID and revision. Fix the prompt before changing tests that expose an unstated requirement. Rerun affected reviews after edits. Count a question toward the targets only after its examples, answer, grading checks or design rubric, and duplicate review agree.

## 5. Sell one Pro plan across both clients

| Plan | Proposed offer |
| --- | --- |
| **Free** | Public coding and system design questions, browser practice, and a small cloud grading trial for signed-in users. |
| **Pro, USD 10 per month** | The official offline desktop edition, downloadable question updates, cloud submissions, hosted coach reviews, and guided design follow-ups with worked designs. One account covers the website and desktop app. |

**Offline activation.** A subscriber activates once and receives a signed license covering the paid period. The app verifies it locally after disconnect or restart. A subscriber with an offline computer can download a license file on another device and transfer it. Test renewal, expiration, and restart with the network disabled.

**Cancellation and existing users.** Cancellation stops renewal. Access continues through the paid period. After expiration, users can open and export their existing code, notes, and diagrams. Apply the new terms to future Pro builds. Honor existing previews and perpetual pack licenses.

**Billing and costs.** Reuse the tested Paddle sandbox checkout. Live merchant approval and a public paid launch are separate milestones. Meter cloud submissions and hosted coach reviews separately, and show both balances. At Paddle's published standard fee, a USD 10 tax-free charge leaves about USD 9 before infrastructure, model use, refunds, and support. Measure active-user cost before setting allowances or offering annual pricing. [Existing subscription proposal](https://github.com/ArmandSyah/interview-mcp/blob/981c3b1859734b6189e1c8a42000cf546f2cd2f2/docs/subscription-options.md) · [Sandbox payment test](https://github.com/ArmandSyah/interview-mcp/blob/981c3b1859734b6189e1c8a42000cf546f2cd2f2/docs/deployments/2026-11-06-billing.md) · [Paddle pricing](https://www.paddle.com/pricing)

## First implementation milestones

1. **Catalog.** Audit the existing questions and publish the coverage map. Commission 50 coding questions and 20 system design questions against the gaps. Apply the independent reviews before release.
2. **Cloud grading.** In parallel, deliver Python and C++ grading from both clients. Verify matching verdicts, retry behavior, and actual cost per submission.
3. **Paid desktop.** Test checkout, license transfer, offline restart, renewal, and cancellation on a clean Windows installation. Verify that expired users can still export their work.
4. **Paid pilot.** Invite a small cohort once grading and activation pass. Use measured costs and usage to set the two allowances. Track catalog growth against the coverage map as additional batches ship.
