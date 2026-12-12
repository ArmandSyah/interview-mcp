# Coding question sources

These questions use original text, hints, examples, diagrams and tests.
The references identify the skills we compared on 12 December 2026.
We assume no permission to redistribute third-party material.
See the [LeetCode terms](https://leetcode.com/terms/) and [NeetCode terms](https://neetcode.io/terms).

## 0371 · Reverse a Linked List

[LeetCode 206](https://leetcode.com/problems/reverse-linked-list/) and [NeetCode](https://neetcode.io/problems/reverse-a-linked-list/question) cover link reversal.
Our exercise uses integer node indices so all eight languages can return both the head and the links.
The [PlantUML diagram](../problems/figures/0371-reverse-linked-list.puml) traces the original and reversed paths for the first example.

## 0372 · Count Jump Paths With Blocked Positions

[LeetCode 1871](https://leetcode.com/problems/jump-game-vii/) covers reachability with blocked positions.
[LeetCode 2466](https://leetcode.com/problems/count-ways-to-build-good-strings/) covers counts of ordered choices.
Our exercise asks for the number of valid paths and permits every jump length up to a given limit.
A moving sum keeps the running time linear.

## 0373–0380 · Core algorithms

The [NeetCode 150](https://neetcode.io/practice/practice/neetcode150) helped identify missing skills.
The links below identify the related task for each question. The same reuse terms apply to all eight additions.

| Question | Reference | What the exercise tests |
| --- | --- | --- |
| 0373 · Maximum Profit From One Stock Trade | [LeetCode 121](https://leetcode.com/problems/best-time-to-buy-and-sell-stock/) | Keep the lowest price before each possible sale. |
| 0374 · Product of All Other Elements | [LeetCode 238](https://leetcode.com/problems/product-of-array-except-self/) | Combine products from opposite directions, including when zeros occur. |
| 0375 · Read a Matrix in Spiral Order | [LeetCode 54](https://leetcode.com/problems/spiral-matrix/) | Move four boundaries without revisiting a cell. |
| 0376 · Longest Palindromic Substring | [LeetCode 5](https://leetcode.com/problems/longest-palindromic-substring/) | Check odd and even centers. Return the first match when lengths tie. |
| 0377 · Count Set Bits | [LeetCode 191](https://leetcode.com/problems/number-of-1-bits/) | Count ones, including the case where the entire value is zero. |
| 0378 · Trapped Rainwater | [LeetCode 42](https://leetcode.com/problems/trapping-rain-water/) | Determine water depth from the two tallest surrounding barriers. |
| 0379 · Move Zeros to the End | [LeetCode 283](https://leetcode.com/problems/move-zeroes/) | Keep nonzero values in order. Return the resulting array so every language can use the same grader. |
| 0380 · Search a Matrix With Sorted Rows and Columns | [LeetCode 240](https://leetcode.com/problems/search-a-2d-matrix-ii/) | Eliminate a row or column at each comparison. |
