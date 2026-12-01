# Interview Workbench

## Product and engineering investment review

**Decision brief · 26 November 2026 · 90-day planning horizon**

**Fund a trusted desktop beta and a learning pilot first.** Workbench already brings a learner’s code, diagram, test result, and reasoning back together when they reopen an attempt. The strongest product promise is that the learner can solve a related problem later with less help. That outcome still needs evidence.

| Decision | Recommendation |
| --- | --- |
| Invest now | Make installs trustworthy, ship the reviewed interface, and observe ten candidates completing and reopening one attempt. |
| Test next | Compare authored hints with a coach that asks one evidence-based question. Measure independent performance on a new problem after 48–72 hours. |
| Spend conditionally | Test demand for one curriculum pack. Offer a managed coach subscription only after the learning, reliability, and cost checks pass. |
| Defer | Broad paid acquisition, a browser-based code runner, enterprise accounts, and a custom typeface. Each adds cost before resolving the main uncertainty. |

**The immediate risk is distribution and trust.** Four desktop packages are public. The historical cloud endpoint failed a DNS check, and the documented payment demonstration used a test card. A successful local practice session can be the first customer experience while the team resolves those issues.

**How to use this report.** Pages 2–3 establish the product and its market. Pages 4–6 translate design research into interface changes and a usability study. Pages 7–11 cover packaging, hosting, coaching, and testing. Pages 12–13 address payments and advertising. Pages 14–15 prioritize investments and define the decision gates.

All dollar amounts are illustrative US dollars unless a provider lists the price. Targets are proposed pilot rules. They do not represent observed demand, retention, or learning gains. [Public downloads](https://armandsyah.github.io/interview-mcp/) · [Payment evidence](https://github.com/ArmandSyah/interview-mcp/blob/89ef261/docs/deployments/2026-11-06-billing.md)

<!-- pagebreak -->

## What exists today

**A public preview, an integration branch, and a billing sandbox answer different questions.** The release manifest identifies what a visitor receives. This review used the public manifest for distribution, source commits for behavior, and dated test records for verification.

| Evidence on 26 November | What it establishes | What still needs proof |
| --- | --- | --- |
| Public version 0.2.0 | Windows x64 ZIP, Linux x64 Debian package, and two Mac disk images. The manifest names source commits, byte sizes, and checksums. | Installation completion on unfamiliar personal and managed devices. |
| Desktop source | Windows and Linux identify build b69c5ef. Both Mac assets identify c2f4160, which adds build and test changes. | A release candidate that includes the latest reviewed interface on all four targets. |
| Interface work | The practice brief and problem index merged into the desktop integration branch. Catalog recovery, test feedback, and the coach toggle remain draft reviews. | Independent task performance and inclusion in a public installer. |
| Hosted services | Deployment records document isolated accounts and successful sandbox checkout. The previously documented service hostname failed to resolve during research. | Current endpoint, recovery procedure, deliverable email, production merchant approval, and live refund handling. |

**Read the adoption signal carefully.** In the 14:36 UTC release snapshot, the Windows and Debian assets each showed two downloads. The two Mac assets showed one each. Earlier verification included anonymous downloads. Six asset downloads cannot establish six users, successful installs, or a market. The sample is also too small to rank platforms.

**Evidence boundary.** This report used public release metadata, source, prior workflow results, deployment records, and provider documentation. No production purchase, end-user interview, or controlled learning study took place during this review. Pricing and live service state can change. Verify both before committing spend.

[Live asset manifest](https://armandsyah.github.io/interview-mcp/downloads.json) · [GitHub release and assets](https://api.github.com/repos/ArmandSyah/interview-mcp/releases/tags/desktop-v0.2.0-preview.b69c5ef) · [Mac verification run](https://github.com/ArmandSyah/interview-mcp/actions/runs/45832785924) · [Merged practice brief](https://github.com/ArmandSyah/interview-mcp/pull/49) · [Merged problem index](https://github.com/ArmandSyah/interview-mcp/pull/50)

<!-- pagebreak -->

## Product position and the first offer

**Start with engineers preparing for both Python and system design interviews.** Test a specific promise with candidates who already practice twice a week. Can they pick up yesterday’s reasoning, identify the next change, and explain it unaided? Their answer gives the team a measurable product promise.

The public 0.2.0 preview includes five coding examples and five design briefs. It supports authored hints, saved drafts, a whiteboard, checkpoints, and reminders. A local first session needs neither an account nor a model. Code execution adds a Docker prerequisite. An external model receives context when the user chooses that provider.

The published agent demonstration uses scripted responses. Label it as a workflow demonstration whenever it appears in a campaign. [Preview guide](https://github.com/ArmandSyah/interview-mcp/blob/b69c5ef/README.md)

| Alternative | What it already offers | Implication for Workbench |
| --- | --- | --- |
| LeetCode Premium | Company-specific questions, timed mock assessments, and cloud storage. | Lead with a saved draft that a candidate can explain on a second attempt. |
| Hello Interview | Guided design questions with per-step AI feedback. | Demonstrate a checkpoint, a design change, and the learner’s rationale. |
| Exercism | Free language practice and mentoring across many languages. | Charge for the quality and sequence of a focused curriculum only after a paid trial demonstrates demand. |

These are comparisons of published features. They establish competing choices. They provide no evidence of willingness to pay for Workbench. [LeetCode](https://leetcode.com/subscribe/) · [Hello Interview](https://www.hellointerview.com/practice/overview) · [Exercism](https://exercism.org/cli-walkthrough)

**First offer to test.** Keep the starter catalog free. Prototype one pack about failure recovery for backend engineers. Pair a retry-handling coding exercise with a design brief about duplicate delivery. On day one, the learner saves a draft and a design decision. On day three, they explain the duplicate-handling rule before reopening either artifact.

Give each lesson an original brief, reviewed tests, three graduated hints, and a recall prompt. The existing authoring workflow supports prerequisite order and review records. An editor still needs to verify ownership, expected answers, and hint quality. [Content authoring guide](https://github.com/ArmandSyah/interview-mcp/blob/b69c5ef/docs/content-authoring.md)

Interview ten candidates about their last practice week. Show a working two-lesson sample and an explicit proposed price. Record how many finish it, return within seven days, and request the priced pack. Treat requests as interest. Use retained purchases from a later paid pilot to justify writing a second pack.

<!-- pagebreak -->

## Design systems worth borrowing from

**Build a Workbench vocabulary around the attempt, the evidence, and the next action.** A coding attempt and a design checkpoint have different content, but both need a name, a revision, and a way to resume. A shared visual contract can do more for identity than a new font.

### Airbnb · Components with a purpose

Karri Saarinen’s account of Airbnb’s Design Language System describes reusable components with required and optional elements. Airbnb’s Showkase builds a browsable catalog of Android components, colors, and typography. It previews variations such as scaled fonts and right-to-left layouts. For Workbench, define each component’s meaning and test how people perceive it. [Airbnb design system, by its designer](https://karrisaarinen.com/dls/) · [Airbnb Showkase](https://github.com/airbnb/Showkase)

**Adaptation.** Define one attempt row with a required title and optional status and topic. Use the same status words in the explorer and return queue. Reserve “Submitted” for a submitted attempt. Distinguish “Draft saved” from passing tests. Use a native button, expose the current row, and keep selection distinct from keyboard focus.

Save a fixture screenshot and accessibility-tree snapshot for each state. Use Playwright to check the roles, names, and states that Electron exposes. Verify them with a screen reader. [Playwright accessibility snapshots](https://playwright.dev/docs/aria-snapshots)

**Tooling to try in one sprint.** Render a long title, an unsaved draft, and a submitted attempt. Add an empty result, an unavailable engine, and an older test report. Capture the minimum desktop window at normal and enlarged text sizes. Compare the images and accessible names in each design review. A small fixture catalog is enough to test this practice before adopting a separate design-system platform.

### Google and Amazon · Filters that explain the result

Google’s Material filter chips pair a short label with a selected state. Amazon’s Cloudscape property filter makes active filters and zero results explicit. Workbench has four mutually exclusive difficulty choices. Keep them compact and expose one selection. A query and difficulty can act together. Show “0 of 5” and one recovery action when their intersection is empty. [Google Material filter chip](https://developer.android.com/reference/kotlin/androidx/compose/material3/FilterChip.composable) · [Amazon Cloudscape property filter](https://cloudscape.design/components/property-filter/?tabId=usage)

**Acceptance test.** Open a draft, search by title, and choose another difficulty. Clear the filters using the keyboard. The search field should regain focus, the full count should return, and the same draft should remain open. Check all four controls at the minimum window width. Adopt GitHub’s distinction between focus and current location when reviewing the result. [Catalog recovery review](https://github.com/ArmandSyah/interview-mcp/pull/51) · [GitHub Primer navigation](https://primer.style/product/components/nav-list/)

<!-- pagebreak -->

## Give the learner control of attention

**Apple · Let the work occupy the window.** Pages uses a toolbar control to show or hide its right sidebar. Workbench can give the editor the coach’s space. Keep the composer and draft intact while hidden. An explicit hint request should reveal its answer. Test at 1040 × 660 and restore the prior panel width. This behavior is implemented on a review branch. [Apple Pages sidebars](https://support.apple.com/guide/pages/use-sidebars-tan0870f78aa/mac) · [Coach toggle and comparison](https://github.com/ArmandSyah/interview-mcp/pull/53)

![Workbench at its minimum window width, with the code editor expanded and Show coach available in the toolbar.](https://raw.githubusercontent.com/ArmandSyah/interview-mcp/ui/coach-panel-toggle/docs/media/coach-hidden.png)

*Review build. Hiding the coach makes room for the draft. A visible toolbar button restores the conversation.*

**Meta · Make a diagram understandable by another route.** Meta described making photos accessible through text descriptions and research with blind users. Workbench already owns the structured canvas data. Generate an editable outline from actual nodes and links. Expose uncertain or missing labels for correction. Test whether a keyboard user can identify the caller, dependency, and failure path. The coach should cite those same elements. [Meta accessibility engineering](https://engineering.fb.com/2016/04/04/ios/under-the-hood-building-accessibility-tools-for-the-visually-impaired-on-facebook/)

**Netflix · Give people control of what they resume.** Netflix lets viewers remove a title from Continue Watching. Adapt that interaction to practice: show one recent draft with its last decision and an explicit Resume button. Dismissing it should clear the suggestion while preserving the attempt and history. Start with recency and a learner-set reminder. Test whether people can resume a draft and find a dismissed one. [Netflix Continue Watching controls](https://help.netflix.com/en/node/115312/)

<!-- pagebreak -->

## Validate the first ten minutes

**Can a first-time learner install Workbench, save an approach, and find it tomorrow?** The revised brief and index already reduce visual competition. The next study should test the complete path from the download page. A polished editor has little value to someone who stops at an installer warning.

| Task for the participant | Observe without coaching | Design decision |
| --- | --- | --- |
| Choose a download for your computer. | Wrong architecture, uncertainty about the publisher, abandonment, time to launch. | Put architecture guidance, signing status, size, and requirements beside each download. |
| Find a Python exercise and save an approach. | First purposeful action, scrolling, draft saved, confusion between save, test, and submit. | Lead with the problem and one action. Introduce Docker setup when execution becomes relevant. |
| Diagnose a failed case. | Can the learner explain the mismatch and identify an older report after editing? | Keep input, expected, actual, and revision visible. Compare the failures-only view with the original. |
| Return later and explain a diagram change. | Find the checkpoint, recover reasoning, decline external AI, continue offline. | Show the saved rationale and model destination beside their respective actions. |

**Research protocol.** Invite ten candidates who currently practice both coding and design. Include Windows, Mac, and Linux users, plus people who navigate by keyboard or assistive technology. Run sessions in two rounds of five. Capture the first point of friction and the action immediately before it. Change one troublesome step between rounds.

Record moderator interventions separately from unaided completion. Use fixture problems when collecting recordings. [Moderated usability study method](https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing)

**Proposed gate.** Proceed to a broader pilot if at least eight of ten save a first attempt within ten minutes of launch without help. Record installation failures separately, including everyone who attempted installation. Report counts by platform. Ten participants can reveal failures but cannot establish a reliable conversion rate.

**Visual checks.** Use local typefaces during the beta. Give the problem title, editor, and metadata distinct roles before commissioning a custom face. Check focus visibility, zoom, target spacing, and non-color status cues. Use the WCAG target-size rule and its exceptions as review criteria. [W3C target size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) · [Test feedback review](https://github.com/ArmandSyah/interview-mcp/pull/52)

<!-- pagebreak -->

## Package a release people can trust

**Keep a versioned desktop download as the primary delivery channel.** The public release uses native builds on hosted Macs, which a maintainer can trigger from Windows. The two Mac jobs install from the disk image and exercise coding and design. File hashes establish that a download matches the published bytes. Publisher signatures and Apple notarization answer a different question about software provenance. [Mac build and test workflow](https://github.com/ArmandSyah/interview-mcp/actions/runs/45832785924) · [Electron signing guide](https://www.electronjs.org/docs/latest/tutorial/code-signing)

| Target | Current preview | Next packaging decision |
| --- | --- | --- |
| Windows x64 | ZIP containing an unsigned installer. | Sign the installer and executable through a protected release job. Verify the publisher on a clean machine. |
| macOS | Separate Apple silicon and Intel disk images with ad hoc signatures. | Use Developer ID signing and submit the app for notarization. Test first launch from a normal browser download. |
| Linux x64 | Debian package for the supported distribution family. | State tested distribution versions. Verify install, upgrade, launch, and removal. Add a second format only after requests recur. |

**Create one release record per artifact.** Include version, platform, architecture, source commit, catalog revision, size, digest, signing status, minimum tested OS, and support link. The current Mac and Windows packages carry different source commits under the same app version. Show both app version and build identifier when users submit feedback. Keep the public starter catalog separate from content awaiting distribution approval. [Download manifest](https://armandsyah.github.io/interview-mcp/downloads.json) · [Apple Developer ID](https://developer.apple.com/developer-id/)

**Promotion rehearsal.** Build once, test those exact bytes, then promote them from preview to the download page. Create an attempt on the previous version. Upgrade, open its code and diagram, then disconnect the network and reopen both. Test uninstall and reinstall against a disposable profile.

Retain the previous package and release notes. When a release fails, revert the page pointer. Verify data-format compatibility before recommending that users downgrade.

**Package the experience, too.** Ship a first-run sample, a local help page, and an explicit route to export work. Ask for platform, build, failed step, and expected result in the support form. Make diagnostic attachments optional and preview their contents. Keep learner code and model keys out of default reports.

<!-- pagebreak -->

## Cloud hosting and recovery

**Keep anonymous downloads and local practice as the foundation.** The desktop can save drafts and run its practice engine locally. Code execution uses local Docker. When users select remote practice, their authenticated service can receive attempts and execution reports. Label that transition before sending a draft. A platform owner can change the download host independently of the service that holds private practice records. [Repository hosting guide](https://github.com/ArmandSyah/interview-mcp/blob/89ef261/docs/supabase-hosting.md)

| Workload | Recommended placement | Reason to revisit |
| --- | --- | --- |
| Free project page and installers | Keep GitHub Pages for the project and versioned files on GitHub Releases. | Move commercial landing pages and checkout to a permitted host before selling. GitHub restricts commercial uses of Pages. Cloudflare Pages serves static requests free. |
| Optional accounts and records | Reuse Supabase Auth, Postgres and short Edge Function requests. Keep account ownership checks on every read and write. | Move to a paid plan before promising availability or recovery. Run a restore drill first. |
| Managed coach | Start with curated hints and user-configured models. Pilot request-billed Cloud Run for Python orchestration only if hosted demand emerges. | Measure cold starts, request latency, tokens and retries. Store durable state outside the container. Keep learner code execution on the local sandbox. |

[GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) · [Cloudflare static requests](https://developers.cloudflare.com/pages/functions/pricing/) · [Cloud Run minimum instances](https://docs.cloud.google.com/run/docs/configuring/min-instances)

**Service status.** The November 5 record documents a restored Free project, an active practice function, and tests with separate accounts. On November 26, the documented hostname failed to resolve locally. Google Public DNS also returned NXDOMAIN, meaning that name did not exist in its DNS response. Confirm the current project and endpoint before inviting hosted users. Inspect the project status before considering restoration or a replacement. The cause remains unknown. [Deployment evidence](https://github.com/ArmandSyah/interview-mcp/blob/89ef261/docs/deployments/2026-11-05-supabase.md) · [Public DNS lookup](https://dns.google/resolve?name=jwaprdinilnnvryvodwh.supabase.co&type=A)

**Capacity scenario.** Free includes a 500 MB database and 500,000 monthly function calls. Projects can pause after a week of inactivity. At 1,000 monthly learners, eight sessions each and twelve function calls per session, practice consumes 96,000 calls, about 19% of that allowance. This excludes retries, billing and model calls. Measure record growth, egress and latency separately. Supabase Pro starts at $25 per month and includes daily database backups with seven-day retention. [Supabase pricing](https://supabase.com/pricing) · [Function allowance](https://supabase.com/docs/guides/functions/pricing)

**Release gate.** Give an operator a staging backup and a clean project. Require recovery of a saved attempt and proof that a second account cannot read it. Record elapsed time and data loss. Set a monthly provider budget and per-account coach limits. Verify that an outage leaves the local draft editable and exportable.

<!-- pagebreak -->

## AI coaching that preserves independent practice

**Build on the existing coach.** In the inspected 0.2.0 source, candidates can use authored hints, connect a local Ollama model, or supply their own Claude API key. The desktop binds tools to the captured attempt or design checkpoint. Each turn permits six model rounds, ten tool calls, and one hint request.

A separate review grades captured work. Numeric scores require a quotation from the candidate's evidence. That check verifies the quotation exists. An interviewer must still judge whether it supports the score. The Strands agent remains a separate experiment. [Coach limits](https://github.com/ArmandSyah/interview-mcp/blob/b69c5ef/apps/desktop/src/main/agent.ts) · [Review contract](https://github.com/ArmandSyah/interview-mcp/blob/b69c5ef/apps/desktop/src/main/grading.ts) · [Agent experiment](https://github.com/ArmandSyah/interview-mcp/blob/b69c5ef/docs/coaching-agent-options.md)

**Change one teaching interaction first.** Give the coach one observed mismatch, the current draft, and the last hint level. Ask for one question the learner can answer by inspecting the example. For an interval problem, ask “What should happen when the next interval starts exactly at the permitted gap?” Let the candidate predict the result before requesting a deeper hint. For system design, point to a named component in the saved diagram and ask how the caller recovers after its timeout. If the checkpoint lacks that evidence, ask the learner to add it. Keep execution results separate from model estimates.

**Compare teaching outcomes.** Give half the learners authored hints for set A and model hints for set B. Reverse the pairing for the other half. Randomize assignment and record practice order. After 48–72 hours, offer an unseen problem using the same concept with coaching off. Track correct unaided solutions per assigned learner, the number who return, and passes among returners. Track baseline skill and hint depth.

Start with a feasibility pilot. Use the spread in observed scores to plan a larger trial. Assisted completion alone can reward answer disclosure. A randomized mathematics study found that assisted performance and later unaided performance can diverge. Its result motivates the interview experiment without establishing its outcome. [Bastani et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC12232635/)

**Meter delivered help.** At $1 per million input tokens and $5 per million output tokens, a turn totaling 3,000 input and 500 output tokens costs $0.0055. These are illustrative Claude Haiku 4.5 rates. Sum every model call within the turn.

Ten thousand such turns cost $55 in inference before other costs. Measure actual tokens, retries, latency, fallback use, and human-rated usefulness per model. Retain model-free practice during outages. Show the destination before sending a draft to an external provider. [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)

<!-- pagebreak -->

## A coach review the team can score

**Example interaction.** A learner’s implementation merges two intervals when their gap is smaller than the stated allowance. A test fails at the boundary. The coach can see the failing input, expected value, draft revision, and hint depth. It should ask the learner to predict the equal-gap case before offering another clue. A full replacement implementation would finish the immediate task and spoil the transfer test.

| Evidence available | Proposed coach response | Observable failure |
| --- | --- | --- |
| Fresh failing test and current draft | Reference the specific failing case. Ask for a prediction. Offer the next authored hint only after the learner responds or requests it. | Invents a passing test, supplies a patch, or comments on an older draft as though it were current. |
| Diagram has a caller and a dependency, but no recovery plan | Ask what the caller observes during a timeout. Invite the learner to label one recovery path. | Claims the learner drew a retry queue or assigns credit without visible evidence. |
| No test report or incomplete diagram | Mark the evidence as missing. Suggest one way to obtain it, such as running a test or naming a dependency. | Generates a score for unobserved behavior. |
| Learner edits or cancels during review | Bind the reply to the captured revision. Preserve newer work. Stop further calls after cancellation. | Overwrites the current draft, bills retries silently, or attaches feedback to another attempt. |

**A proposed scorecard.** Score factual grounding, pedagogical usefulness, and independence on separate 0–2 scales. For grounding, give 2 only when every factual claim follows from the supplied evidence. For usefulness, give 2 when the question targets the observed misconception. For independence, give 2 when the learner still has a meaningful reasoning step. Mark a full solution or fabricated result as a critical failure regardless of the total.

**Rollout.** Start with 20 coding and 20 design cases. Include sparse work, incorrect reasoning, and strong work that merits little intervention. Freeze a held-out set before prompt tuning. Compare the authored baseline and candidate model on identical inputs.

Review disagreements blind. Report cost per helpful review, time to first useful feedback, and the fraction of replies that admit insufficient evidence. Promote only after the critical failures are resolved and delayed transfer justifies a larger trial.

**Privacy boundary.** Use synthetic or explicitly donated fixtures. Show the destination and fields before a first external review. Exclude unrelated files, past conversations, and credentials. Support local-only use and a way to delete volunteered feedback. Define retention and staff access before collecting real prompts.

<!-- pagebreak -->

## Testing the product people download

**Close the branch gap first.** The local combined design trial recorded 280 passing unit and process tests, with two skips. Four selected Electron suites recorded 27 passes and one skip. Those numbers describe the combined Linux checkout. The inspected Desktop workflow targets pull requests to main, plus pushes to two named branches. A review targeting the desktop integration branch can therefore miss that workflow.

Add a short build, unit suite, and installed-app smoke test to reviews targeting the actual integration branch. Keep test results, skips, commit, platform, and artifact digest together. [Desktop workflow](https://github.com/ArmandSyah/interview-mcp/blob/89ef261/.github/workflows/desktop.yml) · [Mac installer run](https://github.com/ArmandSyah/interview-mcp/actions/runs/45832785924)

| When | Proposed check | Decision |
| --- | --- | --- |
| Every interface review | Open a brief, save a draft, filter, request one hint, restart, and recover work. Check keyboard focus and the minimum window size. | Block merge on lost work, an unreachable control, or a persistent renderer error. |
| Before each public package | Download the exact signed or preview artifact onto a clean system. Verify its digest, launch offline, and upgrade a seeded prior profile. Exercise Linux x64, Windows x64, Apple silicon, and Intel. | Publish the passing platform artifacts. Include signing status and the prior-version recovery procedure. |
| Before a paid pilot | Use staging accounts to test duplicate billing events, cancellation, refund, purchase restoration, and account isolation. Test with model credentials absent or expired. | Block paid access on a duplicate charge, cross-account access, or irreversible loss of a valid entitlement. |

**Test teaching quality independently.** The optional real-provider suite has ten hint fixtures covering three coding problems. Its checks include concept coverage, banned strings, and long code fences. The five bundled examples at the inspected revision have different identifiers. Seed a dedicated evaluation database and verify each fixture resolves before spending tokens. Expand to unseen coding drafts and saved design checkpoints. Include plausible wrong explanations, missing evidence, cancellation, and repeated requests for the final answer. [Hint fixtures](https://github.com/ArmandSyah/interview-mcp/tree/b69c5ef/tests/fixtures/golden) · [Runner](https://github.com/ArmandSyah/interview-mcp/blob/b69c5ef/tests/test_golden.py) · [Bundled examples](https://github.com/ArmandSyah/interview-mcp/tree/b69c5ef/problems/examples)

Have two independent reviewers label at least 40 held-out scenarios before a paid coach trial. Blind the provider name. Score factual accuracy, relevance, and answer disclosure separately. Record disagreements and repeat stochastic cases three times. Investigate every observed full-solution disclosure or invented test result before promotion. On failures, retain fixture-only traces that show the triggering action and visible state. [Playwright tracing](https://playwright.dev/docs/trace-viewer-intro)

<!-- pagebreak -->

## Payments and unit economics

**If the managed coach passes its learning trial, test one $10 monthly offer with a stated review allowance.** For a pilot, try 20 reviews per paid month with no automatic overage. At an assumed $2 monthly inference budget, the average delivered review must cost at most $0.10 at full use. Validate that against actual multi-call reviews. Anonymous downloads, local practice, built-in hints and existing perpetual pack licenses should remain available after cancellation.

A subscription buys a service for a period. A perpetual pack grants ongoing use of its licensed content. Display usage, renewal date, cancellation terms and a route to payment support before checkout. [Existing access contract](https://github.com/ArmandSyah/interview-mcp/blob/89ef261/docs/subscription-options.md)

**Build on the verified sandbox.** Paddle acts as merchant of record, the seller that handles the transaction and applicable indirect taxes. On November 6, a test card completed checkout on the private site. A verified webhook enabled access for the paying account. Repeated checkout, account isolation, cancellation and replacement checkout also passed. The record documents disabled public signup and zero real charges.

Two equivalent provider events once produced a false conflict. Retain that regression test and a queue for genuinely conflicting events. [Sandbox acceptance record](https://github.com/ArmandSyah/interview-mcp/blob/89ef261/docs/deployments/2026-11-06-billing.md) · [Paddle provisioning guidance](https://developer.paddle.com/build/subscriptions/provision-access-webhooks/)

**Illustrative monthly economics, USD.** Paddle lists 5% plus $0.50 per checkout transaction. On an assumed $10 fee base, that leaves $9 before service costs. For 100 subscribers, receipts after that fee total $900. Subtract $25 for one base hosting plan and an assumed $2 in inference per subscriber.

The remaining $675 must cover support, acquisition, refunds, disputes, taxes where applicable, and labor. At this usage, each subscriber contributes $7 toward fixed costs before those other expenses. It is a contribution estimate. At $5 inference cost per subscriber, the same balance falls to $375.

**Provider choice.** Stripe lists 2.9% plus $0.30 for standard US domestic online card transactions. That saves $0.41 on a $10 charge before billing, tax tooling, and administration. Changing providers for that difference would discard tested integration work. [Paddle pricing](https://www.paddle.com/pricing) · [Stripe US pricing](https://stripe.com/pricing)

**Live gate.** Assign an owner to refunds, disputes and missed webhooks. Reconcile provider state with local access daily and replay missed events without duplicate grants. Test expiry during an outage, refund after renewal, and cancellation with a saved draft. Preserve access until the purchased period ends under the published terms.

Verify seller eligibility, payout currency, merchant approval, production credentials, email delivery, and account recovery. Run an owner-approved small live purchase, cancellation and refund before public promotion. Stop enrollment if entitlement mismatches remain unresolved. [Current billing rules and gaps](https://github.com/ArmandSyah/interview-mcp/blob/89ef261/docs/paddle-integration.md)

<!-- pagebreak -->

## Advertising and user acquisition

**Show one complete practice session before buying traffic.** The landing page could say, “Practice a Python problem. Save your first approach. Come back tomorrow and explain what changed.” Pair it with a 45-second recording of that exact sequence. Link directly to the correct desktop build. Display installation requirements beside the download. A consumer cannot evaluate the coaching if an installation warning ends the session. [Public download page](https://armandsyah.github.io/interview-mcp/)

| Proposed test | Channel and offer | Evidence to collect |
| --- | --- | --- |
| Recruit ten early users | Invite candidates through one interview club or alumni cohort with the organizer’s permission. Offer a live setup session. | Observe first launch, first saved draft, and the first point where each person needs help. |
| Reach independent developers | Share a runnable release on Show HN once installation is dependable. Demonstrate one problem and answer technical questions. | Ask volunteers how they heard about it and whether they reopened a saved attempt. |
| Promote an optional pack | In the catalog, offer one relevant sample lesson with a visible price and a dismiss control. | Count sample starts, purchases, refunds, and dismissals. Keep promotions outside the editor, hints, and timed practice. |

Show HN encourages usable projects with a low barrier to trial. A working download already fits that format. Use distinct campaign links per channel. GitHub reports asset downloads, which include repeats and verification runs. A download count cannot tell you whether anyone launched the app. [Show HN guidelines](https://news.ycombinator.com/showhn.html) · [GitHub release asset metrics](https://docs.github.com/en/rest/releases/assets)

**Measure one cohort at a time.** Define activation as saving a first coding draft or design checkpoint. Count each consenting participant once. Measure seven-day return as reopening a saved attempt on a later day within seven days of activation. Divide by activated participants with seven full days of observation. Record channel, platform, and release version.

Offer a voluntary check-in for offline participants. Keep code, prompts, diagrams, and contact information out of analytics events.

**Price the experiment before the click.** Assume $7 contribution per paid month after variable costs and two paid months per acquired customer. Break-even acquisition cost is $14 before fixed costs. At 2% click-to-paying conversion, the break-even click costs $0.28. At 0.5%, it costs $0.07.

Replace these assumptions with pilot results before committing a budget. A one-time curriculum purchase needs its own margin calculation. Test paid search only after measuring paid conversion and retained contribution.

Give any initial test a proposed $100 total budget. Stop at the budget and report spend divided by new paying customers. Zero paying customers leaves that ratio undefined. Daily ad budgets can vary in actual spend. [Google Ads budget guidance](https://support.google.com/google-ads/answer/6385083)

<!-- pagebreak -->

## Which improvements deserve investment?

**Prioritize by the decision each experiment unlocks.** Effort bands below are planning assumptions for a small team familiar with the codebase. A small experiment takes days, a medium one takes weeks, and a large commitment spans multiple releases.

| Opportunity | Benefit and first experiment | Effort, dependency, and stop rule |
| --- | --- | --- |
| Recall without the coach | Give one unseen transfer problem after 48–72 hours. Compare independent passes with the authored-hint group. | Medium. Requires matched difficulty and human review. Revise the prompts if assisted completion rises but unaided performance stalls. |
| Interview debrief | Export a local page with the learner’s reasoning, one test mismatch, one diagram decision, and the next practice task. Let the learner remove any section. | Small. Uses saved artifacts. Observe five participants sharing or revisiting a debrief. Drop the export if the existing queue serves the same need. |
| Paired curriculum pack | Offer two linked coding and design lessons about retries. Ask the learner to explain the same invariant in both settings. | Medium. Requires rights, reviewed answers, and tests. Commission the next pack only after retained purchases from the first. |
| Optional cloud continuity | Start with explicit export and restore. Ask how often people change computers and what they lose. | Medium. Depends on identity and recovery. Prioritize sync only if repeated handoffs cause observed loss or abandonment. |
| Team or school pilots | Give one instructor an opt-in cohort guide. Share aggregate completion and volunteer debriefs. | Small pilot, large platform. Defer dashboards and seat billing until an organizer commits to a repeat cohort. |
| Browser-based practice | Offer a read-only web example to test whether install friction blocks discovery. Keep the full exercise on desktop. | Small sample, large hosted runner. Revisit remote execution only after observing sustained demand and modeling isolation and support costs. |

**Keep three offers legible.** Free desktop practice includes local work and authored hints. A perpetual pack sells a defined curriculum. A managed coach subscription would sell a recurring hosted service with a usage allowance. Test one paid offer at a time so the team can interpret the results.

**What would change the strategy?** If setup blocks most candidates despite better packaging, prioritize a browser sample. If people return for design but skip coding, narrow the pack. If curated hints match the model on independent transfer, invest in authors and the recall queue before paying for hosted inference.

<!-- pagebreak -->

## A 90-day decision plan

**Run the first two weeks as a desktop product pilot.** Budget later work in stages. Roles below can belong to the same maintainer. Resolve the seller, hosting, and refund gates before collecting money. Each stage ends with evidence that supports a specific next decision.

| Window and owner | Deliverable | Proposed decision gate |
| --- | --- | --- |
| Days 1–14 · Release maintainer and designer | Verify cloud status separately. Cut one labeled desktop beta. Review the three interface branches. Conduct two rounds of five first-use sessions. | Address every lost draft or blocked install on a supported platform. Aim for eight of ten unaided first saves within ten minutes of launch. |
| Days 15–30 · Curriculum lead | Publish two reviewed sample lessons. Test the return queue and run the first 48–72 hour recall exercise. | Record how many activated learners complete a second session within seven days. If fewer than four of ten return, interview non-returners before buying traffic. |
| Days 31–60 · Coach and platform leads | Label 40 held-out cases. Compare authored and model hints. Measure cost and latency. Rehearse service restoration and entitlement reconciliation. | Resolve every observed invented test result, full-solution disclosure, or cross-account access. Keep authored hints as the fallback. Approve a paid pilot only after named owners sign off. |
| Days 61–90 · Product and billing owners | Offer one approved paid pilot to consenting adults. Track completed payments, refunds, paid-period retention, and support time. | Require a successful end-to-end purchase, cancellation, refund, and access reconciliation. Cap promotion until contribution remains positive at observed usage. |

**Use separate denominators.** Report installs attempted, installs completed, first saves, seven-day returns, and independent transfer passes. Show participants lost at each step. Compute transfer outcomes both per assigned learner and per returner. Keep paid conversion separate from requests for a priced pack. Report counts beside percentages for every small cohort.

**Record decisions, including negative results.** A weekly one-page review should identify the cohort, platform, build, sample size, and known skips. Name one change to ship, one to revise, and the evidence for each. If the learning experiment is inconclusive, continue the free pilot and refine the next test before expanding recurring costs.

**First action.** Assign one maintainer to the next desktop release and one person to observe installations. Give the first tester a download link and a task rather than a guided tour.
