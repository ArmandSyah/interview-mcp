# Question catalog audit · 12 December 2026

The default coding library shows **370 distinct tasks**. Select **Show variants** to browse all 380 questions.
Search by ID or title to find any question. Topic and practice status filters include variants.
Each variant links to its main question in the library. Each question keeps its original ID, drafts, grades and links.
The change does not modify a question contract or require a new grading run.

Desktop groups due reviews by task. Use **Show all due reviews** to see every scheduled attempt.
If only a variant is due, the queue keeps it. Upcoming and paused reviews keep their schedules and order.
The displayed order does not change the saved queue.

## What changed

A task groups questions with the same required result, key constraint and reasoning.
A pattern is the first pattern tag, with [aliases for related labels](../shared/coaching/catalog.ts).
Questions can share a pattern and still require different decisions.

The comparison uses the same 380 starting questions for both recommendation rules.
The earlier rule counted shared tags and broke ties by question ID.
The new rule excludes the same task and prefers a different pattern within a shared topic.

| Path | Adjacent pairs before → after | Same task before → after | Same pattern before → after |
| --- | ---: | ---: | ---: |
| One recommendation per coding question | 380 → 380 | 7 (1.8%) → 0 | 125 (32.9%) → 0 |
| Default library in catalog order | 379 → 369 | 0 → 0 | 1 → 0 |
| Easy | 20 → 20 | 0 → 0 | 0 → 0 |
| Medium | 328 → 319 | 0 → 0 | 0 → 0 |
| Hard | 29 → 28 | 0 → 0 | 0 → 0 |
| Focused sliding windows | 28 → 28 | 0 → 0 | 9 → 9 |
| Focused linked lists | 14 → 14 | 0 → 0 | 7 → 7 |
| Focused binary search | 27 → 27 | 0 → 0 | 11 → 11 |

These are catalog measurements. They do not represent usage data. Personal queues depend on which reviews are due.
The order can repeat a pattern when the queue has too few alternatives.

## Confirmed pairs

The first four digits identify the question. The [shared list](../shared/coaching/catalog.ts) stores each full ID and the difference shown to learners.
Each row compares the descriptions, limits, hints and worked cases.

| Main | Variant | Required result and constraint | Reasoning and case evidence |
| --- | --- | --- | --- |
| 0001 | 0012 | Find the longest consecutive run where no category exceeds its limit. | Track counts in a moving window. Both five-item examples return 4 with a limit of 2. |
| 0015 | 0005 | Merge inclusive intervals when the gap stays within the limit. | Sort by start and extend the current end. Both merge ranges that meet when the limit is zero. |
| 0010 | 0054 | Maximize a sum without adjacent selections. | Compare skipping each value with taking it after a gap. Two end values of 10 give 20 in both tasks. |
| 0134 | 0278 | Count sets of exactly k available cells with distinct rows and columns. | Track occupied columns by row. Both open two-by-two boards have two valid selections of two cells. |
| 0203 | 0368 | Spell a word with a turn limit and no repeated cell. | Track visited cells and the previous direction. The first example of each counts no turn for the initial move. |
| 0272 | 0332 | Reach all nodes with the fewest extra starts or links from the original start. | Count unreachable source components. One added start or link can reach a cycle and its descendants. |
| 0282 | 0333 | Minimize removals under an overlap cap. Intervals exclude the end. | Remove the active interval that ends last. Three overlapping intervals need one removal at capacity two. |
| 0290 | 0369 | Minimize selected costs with a limit on consecutive skips, including either end. | Track the cheapest valid predecessor. Selecting indices 1 and 3 costs 3 in both first examples. |
| 0291 | 0370 | Maximize disjoint score pairs that meet a minimum gap. | Match lower and upper scores in sorted order. Equal scores produce zero pairs at gap one. |
| 0366 | 0303 | Merge the adjacent pair with the smallest sum. Break ties to the left. | Update neighboring pairs after each merge. Both include a zero-merge case that preserves order. |

Some similar questions need separate entries. In 0006 a badge can only be spent. In 0011 a directed link can restore permits.
Question 0139 returns bridge endpoints. Question 0277 returns edge indices and requires parallel edges to remain distinct.
Question 0041 allows immediate lane reuse. Question 0168 adds a cooldown that changes the answer for touching reservations.

The [eight additions from 0373 to 0380](coding-question-sources.md) fill separate gaps.
Question 0376 finds a contiguous palindrome. Question 0095 asks whether one deletion can make the entire string a palindrome.
Question 0378 measures water above bars. Question 0162 asks for a rectangle below their tops.
Question 0380 uses both sorted dimensions to find a value. Question 0161 selects an order statistic from independently sorted rows.

## Coverage and next additions

The bank contains 21 easy, 329 medium and 30 hard coding questions. The distinct list contains 21 easy, 320 medium and 29 hard tasks.
The [NeetCode 150](https://neetcode.io/practice/practice/neetcode150) lists 28 easy, 101 medium and 21 hard questions.
The [LeetCode 75 study plan](https://leetcode.com/studyplan/leetcode-75/) provides a smaller interview path.

Question 0371 adds an Easy linked-list reversal. Question 0372 adds a Medium problem about counting paths with blocked landings and a jump limit.
The linked-list filter includes 15 questions. The dynamic programming filter includes 67 questions, all Medium or Hard.
Review [Reverse Linked List](https://leetcode.com/problems/reverse-linked-list/) and [Climbing Stairs](https://leetcode.com/problems/climbing-stairs/) for the intended skills.
Write original prompts and cases. Record the source and reuse terms before publication.

## Review method and limits

Run these checks from the repository root with Node 24 and the Python project environment.

```sh
node site/scripts/catalog-audit.mjs
node site/test/library-progress.test.mjs
python -m tools.browser_catalog --check
python -m pytest tests/test_browser_catalog.py
```

The audit compares exact texts, title words and adjacent word pairs in descriptions.
The similarity score divides the number of shared terms by the number of distinct terms across both questions.
The script lists the ten closest pairs for each field. It never classifies a pair automatically.
All coding titles and descriptions are distinct as written. All 830 worked results match grading cases.
Every coding description names at least one input. This check cannot verify that every opening sentence fits the task.

The 139 system design questions have unique titles and descriptions.
Among the closest pairs, disk snapshots require consistent copies. Disk attachment requires exclusive write access after a failure.
Shared instruments require an exclusive reservation. Irrigation permits concurrent use within a flow limit.
No design questions were grouped. A full editorial review of each prompt and hint remains open.
