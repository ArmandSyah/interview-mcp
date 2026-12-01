# What to build and how to launch Interview Workbench

**November 30, 2026 · Start with backend engineers preparing for both coding and system design interviews.**

**Next session: read and fix the wording of every published question.** The November 30 catalog contains 370 coding questions and five system design briefs. The review comes before new questions and marketing copy. The work below is planned. This document records no completed reviews.

## Prompt to use next time

> Walk through the entire public Interview Workbench catalog and fix wording that a candidate would struggle to recognize or explain. Start on current `main` in a clean worktree. Inventory the coding questions and system design briefs by ID. Use those counts if the catalog has changed since November 30.
>
> Start with the five design briefs and ten coding questions across different topics and difficulties. For each, read the title and prompt as if you were seeing them in an interview. Write down what the candidate must do in one sentence. If that sentence is clearer than the title or opening, use it to rewrite them. Show a few before-and-after examples, then continue through the remaining questions in batches. Keep clear questions as written.
>
> For coding questions, read the statement, constraints, examples, starter docstring, hints, and follow-ups. State what the function receives and returns. Explain ties, ordering, or state changes when they affect the answer. Work through each displayed example and check the expected result against the stated rules. Avoid naming an algorithm in the title when choosing it is part of the exercise.
>
> For system design, use the name engineers use for the system. Open with what someone needs to do. Give the interviewer a concrete follow-up that tests a decision in the candidate’s design. Read the requirements, scale assumptions, hints, and scoring criteria together. If the rubric expects a behavior, the prompt must give the candidate enough information to discuss it.
>
> Fix the source wording and update the corresponding browser and desktop files in the repository. Keep exercise IDs, function names, signatures, and established behavior stable during wording edits. If the prompt, example, and tests disagree, record the exact case and conflicting answers. Resolve it from the stated requirements when possible. Flag genuine product decisions for the maintainer.
>
> Track one row per ID with its review outcome and a short reason. Record the original and revised wording for edits. Run the relevant catalog and exercise checks. Open representative edits in the browser and desktop, including a previously saved attempt. Report the totals for revised, already clear, unresolved, and unread items. List any unread IDs so the next session can resume. Call coverage complete only when every inventory ID has a review.

### Two examples of the intended edits

| Published wording | Proposed wording | What the edit preserves |
| --- | --- | --- |
| **Distributed Request Admission** · “An API platform needs per-customer request admission across multiple application instances.” | **Design an API Rate Limiter.** “A customer can send 100 requests per second across all your API servers. How would you enforce that limit when several servers receive requests at once?” | The limit applies per customer across servers. The candidate still chooses how to handle bursts and concurrent requests. |
| **Peak Signal Window** | **Maximum Sum of Consecutive Readings.** “Given a list of signal readings and a group size, return the largest sum of exactly that many consecutive readings.” | The readings stay consecutive and the group size stays fixed. For `[2, -1, 4, 3]` and size `2`, the answer is `7`. Keep the existing rule for negative readings. |

On the November 30 revision, coding sources live in `problems/examples/` and `problems/catalog/`. Those folders contain 5 and 365 coding questions, respectively. The desktop design briefs live in `server/design/catalog.py`. Check the browser design copy in `site/practice/design/briefs.json` separately. After coding edits, regenerate the browser catalog with `uv run python -m tools.browser_catalog` and verify it with `uv run python -m tools.browser_catalog --check`.

Relevant tests include `tests/test_browser_catalog.py`, `tests/test_public_starters.py`, and `tests/test_design_practice.py`. A passing test can confirm an example still works. The wording review requires reading the question itself.

## After the wording review

Lead with **Design an API Rate Limiter**, then add **Design Instagram Photo Sharing** and **Design Facebook News Feed**. Each exercise should fit one interview and end with a question the candidate can answer from their diagram.

Rate Limiter, Instagram, Facebook News Feed, Bitly, WhatsApp, and Ticketmaster all appear in Hello Interview’s practice catalog. That makes them recognizable choices for this project. The prompts below are proposed Workbench exercises. [Hello Interview’s system design catalog](https://www.hellointerview.com/learn/system-design/in-a-hurry/problem-breakdowns)

## The first three interviews

| Interview | Opening prompt | Interviewer follow-up | Work needed |
| --- | --- | --- | --- |
| **Design an API Rate Limiter** | One customer can send 100 requests per second across 100 API servers. Where do you count requests? Decide whether to allow short bursts. | Two servers receive requests from the same customer at the same instant. One request remains in the quota. What does each server return? | Rename the existing *Distributed Request Admission* brief and put this example first. The current brief already covers quotas, bursts, concurrent requests, and a counter outage. [Try the current brief](https://armandsyah.github.io/interview-mcp/practice/design/#design-request-admission) |
| **Design Instagram Photo Sharing** | A user uploads a photo. A follower opens their feed on a phone. Draw what happens between those two actions, including when the thumbnail becomes available. | The upload succeeded, but thumbnail generation failed. What do the author and their followers see? How does the photo become viewable? | Write a new brief. The existing feed exercise covers follows, privacy, and chronological posts. Add uploads, image processing, storage, and delivery. [Existing feed brief](https://armandsyah.github.io/interview-mcp/practice/design/#design-following-feed) |
| **Design Facebook News Feed** | A user opens Facebook. Pick and order 20 posts from their friends and the pages they follow. Explain how you find eligible posts and keep the next page useful. | A page with five million followers publishes a post. What work happens at publication? What work waits until a reader opens their feed? | Write a separate brief. Add candidate selection and ranking to the existing material on feed reads and writes. Keep the ranking rule simple enough to explain in an interview. [Meta’s account of News Feed ranking](https://engineering.fb.com/2021/01/26/core-infra/news-feed-ranking/) |

Instagram tests whether a photo reliably reaches a viewer. Facebook tests which posts reach each reader and in what order. Giving them different requirements earns each one a place in the catalog.

## What to add after those three

| Topic | One question that makes it a useful interview | Current coverage |
| --- | --- | --- |
| **Design a URL Shortener like Bitly** | One short link draws 30% of traffic. Its owner disables it. How quickly do cached redirects stop? | Ready to rename from *Link Alias Service*. [Try it](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases) |
| **Design WhatsApp Messaging** | A recipient goes offline. The sender retries after a timeout. When the recipient reconnects, how many copies arrive and in what order? | New brief on message delivery, acknowledgments, and reconnects. |
| **Design Ticketmaster Seat Booking** | Two people select the last seat. One payment times out. Who owns the seat, and when can someone else buy it? | New brief on seat holds, concurrent purchases, and payment confirmation. |
| **Design Dropbox File Sync** | Two laptops edit the same file while offline. What does each device see after reconnecting? | The object storage brief covers file transfer. Add file versions, change detection, and conflict handling for a Dropbox exercise. [Existing storage brief](https://armandsyah.github.io/interview-mcp/practice/design/#design-object-vault) |

Keep existing exercise IDs when changing display titles. Browser drafts, checkpoints, and shared links use those IDs. Give Instagram and Facebook new IDs so someone reopening an old chronological feed exercise gets the original prompt. [Published design catalog](https://github.com/ArmandSyah/interview-mcp/blob/30ee766/practice/design/briefs.json)

## What you can advertise today

The browser already has 370 coding questions, eight language choices, five design briefs, hints, and saved drafts. Visitors can start without an account. Drafts and checkpoints stay in the same browser profile. Python, JavaScript, and TypeScript run on the device. The other five languages ask permission to send code and example inputs to Wandbox. Browser runs check worked examples. Desktop also supports graded submissions. [Candidate guide](https://github.com/ArmandSyah/interview-mcp/blob/e9f2c5f/README.md)

| Audience | Offer | What to show |
| --- | --- | --- |
| A candidate who has ten minutes | **Can you spot the window this loop skips?** | The recorded Python draft returns 3. The expected result is 7. Pause before the fix, then link to the exercise so the viewer can write their own version. [Watch the mismatch](https://armandsyah.github.io/interview-mcp/demos/#coding) · [Try Peak Signal Window](https://armandsyah.github.io/interview-mcp/practice/#0002-peak-signal-window/python) |
| Two engineers practicing together | **Design a short-link service. Now disable a malicious link within one minute.** | One person draws the redirect path and saves a checkpoint. Their partner introduces the new constraint. Ask which component changes and why. Both can run this mock today with the existing brief. [Open Link Alias Service](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases) |
| An interview club organizer | **Run a practice night with one link and no account setup.** | Give the organizer one exercise, the demo, and three discussion questions. Ask where the group got stuck and whether they want another session. [Public demos](https://armandsyah.github.io/interview-mcp/demos/) |

Use **Interview Workbench** in candidate-facing copy. Lead with the task they can try. Save the Model Context Protocol (MCP) explanation for a developer audience interested in how the coach reads a draft or requests a hint. [MCP guide](https://github.com/ArmandSyah/interview-mcp/blob/e9f2c5f/docs/mcp-server.md)

## Features worth adding, in order

| Priority | Feature | Smallest useful version | What would justify more work |
| --- | --- | --- | --- |
| 1 | **A system design interview with a follow-up** | Start with the rate limiter. Let the candidate draw a design and save a checkpoint. Then reveal the two-server question. | Observe five candidates. Can they point to the component that decides which request succeeds and explain what happens if it fails? |
| 2 | **An unseen follow-up for the next session** | Pair one question with a second reviewed question testing the same concept. Offer it 48–72 hours later in the same browser profile. Let the learner attempt it before opening a hint. Existing drafts and practice reminders provide the starting point. | Count who returns, who attempts the second question, and who solves it unaided. If people return but struggle, review the pairing and hints. |
| 3 | **An editable interview debrief** | After a session, assemble one observed result, the learner’s explanation, one design decision, and a next step. Let the learner remove sections and export Markdown for a mentor or peer. | Ask five candidates what they would keep. Watch whether anyone uses the export for a real discussion or their next practice session. |
| 4 | **Compare two design checkpoints** | Let a learner select two saved checkpoints and inspect changes to components, connections, and notes. Preserve their current draft while they compare. | Test it in a peer mock. Can the candidate explain the change and its tradeoff without redrawing the original diagram? |

## How to get the first users

| When | Channel and asset | Action | Decision |
| --- | --- | --- | --- |
| Today | Personal LinkedIn post or an engineering alumni group | Post the rate limiter question and link directly to its whiteboard. Show a diagram with two API servers and one remaining request. | Ask volunteers which step they reached. If they watched but never opened the exercise, make the playable link easier to find. |
| First cohort | One interview club, university computing society, or backend study group | Contact the organizer with a sample task. Offer to host the first session. Give them a ready-to-forward invitation and a short interviewer guide. | Recruit ten volunteers and observe five first sessions. Record the first point where each person needs help. |
| After the first fixes | Show HN | Link directly to playable browser practice. In the maker comment, explain why you built it and how drafts survive closing the tab. Stay available for technical questions. | Compare how many visitors start and save an attempt. A runnable project with a low barrier to entry fits the published guidance. [Show HN guidelines](https://news.ycombinator.com/showhn.html) |
| Once one mock works well | Search and ongoing community referrals | Give the mock a permanent public page with a descriptive title, sample prompt, duration, and start button. Give organizers that same link for the next cohort. | Track which page brings a second session or repeat invitation. Use the strongest topic for the next mock. |

For the rate limiter launch, make one diagram, one captioned clip showing the two simultaneous requests, and one interviewer guide. Reuse the two existing demos. The most useful new asset is a stable page that a friend can open and start immediately. [Existing recordings](https://armandsyah.github.io/interview-mcp/demos/)

### Copy you can use now

**Candidate post for the existing rate limiter exercise**

> How would you design an API rate limiter for 100 servers? A customer has one request left. Two servers receive a request at the same time. Which one gets through?
>
> I built a free whiteboard where you can sketch your answer, save it, and come back to it. The exercise currently appears as *Distributed Request Admission*. [Try the rate limiter](https://armandsyah.github.io/interview-mcp/practice/design/#design-request-admission)

**Message to a study group organizer**

> Would your group try a short system design mock? One person sketches a short-link service. Their partner then asks how to disable a malicious link within one minute. The candidate can revisit the first diagram and explain what changed.
>
> I can host the first session. I would like to see which part people find hardest to explain. [Open the design brief](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases)

## How to decide what comes after launch

Use the existing pilot targets. Aim for **seven of ten volunteers to save a draft or checkpoint**. Of those who save, aim for **at least half to reopen it on another day within seven days**. Seven first saves need four returns. Count each volunteer once and give everyone seven full days. A voluntary check-in is enough for the first group. Record the channel and outcome without collecting code or diagrams. [Project launch plan](https://github.com/ArmandSyah/interview-mcp/blob/e9f2c5f/docs/launch-plan.md)

- **People open the link and leave before saving.** Watch three fresh candidates use the entry page. Fix the first confusing step and rerun that task.
- **People save once and rarely return.** Test the unseen follow-up and make the saved question, language, and last result easy to recognize.
- **Organizers ask for another session.** Write a second mock and offer a facilitator kit. A repeat booking is a reason to invest in group features.
- **Candidates ask for more focused practice.** Show a sample from a proposed paid backend pack with an explicit price. Keep the first mock free. Track purchases separately from expressions of interest.

My recommendation is **$0 in paid ads for the first cohort**. A club session can tell you why someone stopped. Once you know which offer earns a second visit, you have a specific page and message worth promoting.
