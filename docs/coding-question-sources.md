# Coding question sources

These two questions use original text, hints, examples, diagrams and tests.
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
