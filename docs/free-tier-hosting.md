# Host the first Interview Workbench pilot for $0

**Start with the full website on Cloudflare Pages Free.** Use its included address and GitHub Releases for downloads.
Offer anonymous practice. Add Supabase Free for people who want to resume an interview on another device.
No paid server, domain purchase, model key or advertising account is necessary for this trial.

The [production build and publication instructions](../site/production/README.md) cover the anonymous release.
The manual workflow defaults to verification only. The [Cloudflare preview](https://review.interview-workbench-staging.pages.dev/) serves static files on a separate project.
Anyone with the link can open it. Invited accounts can use the separate Supabase Free project to test online interviews.
This preview has no Pages Functions, public registration, hosted code execution or paid services.
The target is $0 in additional monthly service charges. The plan excludes existing equipment, electricity and staff time.
Temporary provider credits do not qualify. See the [two-week launch plan](launch-plan.md) for recruitment and return measures.

## What visitors can do

| Visitor | Available in the proposed pilot | If a service stops |
| --- | --- | --- |
| Anyone with a browser | Browse the full Free library, edit in eight languages, use hints, draw diagrams and save checkpoints. | A loaded editor can save locally. Export before changing devices or clearing site data. A new visit needs the website. |
| Desktop user | Use an offline build for local drafts, design, hints and Python grading. | Other languages require a configured sandbox. Verify the exact installer before advertising its capabilities. |
| Signed-in pilot member | After account testing, resume a shared interview on web and desktop. | Stop online writes if the account or database is unavailable. Local work remains separate. Signing in does not upload it. |
| Visitor requesting a browser run or model reply | Show availability before the action. Offer the desktop download or authored hints while these services are off. | Never run submitted code in the browser or silently send work to another provider. |

All 380 coding entries and 139 system design questions in the rollout remain Free.
Twelve coding entries are variants. The default list shows 368 distinct coding tasks. Use one [access file](../problems/access.json).
Do not charge for questions or advertise hosted grading during this pilot.

## Service choices and limits

| Component | Free capacity and practical limit | Decision |
| --- | --- | --- |
| Website | [Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) accepts 20,000 files, 25 MiB each and 500 builds per month on Free. [Static requests](https://developers.cloudflare.com/pages/functions/pricing/) are unlimited when they bypass Functions. | Use a stable public `pages.dev` address. Use an existing domain later if available. Put the public catalog, fonts, diagrams and captioned videos here. |
| API gateway | [Pages Functions](https://developers.cloudflare.com/pages/functions/pricing/) share 100,000 requests per UTC day with other Workers Free applications. Availability checks count too. | Restrict Functions to [two routes](../site/staging/_routes.json). Fail closed when limits apply. Do not send ordinary library traffic through a Function. |
| Accounts and interviews | [Supabase Free](https://supabase.com/pricing) includes 50,000 active users per month, 500 MB per database, 1 GB of file storage and 5 GB of egress. Cached egress has its own allowance. | Store account history here. Keep anonymous drafts in the browser. Serve public files from Pages. Avoid duplicating this database in another service. |
| Server requests | [Supabase Edge Functions](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations) allow 500,000 monthly invocations per Free organization. Failed requests count. | Check ownership, quotas and receipts on the server. A replay saves a second action but still makes a request. |
| Social login | [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) and [GitHub](https://supabase.com/docs/guides/auth/social-sign-in/auth-github) can use Supabase Auth. [Default mail](https://supabase.com/docs/guides/auth/auth-smtp) serves team addresses only and allows two messages per hour. | Use social login first. Disable public email registration until confirmation and recovery work with a verified sender. Test existing password accounts separately. |
| Desktop downloads | [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) requires each file to be smaller than 2 GiB. | Serve installers, checksums and release notes there. A 170 MB installer exceeds the Pages file limit. |
| Discovery and reporting | [Google Search Console](https://developers.google.com/search/docs/monitor-debug/search-console-start) and the [local volunteer check-in](friends-pilot.md) need no new analytics backend. | Use Search Console for search traffic. Use voluntary reports for saves and returns. Never send solutions, drawings or chat content to analytics. |

The repository already has a [Pages staging workflow](../.github/workflows/pages-staging.yml).
[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/) offers another route if the application later needs a Worker.
Moving now would require changing the two gateway handlers and retesting the same account flows.

## Capacity and cost checks

These measurements cover the local build on December 12. The public release still needs verification.

| Check | Result |
| --- | ---: |
| Production files | 460 files, 15,809,642 bytes |
| GitHub Pages build | 463 files, 16,288,213 bytes |
| Staging files | 465 files, 16,283,539 bytes |
| Largest file, the editor bundle | 3,401,877 bytes |
| Empty local PostgreSQL 16 database | 7,683,095 bytes |
| Same database after 44 migrations and test authentication setup | 18,906,135 bytes |
| Additional database space | 11,223,040 bytes |

The local database includes no real user history. Supabase adds its own services. Check the actual project before estimating headroom.
The local browser test completed coding and design check-ins with zero external requests. The transfer and rollback test also passed.

**Example traffic budget.** Assume 1,000 signed-in candidates each complete four sessions a month.
Assume 25 function requests and 500 KB of database traffic per session.
That gives 100,000 invocations and 2 GB of egress, or 20% and 40% of the respective allowances.
At 2,500 candidates with the same usage, egress reaches 5 GB. This example excludes other projects, retries and backups.
Measure both totals during the first ten sessions. Replace these assumptions before expanding.

**Proposed operating rules.** Check [organization usage](https://supabase.com/dashboard/org/_/usage) and Pages requests daily during launch.
At 70% of any allowance, identify the source and forecast when usage will reach the limit.
At 85%, pause new account invitations and optional traffic.
Prioritize existing users' access and exports. Keep anonymous practice open. These are manual thresholds. They cannot enforce a spending cap.
Use Free plans with no automatic upgrade. Do not enable a paid fallback.

## Why browser grading stays off

A code submission needs an isolated runner. The [current judge](../services/code_judge/firecracker/README.md) creates a separate virtual machine per case.
It requires Linux hardware virtualization through `/dev/kvm`. A free website or a database function cannot supply this runner.
The review found no permanent free host that met these requirements with a guaranteed $0 bill.

| Option | Use and limitation |
| --- | --- |
| Dedicated Linux machine already available | Test the judge privately if hardware virtualization works. Measure all eight runtimes, including failure and cancellation. Never expose a development machine to public submissions. |
| AWS | [Compatible EC2 types](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/amazon-ec2-nested-virtualization.html) can support nested virtualization. [Free plan credits](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html) expire. Account eligibility is unverified. [Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html) does not expose the required device. |
| Other free infrastructure | Google excludes its [E2 series](https://docs.cloud.google.com/compute/docs/instances/nested-virtualization/overview) from nested virtualization. Oracle's [free AMD instance](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) has only 1 GB for both host and guest. |
| Existing execution services | The [public Piston service](https://github.com/engineer-man/piston#public-api) limits access. Use local Piston for desktop development. Reserve [GitHub Actions](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) for project tests. |

Set `CODE_RUNS_ENABLED=false` on the Edge handler and example service. Leave the judge worker stopped.
Before funding a host, test the [shared submission limits](distributed-submission-limits.md), consent and account checks for both routes.
The current 3,600-second global budget allows 150 reservations at 24 seconds per case. Startup checks also use reservations.
This limit controls guest time. It cannot stop charges for idle hosts, storage or traffic. Require a separate spending decision.

For coaching, start with the shared [LangGraph workflow](../shared/coaching/README.md) and authored questions.
A later trial could use [Workers AI Free](https://developers.cloudflare.com/workers-ai/platform/pricing/) with a model eligible for 10,000 free Neurons per day.
A Neuron measures compute. The number of replies depends on the model and token counts.
This requires a new provider adapter. Test only synthetic examples first. Verify consent, usage caps, replay and fallback before enabling it.
Leave paid provider keys, AgentCore, live checkout and paid Workers disabled.

## Rollout order

For anonymous practice, complete steps 1, 2 and 6 through 8. Steps 3 through 5 apply before enabling accounts.
The production workflow publishes static files only. Adding accounts will require a separate deployment change.

1. **Rehearse locally.** Follow the [staging instructions](../site/staging/README.md) with publication disabled. Run both volunteer tasks and transfer a draft in each direction.
2. **Check free capacity.** Confirm the actual Cloudflare plan and both [Supabase project slots](https://supabase.com/docs/guides/platform/billing-faq). If no slot remains, use the [local database rehearsal](local-interview-continuity.md).
3. **Test staging.** Use a separate Supabase project. Preview the complete migration list with `supabase db push --dry-run --include-all`. The [last review](deployments/2026-12-12-staging-review.md) found 24 deployed versions. This branch has 44. One missing migration predates the newest deployed version.
4. **Verify recovery.** Export and encrypt [database backups](https://supabase.com/docs/guides/platform/backups) before changes. Restore a copy. Free projects can [pause after low activity](https://supabase.com/docs/guides/platform/free-project-pausing). Test local access during an outage.
5. **Verify sign-in.** Register [exact callbacks](provider-sign-in.md). Link both providers to one test account. Resume one interview across both clients. Confirm a second account cannot read or change it.
6. **Prepare production.** Use the [production workflow](../.github/workflows/pages-production.yml) on a separate project. Verify both demos and downloads. Test old invitation links on GitHub Pages.
7. **Move traffic after the pilot checks pass.** Leave the old origin available for draft transfers. Explain that changing domains changes browser storage. Point new links to one stable origin. Respect [GitHub Pages restrictions](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) on commercial services.
8. **Roll back if needed.** Stop invitations if a draft disappears or an account can see another account's work. Disable affected routes and restore the previous website deployment. Preserve both origins and original exports. Recheck saved work before restarting invitations.
