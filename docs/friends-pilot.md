# Interview Workbench volunteer pilot

Use one release for each group. Record the URL or installer commit and platform before the session. Allow 25 minutes. Ask permission before observing or recording. Volunteers can use anonymous local practice. Each person keeps their code, design, and predictions.

## Invitations

- **Coding group.** Try [Maximum Sum of Consecutive Readings](https://armandsyah.github.io/interview-mcp/previews/friends/practice/?campaign=interview-club#0002-peak-signal-window/python). “The list `signals` contains readings in time order. Choose exactly `size` consecutive readings and add them together. Return the largest sum you can get. If every possible sum is negative, return the one closest to zero.”
- **Design group.** Try [Design a URL Shortener](https://armandsyah.github.io/interview-mcp/previews/friends/practice/design/?campaign=design-group#design-link-aliases). “A publisher prints a short link on a campaign poster. Design a URL shortener that lets the publisher set the destination and lets a visitor open it. Trace one redirect, then explain what changes when thousands of visitors scan that poster at once.”

These campaign links open the isolated friends preview. The preview uses separate browser storage. The [pilot home](https://armandsyah.github.io/interview-mcp/previews/friends/) includes two captioned demonstrations. When testing a candidate build, replace the origin and project path with its preview address. Preserve the query and question fragment. Check both links in a signed-out browser. Use an isolated backend for cloud failure tests. The hosted judge and paid review tests require the local test stack.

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

**Next-day coding task.** Open [Longest Event Run With a Limit per Category](https://armandsyah.github.io/interview-mcp/previews/friends/practice/#0001-category-burst-window/python). Use the second worked example. Ask the candidate to predict the return before running it. The bank call is `longest_category_burst(["a", "a", "a"], 1)`. It returns `1` because a second consecutive event would exceed the category limit. Record whether the candidate explained that boundary unaided.

**Debrief and price.** After the unaided follow-up, open the [sample debrief](https://armandsyah.github.io/interview-mcp/previews/friends/#debrief-preview). Ask the volunteer to point to the run that supports the observation. Record the part they would use in their next interview. Then show the proposed $10 monthly price and the default of 20 shared coach requests per UTC day. One debrief uses one request. Ask whether they would pay that price and why. Record their answer separately from actual purchases.

Ask permission for one optional check-in. Give each volunteer an anonymous code. Record one row per person using the fields below. Leave unobserved outcomes blank. A saved attempt requires an edit. A meaningful return requires a new edit, run, or design revision on a later day. Exclude staff. Report coding and design separately.

| Volunteer code | Channel | Build and platform | Found in 60 seconds | Saved attempt date | Return date | Return action | First help needed | Independent follow-up |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |

Recruit ten volunteers and observe five first sessions. The first decision threshold is seven saved attempts and at least half of those candidates returning within seven days. Wait seven days after each first session before counting a missing return. Repeat the most difficult task with three new volunteers after a fix.

## Release tester

Use disposable accounts A and B plus synthetic work. Record each call or click, expected result, actual result, and the preceding actions for every failure.

| Start | Action | Expected result |
| --- | --- | --- |
| A signed in on web and desktop | Share one answer on web. Reopen the interview on desktop. Leave another draft local. | Only the shared answer appears on desktop. Signing in alone sends no draft. |
| Older installed desktop build | Upgrade over the saved profile. Disconnect. Reopen code and a design checkpoint. Run Python and export. | The old grades, draft, and diagram survive. Open the exported file on another machine. |
| Staging worker with an accepted job | Interrupt the worker. Retry the request while the draft changes. Switch to B, then back to A. | B sees none of A’s work. A sees one result for the submitted revision. A service failure releases the allowance. |
| Finished mock with a paid test entitlement | Decline a review. Then select two turns, create the review twice, expire the plan, and export. | Decline uses zero units. Both creations return the same document and use one unit total. Export before the interview expires after 30 days of inactivity. The former subscriber can reopen and export it. |

Stop a release for lost work, an incorrect verified grade, a duplicate charge, or cross-account disclosure. Track payments and acquisition spending only after the paid pilot begins. Initial advertising spend is zero.

For a finished design interview, select two answers. With model sharing enabled, request the comparison. The export must contain the same bank scenario and two observations. Each quote must occur in the answer it references. Reopen the debrief and verify the allowance stays unchanged. With model sharing disabled, check that exporting sends no answers to a provider.

## Coach comparison and operating costs

Give the authored and hosted coaches the same failed bank example and saved prediction. Randomize which response the reviewer sees first. Hide the provider name. Record whether each response uses the correct evidence, reveals the solution, and helps the learner explain the next bank example unaided. Use a different example for the next-day task. Report counts by provider and task.

Use the [aggregate queries](design-and-coaching/pilot-metrics.sql) to get queue delay, execution time, service failures, and completed reviews. Compare admitted runs with unique requests to check retries. For the same period, divide the full worker bill, including idle time, by completed grades. For a shared worker, record the allocation by language. Include both model calls for each design comparison in the coach bill. Divide the coach bill by completed hosted reviews and saved design comparisons. Report an empty denominator as unavailable. Count paid conversions and refunds from the billing export. Divide campaign spend by new paying candidates from that channel. Keep the pilot at zero paid spend until observed revenue covers those costs over the chosen payback period.
