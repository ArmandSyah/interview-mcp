# Find the first returning users for Interview Workbench

**Spend $0 on ads. Start with ten people who have an interview in the next six weeks.**
Invite five coding candidates and five system design candidates. Observe five first sessions with permission.
The first question to answer is whether people can find their work and continue it the next day.

Use the [free hosting plan](free-tier-hosting.md). Give visitors the regular app with the full library. No separate sample page or account is necessary.
Offer desktop downloads to people who need offline practice. Do not advertise browser grading or paid coaching while those services are unavailable.

Use the [launch kit](launch/README.md) for the organizer request, article, screenshots and Product Hunt draft.
Use the [pilot instructions](pilot/README.md) for consent, blank tables and examples. The sample reports use fictional volunteers.

## What to show

| Audience | First invitation | Demonstration |
| --- | --- | --- |
| Candidates who practice algorithms | [Maximum Sum of Consecutive Readings](https://armandsyah.github.io/interview-mcp/practice/#0002-peak-signal-window/python). Predict the best pair when all readings are negative. Write your approach. Reopen it tomorrow. | [Coding GIF](media/coding-example.gif) shows a different failure. The loop misses the last pair and returns 3 instead of 7. |
| Engineers preparing for system design | [Design a URL Shortener](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases). Draw one redirect. Save a checkpoint. Tomorrow, revise the design for a link that gets 30% of traffic. | [Design GIF](media/design-checkpoint.gif) shows a redirect service, a database and a cache decision. |
| Candidates with limited connectivity | Offer the [desktop download](https://armandsyah.github.io/interview-mcp/). Show the verified platform, build ID, checksum and installer warnings first. | Demonstrate Python grading with the network disconnected. Explain which other languages need a local sandbox. |

For captions and playback controls, use the [public demo player](https://armandsyah.github.io/interview-mcp/demos/).
Leave at least 30 seconds to read feedback in new recordings. Label simulated runs and show the platform and version.
For timed discovery, start at the [library](https://armandsyah.github.io/interview-mcp/practice/) and show the demo after the task.
A direct question link skips the search step.

## Two weeks of free distribution

| Days | Owner and channel | Action | Evidence |
| --- | --- | --- | --- |
| 1 | Release owner, website and README | Test both invitation links signed out. Save, close and reopen each task. Check keyboard navigation and video captions. | Record the exact site, build and browser. Pause invitations if work disappears. |
| 2 | Founder, alumni group and interview club | Ask one organizer in each group for permission. Offer five places per group. Accept people who decline recording. | Count volunteers by source. Record invitation totals only when known. |
| 3–4 | Facilitator, five observed sessions | Use the [25-minute script](friends-pilot.md). Ask which control first caused confusion. Include a keyboard or screen-reader user. | Record discovery time, first saved edit and first request for help. |
| 5–6 | Product owner, remaining volunteers | Complete enrollment. Fix the most frequent obstacle. Repeat that task with three new testers outside the original ten. | Record the release and result of each retest. Send a reminder only on request. |
| 7 | Maker, engineering article | Write a [DEV tutorial](https://dev.to/t/showdev) about a redirect that still works after its owner disables it. Include the checkpoint and a link to the task. | Disclose authorship. [DEV terms](https://dev.to/terms) require useful content beyond promotion. Count voluntary trials separately. |
| 8–9 | Maker, developer communities | If anonymous practice works, submit one [Show HN](https://news.ycombinator.com/showhn.html) link to a working task. Answer questions personally. | The maker must write the post and comments unaided. [Hacker News guidelines](https://news.ycombinator.com/newsguidelines.html) prohibit generated text. Never request votes or comments. |
| 10–12 | Facilitator, volunteers | Ask how people recognized their draft or checkpoint when they returned. Separate spontaneous and requested reminders. | Count revisits and new work separately. Leave incomplete weeks open. |
| 13–14 | Founder, launch decision | Review completed weeks. If the group meets both targets, prepare a [free Product Hunt launch](https://help.producthunt.com/en/articles/17734306-1-how-product-hunt-works). Otherwise, invite three people who stopped to discuss the obstacle. | Use the candidate task, a screenshot and the reopened checkpoint. Follow the [promotion rules](https://help.producthunt.com/en/articles/17734384-5-how-to-promote-your-launch-and-what-to-avoid). |

Use Reddit only where moderators allow the format. Avoid repetitive links and unsolicited direct messages. [Reddit spam policy](https://support.reddithelp.com/hc/en-us/articles/360043504051-Spam)

## Copy for the organizer and the website

**Organizer invitation**

> I built a free coding and system design workbench. Could five people from your group try it for 25 minutes?
> They can choose a question, save an attempt and reopen it tomorrow. No account is required.
> I would like to learn where people need help. Sharing an answer or recording the session is optional.

**Website headline**

> Start an interview question today. Pick up your answer tomorrow.

**Website description**

> Write code in eight languages or sketch a system design. Save your work in this browser without an account.
> Open the question library to start.

**Follow-up question**

> When you came back, what did you need to see before you could continue?

## Help people find the app

The December 12 check found 370 coding entries and 136 design questions on GitHub Pages.
The rollout has 380 coding entries and 139 design questions. Ten coding entries are variants.
Publish counts only after comparing them with the live catalog.

The [production build](../site/production/README.md) includes both download anchors, the demo player and transcripts.
The README and homepage point to the same Windows archive. Both libraries have headings and links before JavaScript loads.
The build adds social previews and lists the public pages in `sitemap.xml`. Staging omits the sitemap and blocks indexing.

After deployment, verify the site address and both task links. Update the launch kit with that address.
Submit [the sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) for the verified public host.
The two guides below link to the matching Free questions.

| Search topic | Guide and next action |
| --- | --- |
| Maximum sum of a fixed window with negative numbers | Trace the two sums for `[-4, -2, -7]`. Ask what changes when the initial maximum is zero. Link to [the coding task](https://armandsyah.github.io/interview-mcp/practice/#0002-peak-signal-window/python). |
| API rate limiter system design | Compare a steady request rate and a short burst. Ask what happens when two servers accept the last request. Link to [the rate limiter](https://armandsyah.github.io/interview-mcp/practice/design/#design-request-admission). |

Keep existing question links and saved work intact. A URL fragment follows the `#` character.
[Google's JavaScript guidance](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics) explains why fragments make poor substitutes for distinct pages.
Publish original guides with useful examples. Avoid hundreds of nearly identical pages.
Remove links and media for any future restricted question during the build.

## Decide whether to expand

For each volunteer, record the first task only. Exclude staff. Keep the same site, browser profile and coding language for the full week.

| Measure | Definition | Decision |
| --- | --- | --- |
| Discovery | The volunteer opens the requested question within 60 seconds from the library. | If discovery is slow, improve titles, search or filters. Exclude direct links. |
| First save | The app saves a code edit, design answer or diagram change. Opening a starter or a hint does not count. | Aim for at least seven saves from ten volunteers. |
| Seven-day return | The volunteer reopens that draft on a later local day within 168 hours of the first save. | Aim for at least half of those who saved. Seven saves require four returns. |
| Further work | The returning volunteer edits the draft, runs code or revises the design. | Report this separately. A page view does not show that practice continued. |

The public check-in script returned HTTP 404 on December 12. Start with voluntary feedback and a stopwatch.
After deployment, verify that `?pilot=1` shows **Start check-in** on both libraries. Consent starts the timer.
The [local check-in](friends-pilot.md) sends no information. Use the observer table and offline summary script for voluntary reports.
Exclude names, account IDs, code, diagrams and chat. Report unknown outcomes and incomplete weeks separately.

For each channel, record the number of volunteers, saves, returns and further actions. Track public visitors separately from the original ten.
Compare search impressions and clicks over 28 complete days in [Search Console](https://support.google.com/webmasters/answer/7576553).
A search click, campaign URL or download cannot prove that somebody saved a draft.

If both targets hold, repeat the channel that produced the most confirmed returns with further work.
If saves are low, fix the first session. If returns are low, improve how people reopen their work.
The pilot cannot establish demand for a paid plan. Evaluate actual usage and service costs before setting a price.

## What to observe in the first five sessions

Use these tasks during the pilot. Record where each participant needs help. These are proposed tests. Participant results are still pending.

| Source pattern | Task for this app | What to record |
| --- | --- | --- |
| Airbnb tests keyboard and screen reader access. Its visx toolkit also lets graphs adapt to their container. | Ask a keyboard user to open a system design question and save one checkpoint. Repeat at a narrow width. | Record the first unreachable control or unlabeled action. Check whether the participant can locate the saved checkpoint. [Airbnb accessibility](https://www.airbnb.com/accessibility/) · [Airbnb visx responsive graphs](https://github.com/airbnb/visx/tree/master/packages/visx-responsive) |
| Apple places status near the item it describes. | Run an example, edit one line, then ask which version the result describes. | Count participants who recognize the earlier result and rerun the edited draft without a prompt. [Apple feedback guidance](https://developer.apple.com/design/human-interface-guidelines/feedback) |
| Google Material Design distinguishes input errors from service failures. | Show one incorrect answer and one unavailable runner. Ask what the participant would do next in each case. | Record whether the participant edits the answer or retries the service. Check if the draft survives both paths. [Google error patterns](https://m1.material.io/patterns/errors.html) |
| Google Research maps product goals to observable signals and metrics. | Ask participants to reopen their first draft on another day. | Use the seven-day return measure above. Record whether participants find their previous language and code without help. [Google Research on user experience metrics](https://research.google/pubs/measuring-the-user-experience-on-a-large-scale-user-centered-metrics-for-web-applications/) |
