# Interview Workbench volunteer pilot

Use one release for each group. Record the URL or installer commit and platform before the session. Allow 25 minutes. Ask permission before observing or recording. Volunteers can use anonymous local practice. Each person keeps their code, design, and predictions.

## Invitations

Share the [question library](https://armandsyah.github.io/interview-mcp/practice/) or the [desktop download](https://armandsyah.github.io/interview-mcp/#download).
Invite each volunteer to choose any coding or system design question. They can browse and save without an account.
The [two captioned demonstrations](https://armandsyah.github.io/interview-mcp/#sample-sessions) are optional.
For the guided tasks below, ask volunteers to find *Maximum Sum of Consecutive Readings* or *Design a URL Shortener*.
Check that the isolated server is available before you ask anyone to run code in the browser.
Use an isolated backend for cloud failure tests.

Old invitations open the same app. Use the original site and browser profile to import work from the friends preview.
Select **Import preview work** to copy drafts, notes, checkpoints, and progress.
The app keeps existing work and leaves the originals in preview storage.
Select **Preview work** in the coding library to retry or download a copy before you clear site data.
The download can contain private notes and code.

## Optional browser check-in

Use the [coding library](https://armandsyah.github.io/interview-mcp/practice/?pilot=1) or [design library](https://armandsyah.github.io/interview-mcp/practice/design/?pilot=1) on a build that includes the check-in.
Ask each volunteer to use one browser profile on the same site throughout the pilot.
An invitation shows the controls. Only **Start check-in** starts the timer.
The volunteer can read the results under **Volunteer check-in** in either library.

| Measure | What the browser counts |
| --- | --- |
| Discovery | The first question opens within 60 seconds or later. For assigned tasks, verify that the volunteer chose the right question. |
| First save | The browser saves the first code change, design answer or diagram edit. Opening a starter or reading hints does not count. |
| Return | The volunteer reopens that draft on a later local calendar day within 168 hours of the first save. Code must use the same language. |
| Return action | After reopening, the volunteer edits the draft or runs examples or a custom input within the same window. |

The check-in stores times, question type, the first edited question ID, its language and the return action in this browser.
It excludes account details, searches and answers. It sends nothing and stays out of work transfers.
Ask volunteers to share only the outcomes they choose. Leave missing observations blank if storage fails or the volunteer changes profiles.
Select **Stop and delete check-in** to remove the record and keep the drafts.

## Moderator script

1. Start at the library in a fresh browser profile. Ask the candidate to find their assigned bank question within one minute.
2. For coding, ask them to solve the question and run its worked examples. Ask what the second example returned and why.
3. For the failed-case task, supply a draft that returns zero for all-negative inputs. Open the second worked example. The call is `peak_signal_window([-4, -2, -7], 2)`. The expected result is `-6`.
4. For design, ask them to trace one redirect. Then use the bank follow-up verbatim. “One campaign receives 30% of all redirect traffic. What changes in your design?”
5. Invite them to return on another day within seven days. Ask them to find their prior work, revise it, and open a related bank question.
6. With volunteers who use a keyboard or screen reader, use their usual setup. Record the first control they cannot reach or identify.

For step 3, use this synthetic draft in a fresh attempt. It passes the first worked example and returns `0` for the all-negative example. Keep these moderator notes out of view until the candidate has explained the result.

```python
def peak_signal_window(signals, size):
    best = 0
    for start in range(len(signals) - size + 1):
        best = max(best, sum(signals[start:start + size]))
    return best
```

**Next-day coding task.** Open [Longest Event Run With a Limit per Category](https://armandsyah.github.io/interview-mcp/practice/#0001-category-burst-window/python). Use the second worked example. Ask the candidate to predict the return before running it. The bank call is `longest_category_burst(["a", "a", "a"], 1)`. It returns `1` because a second consecutive event would exceed the category limit. Record whether the candidate explained that boundary unaided.

**Debrief and price.** After the unaided follow-up, open the [sample debrief](https://armandsyah.github.io/interview-mcp/#sample-debrief). Ask the volunteer to point to the run that supports the observation. Record the part they would use in their next interview. Then show the proposed $10 monthly price and the default of 20 shared coach requests per UTC day. One debrief uses one request. Ask whether they would pay that price and why. Record their answer separately from actual purchases.

Ask permission for one optional check-in. Give each volunteer an anonymous code. Record one row per person using the fields below. Leave unobserved outcomes blank. A saved attempt requires an edit. A meaningful return requires a new edit, run, or design revision on a later day. Exclude staff. Report coding and design separately.

| Volunteer code | Channel | Build and platform | Found in 60 seconds | Saved attempt date | Return date | Return action | First help needed | Independent follow-up |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |

Recruit ten volunteers and observe five first sessions. The first decision threshold is seven saved attempts and at least half of those candidates returning within seven days. Wait seven full days after each first save before counting a missing return. Repeat the most difficult task with three new volunteers after a fix.

## Summarize voluntary results offline

The [summary script](../site/scripts/pilot-results.mjs) reads local Markdown tables and prints aggregate counts and percentages as JSON.
It sends nothing and writes no files. It leaves earlier notes and browser records unchanged.

1. Copy the table above into two private files outside the repository, one for coding and one for design.
2. Include only the header, separator and data rows. Keep both header lines even for an empty group.
3. Include each volunteer once across both files, under their first task. Exclude staff and use unique anonymous codes.
4. Leave channel, build and help notes blank in these copies. Omit names and answers.
5. Convert earlier observations to the values below. Leave unknown outcomes blank. Use local dates in `YYYY-MM-DD` format.

| Field | Value for the script |
| --- | --- |
| Found in 60 seconds | Enter `yes` for success within one minute or `no` for an observed miss. |
| Saved attempt date | Enter the first edit date or `no` for a confirmed session without a save. |
| Return date | Enter the first qualifying reopen date. After 168 hours, enter `no` if the volunteer confirms no return. |
| Return action | For a qualifying return, enter `Edited code`, `Ran code` or `Revised design`. After 168 hours, enter `no` for a confirmed return without further work. |
| Independent follow-up | Enter `yes` for a correct unaided explanation on the next day. Enter `no` for an observed unsuccessful attempt. |

Use the browser check-in or direct observation to verify the same draft, language and 168-hour deadline.
Dates alone cannot verify those conditions. Leave both return fields blank without a confirmed save.

From the repository root, run Node.js 24 with the last complete local date and both files.
For example, use this command after December 12 ends.

```sh
node site/scripts/pilot-results.mjs 2026-12-12 ~/coding.md ~/design.md
```

The report shows totals and separate results for coding and design.
Discovery and independent follow-up rates use only observed outcomes. The save rate counts confirmed saves across all volunteers, including those with unknown save status.
A zero denominator gives `null` for the percentage.

The script sets aside all saves through the end of day seven, including early returns.
For example, the December 12 report includes December 5 saves and lists December 6 saves under `pendingWindows`.
Each return rate uses completed weeks with a known outcome for that measure.
A confirmed absence counts against both return rates. A reopen without further work counts only toward `sevenDayReturns`.
Check `unknown` counts and pending weeks before comparing results with the [launch targets](launch-plan.md#how-to-decide-whether-to-expand).
For seven confirmed saves, at least four volunteers must reopen their drafts.

## Release tester

Use disposable accounts A and B plus synthetic work. Record each call or click, expected result, actual result, and the preceding actions for every failure.

| Start | Action | Expected result |
| --- | --- | --- |
| A signed in on web and desktop | Share one answer on web. Reopen the interview on desktop. Leave another draft local. | Only the shared answer appears on desktop. Signing in alone sends no draft. |
| Older installed desktop build | Upgrade over the saved profile. Disconnect. Reopen code and a design checkpoint. Run Python and export. | The old grades, draft, and diagram survive. Open the exported file on another machine. |
| Staging worker with an accepted job | Interrupt the worker. Retry the request while the draft changes. Switch to B, then back to A. | B sees none of A’s work. A sees one result for the submitted revision. An admitted job uses one start, even if the service fails. |
| Finished mock with a paid test entitlement | Decline a review. Then select two turns, create the review twice, expire the plan, and export. | Decline uses zero units. Both creations return the same document and use one unit total. Export before the interview expires after 30 days of inactivity. The former subscriber can reopen and export it. |

Stop a release for lost work, an incorrect verified grade, a duplicate charge, or cross-account disclosure. Track payments and acquisition spending only after the paid pilot begins. Initial advertising spend is zero.

For a finished design interview, select two answers. With model sharing enabled, request the comparison. The export must contain the same bank scenario and two observations. Each quote must occur in the answer it references. Reopen the debrief and verify the allowance stays unchanged. With model sharing disabled, check that exporting sends no answers to a provider.

## Coach comparison and operating costs

Give the authored and hosted coaches the same failed bank example and saved prediction. Randomize which response the reviewer sees first. Hide the provider name. Record whether each response uses the correct evidence, reveals the solution, and helps the learner explain the next bank example unaided. Use a different example for the next-day task. Report counts by provider and task.

Use the [aggregate queries](design-and-coaching/pilot-metrics.sql) to get queue delay, execution time, service failures, and completed reviews. Use the [judge cost report](../services/code_judge/README.md#estimate-the-cost-of-queued-grades) to measure lease retries and cost per completed grade by language. Repeated reads of a request do not create additional queue rows. Include both model calls for each design comparison in the coach bill. Divide the coach bill by completed hosted reviews and saved design comparisons. Report an empty denominator as unavailable. Count paid conversions and refunds from the billing export. Divide campaign spend by new paying candidates from that channel. Keep the pilot at zero paid spend until observed revenue covers those costs over the chosen payback period.
