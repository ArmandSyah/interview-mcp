# Interview Workbench product review and human test plan

**2 December 2026.** Fix question discovery first. Test whether a candidate can explain a failed case today and solve a related case unaided tomorrow. Use that result to decide whether to sell hosted coaching and buy traffic.

## Where friends can test now

Use the **anonymous friends preview** for the volunteer sessions. It runs Python, JavaScript, and TypeScript examples in the browser. Use the same browser profile to resume saved work. The home page includes captioned demonstrations of both bank questions. [Open the pilot](https://armandsyah.github.io/interview-mcp/previews/friends/) · [Deployment record](https://github.com/ArmandSyah/interview-mcp/actions/runs/46903182899)

| Environment | What it supports |
| --- | --- |
| Friends preview on GitHub Pages | Public link for coding, mobile design, and return visits. The preview has its own storage keys and uses no accounts, cloud workers, or billing. |
| Local test stack | Disposable accounts, Supabase Auth, PostgreSQL, Edge Functions, and a Python worker. The release tester runs cloud and payment checks here. Friends cannot reach this stack through the preview. |
| Public site and production Supabase | The project inventory showed one hosted Supabase project, used by the public site. GitHub listed the Pages environment. A separate hosted backend for staging was not found. |

The [implementation is in draft PR #95](https://github.com/ArmandSyah/interview-mcp/pull/95). It groups 370 coding questions under 22 topics and keeps the original tags searchable. It adds local resume links, a mobile design answer field, and prediction history. The paid debrief lets a candidate select evidence from a finished interview and export it. Its practice prompt comes from that question’s bank revision. Failed service requests release the candidate’s grading allowance.

Chromium verified the published coding and design routes. The local cross-device test verified a wrong Python result, a corrected six-case submission, and shared answers on web and desktop. A disposable entitlement permitted the test to export two selected design answers and open the related bank question. The public pilot also includes a sample debrief. Open it after the unaided task because it reveals a worked example. [Sample debrief](https://armandsyah.github.io/interview-mcp/previews/friends/#debrief-preview)

**Design debrief.** In a local test of **Design an API Rate Limiter**, the bank asked how many requests a disconnected zone could accept. The first selected answer rejected all requests. The second reserved four permits. The exported comparison explained these two limits and quoted the corresponding shared answers. The service required model consent. Reopening the comparison used zero additional review units.

**Worker interruption.** A release test stopped the local worker after it claimed a submission. After the heartbeat expired, a duplicate request recovered the original run. A new submission received an unavailable response. The replacement worker finished the original revision. Two claims produced one run, one grade, and one used allowance. A second account received a 404 when it requested the first account’s run.

**Desktop upgrade.** A Linux test opened the published `fa34425` Debian package and the `40e1e74` candidate package against the same disposable profile. The candidate retained the attempt, grade, revisions, design notes, diagram, and checkpoint. Offline Python passed six cases after the upgrade. A separate browser profile opened the exported design on the same computer. Windows CI also passed its installer and reinstallation checks. [Windows installer check](https://github.com/ArmandSyah/interview-mcp/actions/runs/46905878063)

**Coach comparison.** On the all-negative bank example, the original coach asked which adjacent pair the candidate visited last. The revised prompt tests whether any valid window produced zero. Earlier saved predictions keep their original prompt. A local Supabase review used the same prediction with the installed Ollama model. The facilitator has both outputs for blind review.

Volunteer results, seven-day returns, and paid operating costs are still unknown.

**Moderator materials.** Use these bank links for invitations. Use the pilot guide for the session script, result sheet, and release checks. [Coding task](https://armandsyah.github.io/interview-mcp/previews/friends/practice/?campaign=interview-club#0002-peak-signal-window/python) · [Design task](https://armandsyah.github.io/interview-mcp/previews/friends/practice/design/?campaign=design-group#design-link-aliases) · [Pilot guide](https://github.com/ArmandSyah/interview-mcp/blob/feat/practice-product-review/docs/friends-pilot.md)

## Evidence at the start of the review

| Surface | Evidence on the review date | Product decision |
| --- | --- | --- |
| Public browser | A fresh Chromium session at 390 × 844 showed 370 coding questions. The Topic menu contained 852 choices, including “All topics.” The design index linked to five briefs. | Use the published question link for recruitment. Check it again after each deployment. [Coding library](https://armandsyah.github.io/interview-mcp/practice/) · [Design studio](https://armandsyah.github.io/interview-mcp/practice/design/) |
| Merged source | The merged build has 136 guided design questions. The project reports cross-device coding and design tests with a local Supabase stack. The latest source still builds the topic menu from every distinct tag. | Reuse the guided stages, account sessions, and saved answers. The new work is discovery, revision comparison, and testing with candidates. [Guided design](https://github.com/ArmandSyah/interview-mcp/pull/88) · [Cross-device verification](https://github.com/ArmandSyah/interview-mcp/pull/89) · [Topic menu in main](https://github.com/ArmandSyah/interview-mcp/blob/b65ed1ac1b2d4764fdec3c3831eaefb13c09f7a2/site/practice/practice.mjs#L43) |
| Downloads and deployment | The newest preview has Windows and Linux packages with offline Python. Its release notes mark hosted execution unavailable. The newer public website deployment was queued during inspection. | Put the build, supported languages, and last successful check beside each advertised capability. Verify the public URL and each advertised installer before expanding the campaign. [Desktop release](https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-online-preview.fa34425) · [Pages deployment](https://github.com/ArmandSyah/interview-mcp/actions/runs/46891324732) |
| Hosted judge and coach | The sole open pull request, #92, proposes AWS Fargate for the Python WebAssembly judge. The separate coach integration accepts one shared public example. | Prove Python end to end first. Treat hosted Piston for other languages as a separate milestone, with its own isolation review and cost measurements. Keep grading available independently of coaching. [Judge PR](https://github.com/ArmandSyah/interview-mcp/pull/92) · [Coach integration](https://github.com/ArmandSyah/interview-mcp/pull/87) |

## What to build and how to decide

| Order | Change | How to decide whether it helped |
| --- | --- | --- |
| 1. Find a question | Show familiar topics in the filter. Map “1 D Dynamic Programming,” “1d dp,” and “1d dynamic programming” to one choice. Keep detailed tags and aliases searchable. Preserve question IDs, links, drafts, and grades. | Give five candidates a topic and time limit. Count how many find a suitable question unaided within one minute. Compare against the current menu. |
| 2. Start or resume | On first visit, offer one short coding task and one design decision. On return, show the last question, language, and unfinished action. Identify whether it was saved in this browser or shared with the account. | Open an older draft and a signed-in session. Ask where each will be available tomorrow. Verify that signing in alone sends no local draft. |
| 3. Make the first design answer reachable | On the public phone layout, the first component button began 1,744 pixels down the URL-shortener brief. The first notes field began 2,156 pixels down. Route the question link to the merged guided view. Keep the full studio one action away. | On a phone, ask for one requirement before drawing. Check whether the candidate can enter it, revisit the brief, and resume after a reload. [Try the guided mobile question](https://armandsyah.github.io/interview-mcp/previews/friends/practice/design/#design-link-aliases) |
| 4. Make a result worth revisiting | Extend the failed-case view with a compact history showing the prediction, the run it described, and the correction. Offer one related exercise after a rerun. An old attempt without a prediction still shows its recorded result. | On the next day, give the candidate a fresh example. Record whether they can predict its result and explain the relevant decision without a hint. |
| 5. Make hosted failures recoverable | Show whether a submission is queued, running, graded, or unavailable. Associate each result with the submitted revision. Show whether a retry consumed an allowance. Display language availability before submission. | Stop a staging worker after it accepts a job. Retry and edit the draft while waiting. Expect one final result for the original revision and at most one charge. A service failure consumes zero allowance and records no failed grade. |

For the judge pilot, record queue wait, execution time, service failures, duplicate charges, and cost per completed grade by language. Include idle worker cost. For the coach, record time to feedback and cost per completed review separately. Run the same public failure through the authored and hosted coaches. Have a reviewer score factual accuracy, solution disclosure, and the learner’s next unaided explanation without seeing the provider. These measurements can justify a hosted model even when both paths return technically correct advice.

## Premium offer

Start with one optional paid **interview review**. A candidate finishes a mock, chooses the evidence to share, and receives a debrief. Each observation points to one answer, diagram checkpoint, or graded run. The debrief names one decision to practice and opens a related question. For design, compare two saved decisions and explain how each handles the same constraint. Let the candidate export the debrief.

Use two public tasks and a sample debrief to test demand before expanding the catalog. Preserve anonymous examples and the local coach. Honor existing preview and pack rights. The earlier roadmap proposed **$10/month**. Test that price with a clearly labeled pilot and an explicit allowance for grades and reviews. Track purchases, repeat reviews, refunds, and cost per paying candidate. Show earned history and export after cancellation. [Prior pricing proposal](interview-workbench-product-roadmap-2026-12-01.md)

NeetCode already offers AI hints and debugging. Hello Interview offers guided and live practice. Workbench can demonstrate a narrower promise with its own artifacts. Show the original prediction, the corrected run, and a later independent answer. Offer a paid debrief only after candidates can inspect an example of that output. [NeetCode Pro](https://neetcode.io/pro) · [Hello Interview Premium](https://www.hellointerview.com/premium)

## Advertising experiments

Use the bank title as the invitation and link it directly to the exercise. Use the same bank entries for the campaign and the moderated practice sessions.

### Maximum Sum of Consecutive Readings

> The list `signals` contains readings in time order. Choose exactly `size` consecutive readings and add them together.
>
> Return the largest sum you can get. If every possible sum is negative, return the one closest to zero.

The first worked example is `peak_signal_window([2, -1, 4, 3], 2)`. It returns `7` because the last two readings are `4` and `3`. [Open the Python question](https://armandsyah.github.io/interview-mcp/practice/#0002-peak-signal-window/python) · [Bank entry](https://github.com/ArmandSyah/interview-mcp/blob/b65ed1ac1b2d4764fdec3c3831eaefb13c09f7a2/site/practice/questions/0002-peak-signal-window.json)

### Design a URL Shortener

> A publisher prints a short link on a campaign poster. Design a URL shortener that lets the publisher set the destination and lets a visitor open it. Trace one redirect, then explain what changes when thousands of visitors scan that poster at once.

The bank includes this follow-up after the initial design.

> One campaign receives 30% of all redirect traffic. What changes in your design?

[Open the design question](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases) · [Bank entry under `design-link-aliases`](https://github.com/ArmandSyah/interview-mcp/blob/b65ed1ac1b2d4764fdec3c3831eaefb13c09f7a2/site/practice/design/briefs.json)

| Audience and channel | Message and destination | Decision |
| --- | --- | --- |
| Coding candidates in one interview club | Share **Maximum Sum of Consecutive Readings** with the bank prompt above. Link to the Python editor. | Count visitors who edit and run an example, then return on another day. Record any wording they find unclear. |
| Backend engineers in one system design study group | Share **Design a URL Shortener** with the bank prompt above. Show how a candidate revises the design after the traffic follow-up. | Count saved answers, returns, and completed revisions. Check that the public brief matches the recording before sharing. |
| High-intent paid search, after the pilot | Test one narrow query such as “system design mock interview feedback.” Link to a sample debrief and a working exercise on a commercial host. | Compare acquisition cost per paying candidate with observed contribution over the chosen payback period. Include fees, refunds, model use, and execution. Stop at a preset spend cap. [GitHub Pages hosting limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) |

Start with the existing **$0 paid-media pilot**. Use a distinct campaign link per channel. Count one candidate once per milestone. For the first ten volunteers, retain the existing targets of seven saved attempts and at least half of those candidates returning within seven days. Track a meaningful edit, run, or design revision on return as an additional measure. Compare each channel with its own task and cohort. Use voluntary check-ins for local practice. Keep source code, notes, diagrams, and chat out of marketing analytics. [Existing launch plan](https://github.com/ArmandSyah/interview-mcp/blob/b65ed1ac1b2d4764fdec3c3831eaefb13c09f7a2/docs/launch-plan.md)

## Manual human test plan

Recruit ten candidates preparing for interviews. Observe five first sessions of about 25 minutes. Include coding and design candidates, a keyboard or screen-reader user, and a phone user. Ask each participant to think aloud. Give the task without naming the control. Record the first request for help before offering a hint. Run cloud and billing failure checks separately with a release tester and disposable staging accounts. [W3C guidance on involving users](https://www.w3.org/WAI/test-evaluate/involving-users/)

| Who and starting state | Task | Expected evidence |
| --- | --- | --- |
| Candidate, fresh browser, signed out | Find **Maximum Sum of Consecutive Readings** in the bank. Implement the function and run its worked examples. | Record time to find the question and open the editor. For the first example, check whether the candidate can explain the expected return of `7`. |
| Candidate, same question, moderator supplies a draft that returns zero for all-negative inputs | Run bank example 2 with `signals=[-4, -2, -7], size=2`. Revise the draft. Reopen it the next day in the same profile. | The first run returns `0`. The bank expects `-6`. After correction, the candidate gets `-6` and can explain why. Record any hints required. |
| Candidate, phone or usual assistive technology | Open **Design a URL Shortener**. Trace one redirect. Give the candidate the bank’s 30% traffic follow-up. Reopen their saved design. | The candidate finds the answer field, records a decision, and retrieves it. Record missing labels, focus loss, or controls that require a pointer. |
| Candidate, signed-in staging web and desktop | Share one design answer. Keep another draft local. Resume the shared interview on the other device. | The selected answer and its revision appear there. The private draft stays on its original device. The candidate can explain the difference. |
| Release tester, seeded older desktop profile | Install the target preview over the previous build. Disconnect, reopen a draft, run offline Python, then export. | Code, notes, diagrams, and earlier grades survive. Record platform, both build IDs, and whether a fresh machine can open the export. |
| Release tester, disposable accounts A and B | Start an online run as A. Delay the worker, edit the draft, retry, then sign in as B. Resume as A. | B sees none of A’s results. A sees one outcome attached to the original revision. Reconcile the account allowance with the recorded outcome. |
| Release tester, staging coach and billing | Decline sharing, then complete one authorized review. Replay its request. Cancel the plan and advance past expiry. | Decline sends no evidence. The completed review consumes one unit across both requests. Expiry preserves access to prior work and export. |

For each failure, record build, platform, starting state, preceding actions, expected outcome, actual outcome, and whether assistance changed the result. Use synthetic work for screenshots. Treat data loss, cross-account disclosure, an incorrect verified grade, or duplicate billing as release blockers. Fix the most frequent usability obstacle and repeat the task with three new candidates. Record these as proposed tests until people complete them.

**First two weeks.** During week one, simplify the topic filter, verify the public design route, and observe the five first sessions. During week two, run the return tasks, compare authored and hosted feedback, and test a sample debrief with the cohort. Use the results and the staging recovery checks to decide whether to open a paid pilot.
