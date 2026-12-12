# First ten volunteers

With organizer permission, invite five alumni and five interview club members. Choose people with interviews in the next six weeks. Assign five coding and five design tasks across both channels. Observe five sessions, including one with a keyboard or screen reader. Spend $0.

## Report unclear wording

Open **Flag unclear wording** on a coding or design question.
In a guided interview on the website, open **Question details** first.
Select the section and check the report before you copy it.
The report includes only the question ID, the words “Unclear wording” and the section.
The app does not send the report or include your answer.

## Prepare once

Test both libraries signed out on [one release](../launch-plan.md). Stop if saved work disappears. Use Bash and Node.js 24 from the repository root. Copy the [blank tables](templates/) outside the repository and save the printed path.

```bash
pilot=$(mktemp -d "$HOME/workbench-pilot.XXXXXXXX") &&
  cp docs/pilot/templates/{coding,design}.md "$pilot/" &&
  printf '%s\n' "$pilot"
```

Ask before taking notes. Proceed only with consent.

> May I count whether you find, save and reopen one question? I will share only totals. You can skip questions or stop. May I watch for 25 minutes? Would you like one reminder?

Accept voluntary reports without observation. Send reminders only on request. Avoid recordings, names, contacts, account IDs, search history and answers. Give each volunteer a unique code to quote on return.

## Run the session

Start at the library. Give only the title. Count success if the correct question opens within 60 seconds. Offer search terms **after** timing. Leave discovery blank for direct links.

| Library and question | Search terms | First edit | Tomorrow |
| --- | --- | --- | --- |
| [Coding](https://armandsyah.github.io/interview-mcp/practice/) · Maximum Sum of Consecutive Readings | `consecutive readings` or `fixed window` | Write an approach for pairs of negative numbers. | Edit or run that draft. Then explain why example 2 in *Longest Event Run With a Limit per Category* returns 1. |
| [Design](https://armandsyah.github.io/interview-mcp/practice/design/) · Design a URL Shortener | `URL shortener` or `link aliases` | Trace a redirect and save a checkpoint. | Revise the design. Ask “One campaign receives 30% of all redirect traffic. What changes in your design?” |

Verify the isolated server before offering browser runs. Tomorrow, ask volunteers to reopen the draft on the same site and profile. Use the original coding language. Ask how they recognized their work.

## Record one row per person

Use the first task only. Exclude staff, public visitors and retests. Enter `alumni` or `club` for the first invitation source. Use generic build, platform and help labels. Leave unknowns blank. Follow the [table format](samples/coding.md) and [moderator instructions](../friends-pilot.md#moderator-script).

- Enter `yes` or `no` for timed discovery and an independent next-day explanation.
- Enter the first saved edit date as `YYYY-MM-DD`, or `no` for a confirmed session without a save.
- Verify a later local day within 168 hours of the save. Dates alone cannot verify the deadline. Enter the first qualifying return date and any confirmed action, `Edited code`, `Ran code` or `Revised design`.
- After 168 hours, enter `no` for a confirmed missing return and leave the action blank. For a confirmed reopen without further work, enter the date and mark the action `no` after 168 hours.

## Count and compare

Run this block in the same shell. It removes channel, build and help notes before passing rows to the [offline script](../../site/scripts/pilot-results.mjs). It creates no extra files.

```bash
pilot_rows() {
  awk -F'|' -v OFS='|' -v source="$2" '
    NR < 3 { print; next }
    { gsub(/^[[:space:]]+|[[:space:]]+$/, "", $3) }
    source == "" || $3 == source { $3 = $4 = $9 = " "; print }
  ' "$1"
}
pilot_report() {
  printf '%s — %s\n' "$2" "${3:-all channels}" >&2
  node site/scripts/pilot-results.mjs "$2" \
    <(pilot_rows "$1/coding.md" "${3:-}") \
    <(pilot_rows "$1/design.md" "${3:-}")
}
pilot_report docs/pilot/samples 2026-12-12
pilot_report docs/pilot/samples 2026-12-13 alumni
pilot_report docs/pilot/samples 2026-12-13 club
```

The [fictional sample](samples/) has seven saves on December 12. One week remains incomplete. Four of five known outcomes show returns. One completed week has no report. P05 returned on December 7, but the December 6 save counts toward returns only after December 13 ends.

For private results, enter the last complete local date. In a new shell, set `pilot` to the saved folder path and reload the functions above.

```bash
read -r -p 'Last complete local date (YYYY-MM-DD) ' cutoff
pilot_report "$pilot" "$cutoff"
pilot_report "$pilot" "$cutoff" alumni
pilot_report "$pilot" "$cutoff" club
```

Compare volunteers, saves, returns and further work by channel and task. Report `pendingWindows` and `unknown` separately. On December 13, the sample has three alumni returns and two club returns. Each channel has two returns with further work.

Wait for every saved attempt to complete seven days. Target seven saves from ten volunteers and confirmed returns from at least half of **all savers**. Seven saves require four returns. The script excludes unknown returns from its percentage. Use counts and flag decisions that depend on missing reports.

If both targets hold, favor the channel where the most volunteers returned and worked on their drafts. A tie gives no preference. Otherwise, fix the first obstacle and retest with three new volunteers.
