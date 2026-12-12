# Interview Workbench launch kit

These drafts support the [two-week launch plan](../launch-plan.md). Nothing has been sent or published.

| When | Owner | Material and decision |
| --- | --- | --- |
| Before inviting anyone | Release owner | Open both tasks below while signed out. Save, close and reopen each in the same browser profile. Pause invitations if either loses work. |
| Day 2 | Organizer contact | Personalize the [invitation and optional follow-up](organizer.md). Ask each organizer for permission. Invite five coding candidates and five design candidates in total. |
| Days 3–6 | Facilitator | Use the [25-minute pilot](../friends-pilot.md). Ask before observing or recording. Time searches from the library. Use direct links for self-guided sessions. |
| Day 7 | Technical author | Review the [DEV article](dev-url-shortener.md). Run its Python example and check the deadline assumptions. Leave the AI disclosure in place. |
| Days 13–14 | Maker | Review the [Product Hunt page and assets](product-hunt.md) after each participant has had a full week to return. |

## Export drafts for a new website

Use Node.js 24 from the repository root. Set `IWB_PUBLIC_URL` to the HTTPS origin from the [production settings](../../site/production/README.md).
Replace the example address below. Use an existing parent directory and a new name for each export.

```sh
export IWB_PUBLIC_URL=https://workbench.example.org/
node site/scripts/export-launch-kit.mjs "$HOME/workbench-launch"
```

The command copies the three drafts and five images into `launch/` and `media/` under the new directory.
It updates the library and both exercise links in the copies.
Links to the pilot guide, launch plan and demo notes open the repository on `main` after merge.
The export excludes observer worksheets. The [production workflow](../../.github/workflows/pages-production.yml) also creates these drafts during verification.

The command rejects an invalid address or an existing directory. It leaves the source files unchanged and sends nothing.
Before you share a draft, verify the new links while signed out. Personalize the invitation and remove internal instructions.

## Try both tasks

- [Maximum Sum of Consecutive Readings](https://armandsyah.github.io/interview-mcp/practice/#0002-peak-signal-window/python) opens a Python draft. Add a comment about the two negative sums. Reopen the question in Python.
- [Design a URL Shortener](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases) opens the guided question. Choose **Open studio**. Enter a note, name a checkpoint and select **Save checkpoint**. Reopen the studio and select **Open copy** beside the checkpoint.

On December 12, 2026, both public links opened in a clean, signed-out Chromium profile. After reload, the Python comment and checkpoint note matched the original text. The [library](https://armandsyah.github.io/interview-mcp/practice/) and [demo gallery](https://armandsyah.github.io/interview-mcp/demos/) also opened. These checks cover immediate recovery. The pilot will measure whether volunteers return on another day.

## Publication decisions

The [DEV guidelines](https://dev.to/guidelines-for-ai-assisted-articles-on-dev/) call for disclosure and discourage promotion in AI-assisted posts. Publish the article as a standalone lesson. The exercise link identifies the source. Omit that link if the editor treats it as promotion. The author should answer reader questions personally.

Publish the Product Hunt page only if at least seven of ten volunteers save an attempt. At least half of those who saved must reopen it on another day within 168 hours. Seven saves require four returns. If results are incomplete, wait. If either target fails, interview three people who stopped.

Use the [pilot worksheet](../friends-pilot.md) to track voluntary outcomes. Exclude staff and public visitors from the ten. Count further edits separately. Keep personal details, answers and contact records outside this repository.
