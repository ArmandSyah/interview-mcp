# Interview Workbench launch plan

Recruit ten engineers preparing for a Python or system design interview in the next six weeks. Test whether candidates can **start a problem today and pick up their reasoning tomorrow.** Lead with free, anonymous browser practice. Offer a desktop download to candidates who want a local workspace.

## What candidates will see

**Landing headline**
“Pick up your interview practice where you left off.”

**Browser copy**
“Try a free Python problem. Write your first approach, open a hint, and come back tomorrow. This browser saves your draft on this device.”

**Desktop copy**
“Practice coding and system design in a local workspace. Sketch a system, save a checkpoint, and return to explain one tradeoff.”

Point **Try a Python problem** at the public browser sample. The browser campaign shows authored coaching and saves drafts in the same browser profile. A learner who clears site data can lose that work. Link **Download for desktop** to the available builds and show the version and setup requirements. [Browser practice](https://armandsyah.github.io/interview-mcp/practice/) · [Desktop downloads](https://armandsyah.github.io/interview-mcp/)

Lead the first demonstration with Python or JavaScript, which run on the device. Show the compiler consent step when demonstrating a compiled language.

| Asset | What to produce |
| --- | --- |
| A 45-second recording with captions | Open a public problem, write a first draft, open an authored hint, close the browser tab, then reopen the attempt. Identify the platform and release. |
| Three screenshots | Show the question beside the draft, an actual hint, and the reopened draft. Use a public design checkpoint in the design invitation. |
| One page per entry path | The browser link opens a playable sample. The desktop page includes a release link, supported systems, installer warnings, and any prerequisites for running code. |
| One feedback prompt | After a return visit, ask “What did you need to see before you could continue?” Give volunteers an optional way to reply. |

[Captioned browser demo](media/browser-practice-demo.webm) · [Question library](media/browser-question-library.png) · [Coding workspace](media/browser-workspace.png) · [Phone layout](media/browser-phone.png)

The published desktop preview has a separate release history. Record the build used for each asset. Show code execution only on a platform with a verified runner. Label scripted demonstrations. Use public starter material for all campaign assets. [Desktop preview release](https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-preview.b69c5ef)

## First two weeks

| When | Owner | Action and decision |
| --- | --- | --- |
| Days −3 to −1 | Release owner | Open the browser link in a clean profile and reopen a saved attempt. Install each advertised desktop build from its public link. If browser practice is unavailable, lead with the verified desktop download and defer the browser campaign. |
| Days 1–3 | Founder | Ask one alumni or interview-club organizer to share an invitation. Recruit ten volunteers and observe five first sessions. Record the first point where each volunteer needs help. |
| Days 4–6 | Product owner | Fix the most frequent first-session failure. Repeat that task with three fresh volunteers. Send one optional reminder to pilot members who requested it. |
| Days 7–10 | Founder | Once a new visitor can try the product directly, submit the working sample to Show HN. Answer setup and coaching questions that day. Use a distinct campaign link. |
| Days 11–14 | Founder | Review each pilot member after seven full days. If the return target is met, reuse the recording and screenshots for a Product Hunt listing. If the target is missed, interview three people who stopped and revise the first session. |

**Organizer invitation**
“Would your interview group try a 15-minute Python exercise? I would like to see where people get stuck and whether they can resume their draft the next day.”

**Show HN title**
“Show HN: Interview Workbench – save and revisit a coding interview attempt.” Link directly to a usable sample or download. The maker should be available to discuss the project. Show HN excludes signup-only pages and prohibits asking friends to vote or comment. [Show HN guidelines](https://news.ycombinator.com/showhn.html)

**Product Hunt tagline**
“Practice coding and system design, then revisit your work.” Include the logo, a product screenshot, launch tags, a direct product link, and a maker comment. Ask which part of resuming felt hardest. Product Hunt prohibits vote requests and mass direct messages. [Product page requirements](https://help.producthunt.com/en/articles/17834537-4-build-your-product-page) · [Promotion rules](https://help.producthunt.com/en/articles/17734384-5-how-to-promote-your-launch-and-what-to-avoid)

## How to decide whether to expand

Track the path from campaign visit to sample start, first saved attempt, and return. A browser sample starts when the learner opens the question. For desktop, count a start when the learner opens a question after installation. Report download clicks separately. GitHub reports release downloads, which can include repeat downloads. [GitHub release asset metrics](https://docs.github.com/en/rest/releases/assets)

For the pilot, aim for **at least seven of ten volunteers saving a first attempt**. Aim for **at least half of those participants reopening it on another day within seven days**. Seven activations would require four returns. Report exact counts by platform and exclude staff tests. Use a voluntary check-in for local sessions. Keep learner code, diagrams, and chat text out of the measurement record.

Start with **$0 in paid media**. These small-cohort targets guide the next release. They do not establish retention or demand at scale. If volunteers activate but rarely return, change the resume experience before purchasing traffic. Consider paid acquisition only after a paid offer produces observed conversion, retained revenue, and variable costs.

## What to observe in the first five sessions

Use these tasks during the pilot. Record where each participant needs help. These are proposed tests. Participant results are still pending.

| Source pattern | Task for this app | What to record |
| --- | --- | --- |
| Airbnb tests keyboard and screen reader access. Its visx toolkit also lets graphs adapt to their container. | Ask a keyboard user to open a system design question and save one checkpoint. Repeat at a narrow width. | Record the first unreachable control or unlabeled action. Check whether the participant can locate the saved checkpoint. [Airbnb accessibility](https://www.airbnb.com/accessibility/) · [Airbnb visx responsive graphs](https://github.com/airbnb/visx/tree/master/packages/visx-responsive) |
| Apple places status near the item it describes. | Run an example, edit one line, then ask which version the result describes. | Count participants who recognize the earlier result and rerun the edited draft without a prompt. [Apple feedback guidance](https://developer.apple.com/design/human-interface-guidelines/feedback) |
| Google Material Design distinguishes input errors from service failures. | Show one incorrect answer and one unavailable runner. Ask what the participant would do next in each case. | Record whether the participant edits the answer or retries the service. Check if the draft survives both paths. [Google error patterns](https://m1.material.io/patterns/errors.html) |
| Google Research maps product goals to observable signals and metrics. | Ask participants to reopen their first draft on another day. | Use the seven-day return measure above. Record whether participants find their previous language and code without help. [Google Research on user experience metrics](https://research.google/pubs/measuring-the-user-experience-on-a-large-scale-user-centered-metrics-for-web-applications/) |
