# Question review on December 12, 2026

This review compares the catalog with commit `34a41ab`. It covers 380 coding questions and 139 system design questions.
The review found no opening from another task. Some hints referred to old examples or used terms from an earlier version.
The changes affect 142 coding questions and 103 design questions. The other 274 questions have no changes.

All 830 worked examples matched inputs and expected results in the grading cases. All 3,084 grading cases and all starter signatures remain unchanged.
The comparison checks stored results. It does not run a solution for each language.
Existing attempts refer to the previous revision. New attempts receive the revised wording.

## Second review of system design questions

The second review compares 139 questions with `71cb895`. It revises 132 question records and leaves seven unchanged.
The five introductory questions, the restaurant waitlist and the moderation appeal retain their original prompts.
The review also covers coaching examples, hints and follow-up questions. These can change independently of the prompt.

For example, `design-recall-notices` now gives the customer two kettles on one receipt.
The first notice covers 71234 and excludes 85432. After the correction, neither kettle needs to go back.
The receipt alone cannot answer the question. The customer can find the numbers on the bottom of the kettles.

The catalog tests compare each question with its own examples and check the links between revisions.
They cannot measure whether a first-time reader understands the question.

## Coding questions

Each number identifies the first four digits of one question ID.

| ID | What we checked | Change |
| --- | --- | --- |
| 0001 | The last four events include two logins. The full list includes three. | — |
| 0002 | A window of size one shares no reading with the next window. | Removed the hint’s claim that adjacent windows share most readings. |
| 0003 | Two matching pairs end at index 3. The earlier index wins. | — |
| 0004 | Intervals that just touch return False. | Used Python Boolean spelling throughout. |
| 0005 | The third example lists [4, 5] before [1, 2]. Their gap is 2. | Explained that the comparison follows sorting. |
| 0006 | A locked corridor costs one badge in either direction. | Clarified the initial badge count. |
| 0007 | Repeating the edge from 0 to 2 does not require a second run. | Stated the duplicate rule and aligned Boolean spelling. |
| 0008 | Two scores of 95 rank IDs 1 and 2 in that order. | Removed a repeated storage rule. The limit remains in Constraints. |
| 0009 | Swapping 2 and 8 puts both qualifying scores first. | Replaced the reference to a line with the resulting array. |
| 0010 | The empty list gives 0. Nonadjacent tens give 20. | Stated the empty result and removed an unexplained project reference. |
| 0011 | Repeating the cycle twice yields two permits and a five-step route. | Clarified the initial permit count. |
| 0012 | Selecting a, b, c would skip the second b. The maximum length is 2. | — |
| 0013 | Equal severity favors earlier time, then smaller ID. | — |
| 0014 | Taking entry 0 blocks entries 1 and 2. Taking entry 3 gives 15. | Distinguished a voluntary skip from an active cooldown. |
| 0015 | A nested hold cannot shorten the range ending on day 8. | — |
| 0016 | The prefix check identifies checkout but is absent as a command, so it returns −1. | — |
| 0017 | A mismatched close returns its index. A leftover opening returns the list length. | — |
| 0018 | Splitting after the second entry produces sums 9 and 14. | — |
| 0019 | A square with four cells has side length 2. An empty row gives 0. | — |
| 0020 | The two unpaired values return in increasing order, including negatives. | — |
| 0021 | No groups give one choice. A group with no options gives zero. | — |
| 0022 | Follow the links before pairing the ends. Equality with the limit does not count. | — |
| 0023 | Three requirements compete for two credits of 4. | Corrected the nonexistent third credit and stated the matching rule. |
| 0024 | Four leaves and one root have equal subtree sums. | — |
| 0025 | The point [2, 1] gives total distance 5. | Stated that no points give a total of 0. |
| 0026 | Three adjacent pairs and the full array each sum to zero. | Removed the ambiguous phrase about starting at −1. |
| 0027 | Duplicate timestamps at tolerance zero produce two distinct index pairs. | — |
| 0028 | Equal loads favor worker 0. The example ends at [12, 6]. | Specified the worker index range and initial load. |
| 0029 | At time 3 one reservation ends and the next starts. Only one counts. | — |
| 0030 | A zero-weight edge costs 0. No targets give −1 for each node. | — |
| 0031 | Three equal costs of 3 fit a budget of 3 only in windows of length at most two. | Fixed the right edge before asking how to shorten the window. |
| 0032 | Equal values at indices 1 and 2 both wait for index 3. | — |
| 0033 | Two centers of radius 4 cover the five positions. | Specified radius 0 for empty input. |
| 0034 | Two copies of aa build aaaa for 8. | Specified cost 0 for an empty target. |
| 0035 | A child can tie its largest ancestor. A missing parent excludes descendants. | — |
| 0036 | The dependency diamond takes three rounds. A cycle gives −1. | Specified 0 rounds for no jobs. |
| 0037 | /api does not match /apiary. The root route has length zero. | — |
| 0038 | Stable partition places values equal to the pivot in the second group. | — |
| 0039 | The two selected tasks finish at times 4 and 6. | Corrected the claim that both finish at time 6. |
| 0040 | After 2 repeats, 3 becomes the first unique code until it repeats. | — |
| 0041 | Intervals that meet at an endpoint need only one group. | — |
| 0042 | A single cell costs its value. A blocked start has no path. | Distinguished the start from later cells and excluded unreachable paths. |
| 0043 | A full three-by-three grid contains nine rectangles. | — |
| 0044 | The range 25 through 30 retains only the bits for 16 and 8. | — |
| 0045 | Blocking a next to b leaves two orders of three labels. | A conflict rejects one choice, without stopping the search. |
| 0046 | A path of weight-4 links meets a threshold of 4 and fails at 5. | Clarified query order and inclusive thresholds. Aligned Boolean spelling. |
| 0047 | Four equal ones form two disjoint pairs at limit 2. | — |
| 0048 | For the prefix [12, 4], the lower median is 4. | — |
| 0049 | Adding a nonnegative entry cannot lower the window sum. | Replaced a hint about scores with the actual events input. |
| 0050 | The path from 3 to 5 has four edges. | Named the two paths and the root in the first hint. |
| 0051 | A self-conflict rules out both group assignments. | Used Python Boolean spelling throughout. |
| 0052 | The duplicate 7 contributes nothing to the consecutive run from −2 through 1. | — |
| 0053 | Three identical intervals require two removals. | — |
| 0054 | Taking indices 0, 2 and 4 gives 19. | — |
| 0055 | Removing 2 and −2 exposes 1 and −1 for a second cancellation. | — |
| 0056 | Totals [2, 2, 5, 10] first reach 2 on day 0. | Explained day indexing and the order of the answers. |
| 0057 | `payrolltax` matches `pay` and `payroll`. The longer prefix allows the key. | — |
| 0058 | Starting at index 1 excludes 99. The second 5 contributes nothing. | — |
| 0059 | A unit square supplies four distinct right-angle vertices. | — |
| 0060 | Two rows and one column make a valid choice impossible. | — |
| 0061 | Four equal entries give six distances totaling 10. | — |
| 0062 | Six subarrays of [2, 2, 2] contribute 12 before the modulus. | — |
| 0063 | Event 0 occurs at 5, 7, 9 and 11. | Listed the first four times without implying that the event stops repeating. |
| 0064 | Duplicate starts do not reduce the distance below 0. Unreachable nodes get −1. | — |
| 0065 | The two adjacent pairs cost 7 and 8, including overhead. | — |
| 0066 | Removing 10 and 20 leaves four scores with range 2. | — |
| 0067 | All six subarrays of three zeros qualify. | Use values throughout both examples. |
| 0068 | The empty subset qualifies at zero minutes only when no categories are required. | Limit pruning to extensions of the same subset. |
| 0069 | Two reversals reach vertex 4. A disconnected vertex gets −1. | State the direction of each edge. |
| 0070 | Deleting cache from both tracks costs two deletions. | — |
| 0071 | Restoring [5, −2] returns the sum to 3. | Explain how a snapshot can also restore the sum. |
| 0072 | Positions 3, 11 and 20 give a minimum gap of 8. | — |
| 0073 | The inclusive gaps are [3, 3] and [8, 10]. | Advance past gaps already reported. |
| 0074 | A shared value gives width zero. Equal widths favor the smaller left endpoint. | Specify what goes in the heap. |
| 0075 | The path 1 → 0 → 2 → 3 contains four nodes. | — |
| 0076 | Alternating labels a, b, a, b permit a cycle of length four. | — |
| 0077 | The pattern de???? matches deploy and delete. | — |
| 0078 | Equal middle scores in [4, 7, 7, 2] permit a total of 6. | — |
| 0079 | Both copies of a count in [a, b, a]. | — |
| 0080 | The three-day and six-day passes cost 16 together. | — |
| 0081 | Deleting two copies of 5 qualifies a subarray of original length 6. | Use values and subarrays instead of IDs. |
| 0082 | Removing [3, 5] reduces the required side length to 2. | Account for tied coordinate extremes. |
| 0083 | The sequence 0 → 1 → 2 → 3 → 1 first repeats node 1. | Give the pointer speeds for both phases. |
| 0084 | The two copies of 5 each differ from 4 in one bit. | — |
| 0085 | At limit 4, five subtrees qualify and the root fails. | — |
| 0086 | The duplicate 2 leaves 3 missing from [4, 1, 2, 6, 2]. | — |
| 0087 | A tie at time 4 goes to job 1 before job 3. | — |
| 0088 | Two diagonally adjacent interior ones form two regions. | Identify the cells by their grid value. |
| 0089 | [2, 5) joins [1, 2) to [5, 7). A gap of one remains separate. | Distinguish a gap from touching endpoints. |
| 0090 | Three equal entries yield spans 1, 2 and 3. | — |
| 0091 | 20 appears at index 4 after rotation. | — |
| 0092 | The cheapest route costs 170 with two edges and 500 with one. | — |
| 0093 | Multiplying −4, 3 and −2 gives 24. | — |
| 0094 | r5x produces four strings. The digit stays in place. | Specify which branch comes first. |
| 0095 | Deleting d from deeee leaves a palindrome. | Allow equivalent deletions of repeated letters. |
| 0096 | The first four entries contain two zeros and two ones. | — |
| 0097 | api.internal overrides .internal. Missing suffixes return 1. | — |
| 0098 | A self-loop qualifies immediately. A repeated edge qualifies on its second occurrence. | — |
| 0099 | The jumps 0 → 1 → 4 → 6 reach the end in three steps. | — |
| 0100 | Four paths from the left and two from above give six paths. | Explain how to initialize the first cell. |
| 0101 | The four values 6, 8, 5 and 7 have range 3. | — |
| 0102 | Merge costs of 10, 18 and 30 total 58. | — |
| 0103 | The fourth difference in [0, 3, 3, 5, 5, 8] is 5. | Count differences up to the candidate value. |
| 0104 | Removing −7 leaves a sum of 9. All-negative input still requires an entry. | — |
| 0105 | The three copies of 3, 8 and 14 leave 21. | — |
| 0106 | Opposite directions do not match. Repeated coordinates do. | Treat vertical rays and opposite directions explicitly. |
| 0107 | The inclusive bounds 6 and 8 admit four index pairs. | Clarify which lower bound to subtract. |
| 0108 | Waiving the cost of 20 leaves a path cost of 1. | Explain the two choices at each edge. |
| 0109 | A new record after undo clears the redo history. | — |
| 0110 | Counts [2, 1, 1] give six sequences, including those starting with zero. | Use digits consistently and state that all copies are required. |
| 0111 | Two different source labels cannot both map to x. | — |
| 0112 | Indices 3 and 6 span four positions including two missing nodes. | Explain both spellings of a missing child. |
| 0113 | Touching three-unit intervals give six units at threshold 2. | Exclude the end time and handle simultaneous changes. |
| 0114 | The requirement does not reduce the budget. Gains 3 and 10 raise 2 to 15. | — |
| 0115 | Columns 0, 2 and 1 give 17 minus 3 in movement costs. | — |
| 0116 | The third grant reaches [2, 2, 3] and meets all requirements. | Explain how to combine range additions. |
| 0117 | Removing BB lets the two A entries join and disappear. | — |
| 0118 | A path to a cycle disqualifies vertex 2 even with an exit to 5. | Refer to vertices instead of undefined labels. |
| 0119 | Groups [4, 2] and [7, 3, 6] have maximums 4 and 7. | Use groups throughout the examples and hints. |
| 0120 | A zero requirement admits all three pairs of three entries. | Exclude self-pairs before removing duplicate orders. |
| 0121 | Two leaf sums, 13 and 12, fall in the inclusive range [12, 14]. | Clarify the compact tree format and missing children. |
| 0122 | Two a entries and one b require a window of length three. | — |
| 0123 | Two slots on day 2 allow all four jobs to finish. | Explain how to use several slots on one day. |
| 0124 | One cell on each arm produces a cross of order 2. | Use ones and cross order consistently. |
| 0125 | Filling the complete gap from 3 to 5 gives a span of 6. | — |
| 0126 | Both copies of aa count. An empty prefix matches every entry. | Explain duplicate and empty prefix counts. |
| 0127 | Moving to the parent at the root leaves the path empty. | — |
| 0128 | The five smallest distinct values are 1, 2, 3, 4 and 9. | Use values instead of IDs and name the heap operation. |
| 0129 | Removing vertex 2 yields sorted sums [5, 6, 7]. | — |
| 0130 | Selecting 5 and 6 gives 11. The empty selection beats negative scores. | Remove the unrelated references to days. |
| 0131 | Three requests at time 1 can use the one matching acknowledgement only once. | — |
| 0132 | Reversing groups of three leaves the last two values in order. | — |
| 0133 | Orthogonal moves from 4 through 9 give length 6. Equal values cannot extend the path. | — |
| 0134 | Two markers fit either diagonal on an open 2 × 2 board. Zero markers give one placement. | — |
| 0135 | Removing [3, 5] leaves y = x. A vertical line needs no removal. | — |
| 0136 | Both 8 and 4 occur three times. The 4s span five positions. | Clarified the tie and removed references to a collision level. |
| 0137 | Cap 18 removes 14 units. Cap 17 removes 16, above the budget of 15. | Separated the cap operation from the budget and clarified the search. |
| 0138 | In [7, 3, 5, 5, 9], the first 5 hides the second from 7. The 9 remains visible. | Explained why an equal stack entry must be replaced. |
| 0139 | Only [1, 3] and [3, 4] connect the tail to the triangle and to its last vertex. | Included the time to sort the bridges. |
| 0140 | A zero-length interval can follow itself. Equal starts favor the smaller original index. | Included the end time and tie rule in the hints. |
| 0141 | The AND of [7, 3, 5] is 1. Removing 3 or 5 increases it. | Removed graph terms and showed the AND after each independent removal. |
| 0142 | A query of cat skips both exact copies before matching cut at index 2. | Corrected trie search state, index choice and search cost. |
| 0143 | Three copies of 1 give three distinct pairs for a sum of 2. | Explained index choices and the modulus. |
| 0144 | Halving 20 and then both 10s leaves 17. | Explained reinsertion and corrected the heap operation count. |
| 0145 | Missing nodes consume no child entries. Nodes 6 and 8 share column zero. | — |
| 0146 | The path costing 7 has one flagged edge. The path costing 10 has two. | Explained why each vertex needs two costs. |
| 0147 | Replacing b in [a, b, a, a] gives a run of four. | — |
| 0148 | The group [1, 2, 4] exactly meets the range limit of 3. | Used the same term for groups and clarified the inclusive bound. |
| 0149 | Deleting cache and inserting queue costs 2. The other entries stay in order. | — |
| 0150 | The four subarrays in the first example sum to 4, 8, 4 and 4. | — |
| 0151 | Both sequences end chunks at bytes 5 and 10. Byte zero does not count. | Removed the false warning about intersecting prefix totals. |
| 0152 | The first three leaves disappear together. Their two parents disappear next. | — |
| 0153 | Splitting aaaa into three palindromes allows the double letter in any of three positions. | — |
| 0154 | One self-loop and a connected pair with both directions give two components. | Replaced queue handoffs with reachability in both directions. |
| 0155 | Intervals ending and starting at 4 share no time. Exact minimum duration qualifies. | — |
| 0156 | Three equal codes with a permitted gap of 2 give three index pairs. | — |
| 0157 | A lookahead of zero includes all reachable nodes. Equal following values qualify. | Replaced unrelated scores with node values and identified the deque. |
| 0158 | For [5, 5, 5, 6], the return order is [6, 5]. | Explained how the XOR bit separates the two values. |
| 0159 | Swapping index 2 alone makes both arrays strictly increasing in example 1. | Replaced lanes and stages with array indices. |
| 0160 | Empty sources give 0. Duplicate source 0 still reaches three vertices in a chain. | Added the missing empty-source check and removed service terminology. |
| 0161 | Three copies of 1 occupy the first three ranks. Rank 4 gives 2. | — |
| 0162 | Adjacent bars of height 8 give an area of 16. | — |
| 0163 | Stops at 8 and 22 give 49 units of range. One stop cannot reach 48. | — |
| 0164 | Both read and ream have every prefix. Alphabetical order selects read. | — |
| 0165 | A charge of 8 produces 5, 9, 3 and 1 along the chosen path. | — |
| 0166 | The last six entries in example 1 contain two copies of each value. | — |
| 0167 | Duplicate sources and edges give one new failure per wave in example 2. | — |
| 0168 | A lane released at end plus cooldown accepts a reservation at that exact time. | — |
| 0169 | [2, 0, 4] covers mask 6. A required mask of zero permits an empty subarray. | — |
| 0170 | The downward path 1, 2, 5 alternates parity and contains three nodes. | — |
| 0171 | A split after the second label puts login and error on both sides. | — |
| 0172 | A head of 1 skips 99. The first reachable node has position 1. | — |
| 0173 | Parallel edges costing 10 and 2 allow total cost 5 with the edge costing 3. | Removed the unrelated repair scenario. |
| 0174 | Two roles forced to seat 0 give no assignment. No roles give one empty assignment. | — |
| 0175 | Exact prefix aa matches aa before aaa. The empty prefix matches every command. | Included the prefix node itself in the trie hint. |
| 0176 | At x = 1.5, x = 1 needs a matching point at x = 2. | — |
| 0177 | A limit of 5 needs four splits for [7, 17]. A limit of 4 needs five. | Showed the pieces and distinguished pieces from splits. |
| 0178 | The inner group doubles 4 to 8. The outer group contributes 32 and the total is 34. | Included the last number when the string ends without a bracket. |
| 0179 | Both paths in a single column collect each cell once for 10. | Made straight moves explicit and corrected the time per row to quadratic. |
| 0180 | Three increments turn 3 into 6 and produce three copies of 6. | — |
| 0181 | Three copies of a with a cooldown of 2 require at least seven slots. | — |
| 0182 | Clearing the bit worth 4 in both 12 and 5 costs two flips. | — |
| 0183 | Both closed intervals [5, 5] contain the same point. | Specified end-time order before skipping covered intervals. |
| 0184 | [1, 2, 2, 3] allows one copy of 2 for a length of 3. | Replaced release language and explained the equal-value case. |
| 0185 | A common value of 5 gives zero difference. An empty list gives −1. | — |
| 0186 | The gap of 2 disqualifies 7 even though its next gap is 3. | — |
| 0187 | Adding 2 to [3, 1, 7] covers every sum through 13. | Specified sorted order and explained when to add the missing sum. |
| 0188 | Touching intervals worth 5 and 6 beat the overlapping interval worth 10. | Specified which example and included equal end times in the hint. |
| 0189 | The route with sum 7 has remainder 1 modulo 3. The other route sums to 8. | — |
| 0190 | Three rotations of three reachable nodes restore the original order. An empty list gives []. | Handled an empty list before taking the remainder. |
| 0191 | Five labels with count 2 can retain counts 2 and 1, requiring seven deletions. | Removed the false requirement to process larger counts first. |
| 0192 | In 2314, both 23 and 14 can split independently, giving four possibilities. | — |
| 0193 | Equal sums use the smaller first index. Different index pairs can repeat [2, 0]. | Allowed equal successive sums and corrected duplicate-index wording. |
| 0194 | The value 11 in the right subtree of 12 invalidates the root. Both children still have valid size 3. | — |
| 0195 | The XOR of 18 and 11 is 25. A single index gives zero. | — |
| 0196 | The shift from az to ba wraps from z to a. Three one-letter strings give three pairs. | — |
| 0197 | A zero limit on distinct labels excludes every nonempty subarray. | Removed references to events in the hints and example. |
| 0198 | A triangle has three edges. A chain gives −1. | Replaced services with vertices. Explained why two search paths can share an initial segment. |
| 0199 | The event with priority 10 expires at time 4. The result at that time is 3. | — |
| 0200 | Removing 6 and 8 preserves the order of 1, 3 and 5. | Clarified how to reach the requested length after the scan. |
| 0201 | Sorting the four values from 3 through 2 restores order. Equal neighbors need no change. | — |
| 0202 | The path with weights 3, 4 and 5 costs 5. A path to the same vertex costs zero. | — |
| 0203 | LEUSR needs three turns. The first move sets the direction. | — |
| 0204 | A missing center adds four inner edges. The eight squares have perimeter 16. | — |
| 0205 | The inclusive range from 5 to 5 counts all three copies of 5. | — |
| 0206 | A shorter path can conflict with a longer path that came first. | — |
| 0207 | The single label bd supplies two letters. An empty requirement accepts every subtree. | Distinguished letters from whole labels in the hints and solution. |
| 0208 | A sum limit of 3 allows two partitions of [2, 1, 3]. The empty array has one partition. | — |
| 0209 | Levels [1, 3] skip the parent at depth 2. The entire result is empty. | — |
| 0210 | The key in room 2 unlocks room 3. Locked starting rooms still need keys. | — |
| 0211 | One occurrence among four is exactly one quarter, so it fails the strict threshold. | — |
| 0212 | Day 2 has values [6, 7, 7]. Day 3 is the first day with two values at least 8. | — |
| 0213 | Moving one unit from the first bucket and two from the second costs three moves. | — |
| 0214 | Two copies of aa yield six choices of positions for the left string. | — |
| 0215 | A sensor at the query point gives distance zero. A different row and column give −1. | — |
| 0216 | Indices 2 and 4 also qualify because both differences equal 2. | — |
| 0217 | The inner values one and two hide root. Two grading cases use digit strings. | Allowed digits in values and clarified restoration after repeated assignments. |
| 0218 | The node with value 4 receives −1 + 9. The missing position remains empty. | — |
| 0219 | A conflict between a vertex and itself makes the partition impossible. | — |
| 0220 | Jumps from 0 to 2 to 4 cost 3 including both endpoints. | — |
| 0221 | With capacity 2, evicting 2 before 1 on request 3 gives four misses. | — |
| 0222 | The third positive integer absent from [2, 4, 5, 9] is 6. | — |
| 0223 | Starting at index 1 skips the unrelated value 99. The middle value appears once. | — |
| 0224 | All three subsets sum to 8. A value of 5 cannot fit a target of 4. | — |
| 0225 | Setting the lowest zero bit of 10 gives 11. Their XOR is 1. | Replaced cost and distance language with bit operations. |
| 0226 | The value 2 occurs at least twice in both arrays. Only one copy appears in the result. | — |
| 0227 | The interval [1, 6) contains both shorter intervals with the same start. | — |
| 0228 | Pairwise prefix lengths 3, 2 and 2 sum to 7. Repeated strings count by index. | — |
| 0229 | Blocked endpoints both count against the limit. With two exceptions, the cheaper route costs 2. | — |
| 0230 | Three equal codes give six nonempty subarrays with one distinct code. Zero distinct codes give none. | Restricted the subtraction hint to positive k. |
| 0231 | Only the splits after 2 and 4 have a left maximum no larger than the right minimum. | — |
| 0232 | The pop sequence 4, 6, 9, 8 respects stack order. Repeated output 1, 1 fails. | — |
| 0233 | The root average is 32 / 6. The other qualifying averages are 9 and 10. | Showed actual averages in place of unexplained loads. |
| 0234 | Repeated edges from 0 to 1 contribute one path. | — |
| 0235 | Paying zero twice in [0, 10, 0, 10] earns the two credits needed for a total cost of zero. | Explained zero-price earnings and spending without a new credit. |
| 0236 | At time 5, combining 10 and −8 gives 2. It never reaches 5. | — |
| 0237 | Page size 3 gives eight pages. Three groups cannot fit into two pages. | — |
| 0238 | The excluded zero splits the common sequence into two runs of length 2. | — |
| 0239 | Prerequisites constrain the full prefix. Forbidden adjacency depends on its last number. | Clarified which candidates need the adjacency check. |
| 0240 | Bitwise AND of 14 and 13 gives 12. Duplicate masks at distinct indices count. | — |
| 0241 | Three equal IDs form three matching pairs. Four form six pairs. | — |
| 0242 | Adjacent intervals meet at 2 with no gap. The range [8, 10) remains uncovered. | — |
| 0243 | Two packs of 5 and one of 1 form 11. Even sizes cannot form 5. | — |
| 0244 | Both chains first reach the shared suffix at index 2. Equal heads intersect immediately. | — |
| 0245 | [0, 4) and [7, 10) need the middle interval to cover the gap. | Replaced timeline references with the actual interval bounds. |
| 0246 | Negative 3 pairs with negative 6. Three zeros cannot form complete pairs. | — |
| 0247 | Changing cells [0, 2] and [0, 3] connects both regions through shared sides. | — |
| 0248 | A missing parent consumes no child entries. The deepest values 7 and 9 sum to 16. | — |
| 0249 | The first three letters of aaab fail. The match for aab starts at 1. | — |
| 0250 | Sorting sends the main diagonal to [0, 6, 7]. Both [] and [[]] preserve their shape. | Stated the size limit without indexing a nonexistent first row. |
| 0251 | The sums of −1 and 1, and of 2 and 4, are both divisible by 3. | — |
| 0252 | A single # is valid. An extra # after both children makes the sequence invalid. | — |
| 0253 | A reachable cycle fails even when another path reaches the destination. | — |
| 0254 | The first merge gives 10. The second gives 25. Both remaining values meet 12. | Replaced references to scores with array values. |
| 0255 | Inserting p after r in rkpr yields rpkpr. A palindrome needs no insertion. | — |
| 0256 | Both copies of the edge from 0 to 1 appear in the four-vertex sequence. | — |
| 0257 | Each corner gives one triangle. Rotated perpendicular segments qualify too. | — |
| 0258 | Splitting 5 into three parts and 4 into two parts costs three splits. | — |
| 0259 | The matches for new and renew end together. The earlier start gives [1, 6]. | — |
| 0260 | The two shortest windows start at 2 and 8. The earlier one has exclusive end 7. | — |
| 0261 | Two width-2 increments on [1, 2, 1] give [2, 4, 2]. | — |
| 0262 | Two identical pairs cannot nest directly, but a different pair can separate them. | Showed both nesting patterns. |
| 0263 | Removing either copy of [2, 6) leaves length 4. | Explained the index 0 tie using intervals. |
| 0264 | Alternating reviewers costs 3 for items and 4 for switches. | Specified that a switch starts a streak of one. |
| 0265 | Only repeated labels inside the window matter. The end index 4 is exclusive. | Explained which earlier event to remove and how to preserve the earliest tie. |
| 0266 | [1, 2, 2, 1, 2, 1] permits cuts 2, 3 and 4. | Described how a single value changes sides. |
| 0267 | [1, 4, 6, 10] preserves both orders and costs 9. | Explained why the last element matters even when both prefix lengths are known. |
| 0268 | Counting −10 as zero gives a path sum of 18. | — |
| 0269 | ID 2 wins a priority tie. Later updates and cancellations change the leader. | — |
| 0270 | [7, 7, 3] has longest lengths 3 for AND 3 and 2 for AND 7. | — |
| 0271 | [1, 3, 2] with length limit 2 gives ranges 2 and 1. | Replaced geometric shorthand with the subarray length L + R + 1. |
| 0272 | The original start 0 needs two extra starts at 1 and 5. | Distinguished the original start from each extra start. |
| 0273 | Two fragmentations tie in length. The one beginning with "au" precedes "aud". | — |
| 0274 | [1, 2, 2, 3] has two triples with spread at most 1. | — |
| 0275 | The head at node 2 starts on a two-node cycle. A head of −1 gives [0, 0]. | — |
| 0276 | Equal expected times can match distinct observations with the same time. | Explained the sorted comparison for a proposed tolerance. |
| 0277 | The parallel edges between 1 and 3 protect each other. Only edge 4 is a bridge. | Replaced traversal jargon with a test of endpoint connectivity. |
| 0278 | Choosing two cells from a full 2 × 2 grid permits either diagonal. | — |
| 0279 | Deleting 10 joins runs into length 5. An empty input gives 0. | Stated the empty result. |
| 0280 | Each [1, 1] gives two sums of 1 and one of 2, for five matches. | — |
| 0281 | Starting at 3 and changing 8 to 1 matches all seven entries. Empty input gives 0. | Stated the result when no nonempty match exists. |
| 0282 | Half-open intervals that only touch can share capacity 1. | — |
| 0283 | [0, 0, 4] needs five adjacent moves to reach [2, 1, 1]. | Counted boundary crossings without assuming a zero element can send a unit. |
| 0284 | Four collinear points give no parallelogram even when two diagonals share a midpoint. | — |
| 0285 | All three nonempty subarrays of [0, 0] have zero set bits after XOR. | — |
| 0286 | The balanced subarrays with costs 4 and 8 both qualify for modulus 4. | Explained the two prefix comparisons and the empty prefix. |
| 0287 | Removing the root of the seven-node tree leaves two groups of three. | — |
| 0288 | All shortest routes pass through 0, 3 and 6. Identical endpoints give one node. | Specified the graph direction for each search. |
| 0289 | [1, 4] and [13, 15] give maximum spread 3 with two unused values. | — |
| 0290 | The limit includes leading and trailing skips. With zero skips, [4, 2, 6] costs 12. | — |
| 0291 | Four scores of 5 form two disjoint pairs when the minimum gap is zero. | Allowed equal scores in the hint and used indices in the example. |
| 0292 | Serving tasks with penalties 5 and 4 by days 1 and 2 leaves penalty 2. | — |
| 0293 | Selecting "car" also covers "cart". Selecting "cart" alone scores 8. | Included commands ending exactly at the selected prefix. |
| 0294 | Merging [1, 2, 3] costs 3 plus a discounted 3. | Distinguished the discounted price from the merged pile size. |
| 0295 | [0, 0, 0] needs three increments to reach [0, 1, 2]. | Removed a false claim that assigned IDs cannot exceed later original values. |
| 0296 | An outer rollback reverses an inner commit. The final value is 0 and the peak is 9. | Distinguished restoring a saved total from removing it. |
| 0297 | Times 4, 2, 6, 6 give coverage at 6. Input order need not match time order. | Distinguished simultaneous activation from adjacent entries in the input. |
| 0298 | Separate intervals may cover points 1 and 5 without covering the gap. | — |
| 0299 | [1, 1, 1, 2] has just one distinct repeated value. | — |
| 0300 | Reflection across x = 2 includes the point on the axis exactly once. | — |
| 0301 | A reversed match of length 3 at index 0 wins the tie over a later forward match. | — |
| 0302 | Successive activations occur in separate rounds [0, 0, 1, 2, 3, 4]. | — |
| 0303 | A tie among adjacent sums in [2, 2, 2, 2] merges the first pair. | — |
| 0304 | Right-down-down-right and down-right-right-down each turn exactly twice. | — |
| 0305 | Three zero masks at distinct positions form three valid pairs. | Used indices in the example and excluded only a zero paired with its own index. |
| 0306 | [4, 1, 3, 2] has four inversions. A limit of three permits length 3. | — |
| 0307 | Raising 2 to 5 costs three moves and makes the second smallest value 5. | — |
| 0308 | Each leaf needs its own camera when the central node cannot hold one. | — |
| 0309 | Two choices of opposite participants times two assignments of the others give four. | — |
| 0310 | At time 4, the next departure after offset 3 with period 5 is 8. Arrival is 10. | — |
| 0311 | Swapping positions 1–2 with position 4 gives node order [0, 4, 3, 1, 2]. | — |
| 0312 | The inclusive product bounds −8 and −2 admit both endpoints and −3. | — |
| 0313 | Two flips give 001100 with three legal runs, including two runs of zeros. | Restricted the opposite-bit requirement to the immediately preceding run. |
| 0314 | Two copies of "cat" have no unique prefix. After one removal, "c" works. | — |
| 0315 | The two largest values in successive windows sum to 7 and 9. | — |
| 0316 | [5, 5, −6] becomes [5, −1] and then [4]. | — |
| 0317 | The coverage lengths at multiplicities 1, 2 and 3 are [3, 3, 0]. | — |
| 0318 | [5, −5] permits either move because an empty side sums to zero. | Gave the correct sign for each direction and allowed no move. |
| 0319 | Horizontal shifts 0 and 1 tie at two points. The smaller shift wins. | — |
| 0320 | Adding 3 and 6 between 0 and 10 gives maximum gap 4. | Corrected a title that implied all integers had to be consecutive. |
| 0321 | The path with providers 0, 1, 0 cannot reach node 3 on its third move. | — |
| 0322 | A query with offset zero counts the starting node, including a leaf. | — |
| 0323 | The subsequence 2, 10, 4, 11, 3 alternates with each change at least 4. | — |
| 0324 | A size limit of 3 requires at least three batches for seven labels. | — |
| 0325 | The window [4, 1, 3] qualifies at a limit of 3. | Clarified when duplicate values leave a window. |
| 0326 | Matching labels can change from b to c without ending the five-position run. | Distinguished equal stream lengths from different numbers of runs. |
| 0327 | The word do precedes dog. Repeated queries return repeated ranks. | — |
| 0328 | The mask 6 adds no new XOR result to masks 3 and 5. | Specified how to reduce masks with the same highest set bit. |
| 0329 | A single zero is legal, but 01 cannot represent a two-digit multiple. | Explained that the same unused digits must remain for a remainder comparison. |
| 0330 | Nested pairs can earn 6. Crossing pairs cannot both earn credit. | — |
| 0331 | Only the split after [1, 2] shares more than one value in the first example. | — |
| 0332 | A self-loop at node 3 needs an extra connection to reach it from node 0. | — |
| 0333 | Intervals [1, 3) and [3, 5) do not overlap. | — |
| 0334 | For costs 4 and 3 on a rooted fork, the cheaper cut separates the marked leaves. | The hint counts marks in the parts still connected after earlier cuts. |
| 0335 | With requirements [2, 5, 6], lowering the pair count from three to two raises the best gap from 3 to 5. | — |
| 0336 | For [8, 4, 2, 1], several adjacent pairs give zero. The answer starts at index 0. | — |
| 0337 | Bars 1 through 3 extend the required range by one bar to reach area 15. | — |
| 0338 | Splitting 6 into three 2s and leaving 3 intact gives a sum of squares of 21. | — |
| 0339 | Reversing an edge costs 5 for one root and zero for the other. | The constraints now use the same endpoint names as the question. |
| 0340 | Jumps of exactly two cannot reach index 3. A path with negative total −9 is still valid. | Linked Python None to null. The hint tracks path totals at eligible indices. |
| 0341 | A triangle through the gateway has length 3. A chain has no valid cycle. | — |
| 0342 | Two copies in the first array and two in the last yield four triples at tolerance zero. | — |
| 0343 | Changing the target XOR from 0 to 1 changes the minimum cost from 5 to 3. | — |
| 0344 | Tasks 2, 0, 1 finish at times 1, 3, 7 and cost 21. | The hint compares each task’s duration with the other task’s penalty. |
| 0345 | Offsets 10 and 2 with periods 4 first coincide at time 10, never at 2 or 6. | The hint applies both offsets and the start of the requested interval. |
| 0346 | Links 1 → 3 → 2 → 0 place node 0 after node 2 despite its smaller index. | The hint scans in reverse link order, independent of array order. |
| 0347 | A workload with no CPU or memory cost contributes its value once at zero budgets. | — |
| 0348 | Blocking neighbors 0 and 1 in either order leaves two permutations of 0, 1, 2. | — |
| 0349 | Four zeros form three qualifying subarrays of length at least three. | — |
| 0350 | A parallel edge with weight and credit both 7 connects two vertices for zero cost. | — |
| 0351 | When all two-letter prefixes over a and b occur, aaa is the first missing prefix. | — |
| 0352 | Duplicate prerequisites impose one dependency. A self-dependency prevents a complete schedule. | — |
| 0353 | At distance zero, two copies of 4 form one matching pair. | — |
| 0354 | For [1, 100, 1], raising the overhead from 10 to 100 changes the minimum cost from 30 to 199. | — |
| 0355 | Two parallel edges stay connected after either removal. A self-loop disconnects no pair. | — |
| 0356 | A load equal to capacity is valid. The outer scope in the first example exceeds 10 at index 5. | Distinguished the cumulative load from each scope’s limit. |
| 0357 | Replacing four positions introduces four missing copies of C while leaving one A and one B. | — |
| 0358 | Equal intervals do not contain each other. Both copies can contain a smaller interval. | — |
| 0359 | A three-by-three grid contains six squares, including one tilted square. | Specified which segment to rotate and why each square has two diagonals. |
| 0360 | Each batch of [4, 4] costs 4 because only one maximum is free. | — |
| 0361 | In [0, 2, 9, 0, 2], both end pairs average 1. The earlier pair wins. | — |
| 0362 | Removing both tens leaves sum 3, exactly on both boundaries. | — |
| 0363 | In the balanced seven-node tree, the second child learns in round 2 and finishes in round 4. | — |
| 0364 | A starting balance of 4 covers tasks 2, 0, 1 and leaves 3. | — |
| 0365 | Choosing exactly two one-element blocks from [−5, −2, −3] gives −5. | — |
| 0366 | In [1, 2, 2, 1], the end pairs tie, so the first pair merges. | — |
| 0367 | The prefix a covers alpha and alpine. Requiring a while forbidding ab is impossible. | Each required string must match at least one selected prefix. |
| 0368 | The route LQFRKS needs two turns. A limit of one makes it invalid. | — |
| 0369 | The array [3] costs 0 with one skip, but costs 3 without skips. | — |
| 0370 | A gap of 6 permits two disjoint pairs from [9, 1, 8, 2, 7]. | Specified the two halves and where the middle element goes for odd lengths. |
| 0371 | The chain 2 → 0 → 3 → 1 reverses to 1 → 3 → 0 → 2 with unchanged node IDs. | — |
| 0372 | A blocked destination yields zero. With jumps of up to 100,000 positions and two blocked positions, the count is 75,965,440. | Clarified the single empty path to position zero. |
| 0373 | For [3, 11, 1, 6], the later price 1 cannot precede the sale at 11. | — |
| 0374 | Ten copies of 10 give ten outputs of 1,000,000,000. The full product is 10,000,000,000. | Applied the 32-bit limit to outputs and shorter prefixes and suffixes. Avoided the unused full product. |
| 0375 | One column returns [7, 4, 2]. A center cell appears exactly once. | Turn before the next step goes outside the matrix or repeats a cell. |
| 0376 | In mapapz, apa and pap tie for length. The earlier substring apa wins. | — |
| 0377 | Zero has no set bits. The largest valid input has 31. | — |
| 0378 | Heights [1, 0, 4, 1, 3] trap two pools with total volume 3. | — |
| 0379 | The nonzero sequence 4, −2, 4 retains both copies of 4 and their order. | — |
| 0380 | The second row can start below the end of the first row. The matrix can also contain repeated values. | — |

## System design questions

| ID | What we checked | Change |
| --- | --- | --- |
| design-abuse-report-triage | The number of reports alone cannot identify an urgent case when a group submits false reports. | — |
| design-ad-frequency | After two impressions, two devices compete for one remaining display in the 24-hour window. | — |
| design-airport-gates | A departure board can receive a new gate before an offline crew tablet does. | Assigned the reconciliation decision to the crew. |
| design-analytics-ingest | A delayed phone event can arrive twice inside the seven-day retry window. | Related the capacity hint to one customer's burst. |
| design-annotation-revisions | Identical sentences in two paragraphs can make the correct location ambiguous. The discussion must remain available. | — |
| design-appointments | Finding a room does not guarantee an interpreter for a rescheduled appointment. | Gave the failed reschedule a specific missing resource. |
| design-audit-trail | An administrator may try to remove the evidence of their own change. | Asked how an auditor could still verify it. |
| design-autocomplete | A newly blocked term must disappear within one minute even when the index is older. | — |
| design-backup-restore | A gap in the log prevents some restores even when a preceding snapshot is intact. | — |
| design-baggage-custody | An earlier airport scan can arrive after the recorded arrival. | Clarified which handoff scans support and what one device can prove. |
| design-bike-lane-sensors | A five-minute summary may arrive twice after a restart. | Tied the duplicate check to the counter and time interval. |
| design-bike-rentals | The station can restart after a return and before sending confirmation. | Related local records to the rider’s receipt. |
| design-blob-dedup | Another reference under a legal hold can still require the same bytes. | Connected the deletion hint to other owners. |
| design-build-cache | An upgraded compiler can invalidate an output even when the source files match. | — |
| design-calendar-availability | A free slot is a suggestion until the service confirms the booking across the three calendars. | — |
| design-cdn-purge | A download can finish after the cache receives a removal request. | Described the race without the term “old fill.” |
| design-certificate-issuance | The applicant controls the domain and its own key. The issuer signs the certificate. | Distinguished those roles and clarified recovery after a lost reply. |
| design-change-data-capture | A write during the initial copy must appear exactly where the copy and change log meet. | Connected the snapshot to the log position. |
| design-charger-network | A reboot may reset the meter while the charging session continues. | Identified the cumulative meter reading in the billing question. |
| design-chat | After a lost receipt, the conversation must show only one copy of a message. | — |
| design-classroom-seating | A printed register can show the wrong seat after a late reassignment. | Named the staff who print and check the plan. |
| design-cluster-autoscaling | Spare CPU alone cannot fit a job that needs a GPU in a particular zone. | Replaced “machine shape” with the proposed size and type. |
| design-code-search | A revoked user must lose access to paths and snippets from an older index. | Made the indexed revision and first page of a large result explicit. |
| design-cold-chain | From 09:00 through 09:10 inclusive, 11 readings span ten minutes. | Matched the example to the worked design and distinguished missing evidence. |
| design-cold-start-recommendations | A skipped track and an unseen track give different information about a new listener. | — |
| design-collaborative-text | All replicas must apply the same rule for a deletion and a concurrent insert in the deleted sentence. | — |
| design-community-grants | A proposal can cost more than the remaining share of $50,000. | Asked whether a smaller grant may still qualify. |
| design-container-registry | Both teams reference a base layer, so deleting one image alone cannot release its bytes. | Asked which references cleanup must check. |
| design-coupon-campaign | A price increase after a cart change requires confirmation. Pending discounts also consume the campaign budget. | — |
| design-course-prerequisites | One lecture seat cannot solve the absence of a required lab seat. | Named the requirement covered by an exception. |
| design-data-backfills | Publishing 358 of 365 replacement days could mix definitions. | Asked how to publish results without copying every partition twice. |
| design-data-erasure | An old backup must not restore deleted data into a new account with the same email. | Clarified storage failures, completion evidence and account identity. |
| design-data-lineage | Reusing a table name across runs must not cause an endless trace. | Described the repeated reads and writes. |
| design-database-resharding | The old routing table can send a write to the wrong shard during a two-second cutover. | Removed the conflict between uninterrupted writes and the permitted pause. |
| design-dataset-versions | Removing a shared object can prevent 30 older training runs from reproducing the original input. | Clarified storage across daily revisions. |
| design-device-configuration | A terminal can crash before confirming a new configuration. | Asked what local evidence confirms a successful start. |
| design-device-firmware | An hourly restart can follow a successful installation report. | Named the rollout that operators must stop. |
| design-digital-gifts | A timeout after one month of credit must not add a second month. | Linked the retry to the original subscription credit. |
| design-distributed-cache | At 8,000 requests per second, 640 lookups can arrive during an 80-millisecond fetch. | — |
| design-distributed-cron | A scheduled 01:30 can occur twice when clocks go back. | Used a time in the repeated hour and asked about duplicate dispatch. |
| design-distributed-id | Two tablets restored from the same backup can reuse a counter. | Made the duplicated device state explicit. |
| design-distributed-tracing | A late child error can change which parent spans should be retained. | Clarified the error retention and buffer questions. |
| design-dns-resolver | An expired record and an unavailable server require a limit on reuse. | Clarified the cached response target and source of each lifetime. |
| design-edge-routing | A customer that permits only two regions cannot use a third when both fill. | Restricted the choices to queueing or rejecting the request. |
| design-electric-demand | Accepting a 5 MW request does not prove any reduction in demand. | Distinguished metered use from estimated savings and the reference baseline. |
| design-electric-metering | A delayed Tuesday reading can change Wednesday’s preview. | Asked which records explain the difference between bills. |
| design-elevator-dispatch | A rider already aboard cannot act on a reassignment at the lobby panel. | Asked which waiting passengers can still switch cars. |
| design-erasure-repair | Eight valid fragments allow recovery. An old fragment can reappear after repair. | Clarified the choice between two copies. |
| design-event-admission | A valid screenshot can reach two disconnected scanners. | Asked which scanners may admit a guest offline. |
| design-experiment-allocation | An assigned checkout that never appears on screen does not count as an exposure. | Made the conflict between a visitor assignment and an account assignment explicit. |
| design-fare-capping | With a $6 cap and $5 already paid, a late $3 trip adds $1. If the reader charged $3, refund $2. | — |
| design-feature-flags | The same customer must see the same checkout on another device during the rollout. | — |
| design-federated-ranking | The art, book and talk catalogs have different scores. A late match can affect the second page. | Resolved the conflict between three and six catalogs. Reworded the comparisons. |
| design-fenced-leases | A command from generation 41 can arrive after generation 42 takes control. | Defined generation numbers and explained the disconnected-controller question. |
| design-ferry-standby | Three seats can cover two people but cannot cover four, even when both cars fit individually. | Specified the available deck space to isolate the queue policy. |
| design-field-surveys | A field absent from an older form differs from a question the respondent skipped. | Used a concrete change from one answer to several. |
| design-file-sync | A rename changes a path. Two conflicting edits must remain available after reconnection. | — |
| design-following-feed | Equal timestamps across page boundaries need a stable order. A deletion must apply to cached results. | — |
| design-game-rejoin | After a player switches devices, only the new connection can control the player. | — |
| design-geospatial-alerts | A home and workplace inside one polygon identify one recipient. | Clarified location filtering and old warnings that arrive late. |
| design-grocery-substitutions | A customer can accept the replacement just as the store reports it sold out. | Distinguished the employee from the customer and named the unavailable item. |
| design-group-purchases | One payment can fail after the group reaches exactly 100 boxes. | Asked who covers the shortfall after others pay. |
| design-home-exchanges | All three households must accept the same dates and proposal version. | Illustrated a three-way exchange and asked how either cycle can close. |
| design-incident-paging | Escalation five minutes after 01:58 crosses the 02:00 shift change. | Named the responders and linked two alerts to one outage. |
| design-instrument-time | A standby experiment must fit its setup and run before the next confirmed booking. | Identified whose reservation the standby team must protect. |
| design-inventory-transfer | If eight of ten units arrive, two need investigation. Repeated scans must not increase the count. | — |
| design-ip-address-pools | A total of 256 scattered addresses may lack one aligned block of 256. | Presented the request size range in ascending order. |
| design-irrigation | Two farms can exceed the canal flow limit despite having sufficient daily volume. | Clarified the local deadline and shared canal segments. |
| design-job-queue | The client can cancel a waiting job. A worker with an expired lease cannot complete a newer attempt. | Added cancellation to the list of possible outcomes. |
| design-key-rotation | Emergency revocation covers new connections within 60 seconds. Current sessions require a separate decision. | Removed the contradictory immediate deadline. |
| design-library-loans | A phone can return a book while another device still has a downloaded copy. | Clarified the two devices, waitlist and ten-license limit. |
| design-link-aliases | A disabled /summer link must stop redirecting even from a cache. | Identified the publisher and visitor in the opening, ownership rule and hint. |
| design-live-captions | A late translation can refer to a version of the caption that the speaker has already corrected. | — |
| design-localization-releases | An older client can send a count when a translation expects a date. | Used a quantity of two in the plural fallback example. |
| design-log-search | Yesterday’s log may arrive after the tenant shortens retention. | Clarified the index growth example. |
| design-loyalty-redemption | The purchase uses all 80 points due tonight and 20 of the later 50. | Put the purchase after the starting balance and clarified expiry and refund wording. |
| design-marketplace-disputes | A photo replaced after review must remain identifiable in the decision. | Distinguished a settled dispute from a pending payout. |
| design-matchmaking | A player can accept on one device while leaving the queue on another. | Clarified who takes both actions and when an offer expires. |
| design-media-claims | A third June claim overlaps both countries during June only. | Added specific countries and dates to the example. |
| design-metrics | A unique request ID for each measurement can exhaust the budget for distinct series. | — |
| design-model-promotion | A rollback must restore the earlier feature definitions as well as the model weights. | — |
| design-moderation-appeals | Reversing one removal must account for an independent second removal. | Clarified the appeal limit and recorded post and policy versions. |
| design-multi-tenant-egress | One destination can exhaust gateway ports while bandwidth remains available. | Clarified the impact on other customers and failover without the mapping table. |
| design-multicast-distribution | Sequence 524 after 521 implies two missing updates. Older gaps can exceed ten minutes of replay. | Made the replay cutoff explicit. |
| design-network-bandwidth | Minimum shares total 80 Gbit/s on a 100 Gbit/s gateway. | Clarified which packets the gateway drops at the queue limit. |
| design-network-policy-rollout | A safe final configuration can sever the operator’s route during deployment. | Specified the purpose of the recovery path. |
| design-notification-delivery | A provider can accept an email before the worker records success. Acceptance does not confirm delivery. | — |
| design-object-vault | Two complete parts and a partial third must be distinguishable from a published object. | — |
| design-offline-maps | An interrupted update must leave a complete map within 270 MB. | Asked what a route crossing an older map revision should do. |
| design-online-features | A transaction 20 minutes late must not alter the features available for an earlier score. | Clarified the latency limit, replay and two simultaneous models. |
| design-package-registry | Withdrawing a package can block an installation. A successful download of that version must always return the same bytes. | Limited the guarantee to successful downloads. |
| design-packet-capture | A disconnected host must still stop within five seconds of revocation. | Tied the outage scenario to that deadline. |
| design-podcast-editions | A late update from an older edition can point to a removed passage. | Asked where playback resumes after the late update. |
| design-power-capping | A feed failure can remove one third of capacity before a new limit takes effect. | Named the workloads to reduce and asked about spare capacity. |
| design-price-tracker | The price reaches $80 from above twice. The move from $80 to $75 does not trigger a second alert. | — |
| design-privacy-budgets | Two individually affordable queries can exceed the remaining budget together. | Asked what proof permits a refund after a crash. |
| design-proxy-auctions | For bids of $25, $40 and $40, the first $40 bidder wins at $40. | Added the tie example and clarified the starting price, privacy and price calculation. |
| design-quota-allocation | A 50 MB reservation cannot cover a 60 MB upload. | Clarified the size limit and completion at expiry. |
| design-recall-notices | Two K2 kettles on one receipt can give different results. Under the first warning, return 71234 and keep 85432. | — |
| design-regional-failover | A missing order and an existing payment can coexist after regional failover. | Asked where else to verify the charge. |
| design-release-signing | Two approvals for an earlier installer cannot authorize new bytes under its filename. | Asked about replacement under the same name. |
| design-request-admission | Two servers compete for one remaining request across a 100-server quota. | Changed the repeated example into a concurrency requirement. The 10 ms limit still applies to at least 95% of checks. |
| design-research-notebooks | A later run needs the original inputs and execution order, including cells that ran out of order. | — |
| design-restaurant-waitlist | A single table cannot have two active three-minute offers. | Asked what each host sees after simultaneous offers. |
| design-resumable-ingest | Reusing a segment number with different bytes must not silently corrupt the recording. | Named the uploader and the server in the retry question. |
| design-retail-returns | Two channels can try to reserve the last eligible shirt. | Distinguished package arrival from inspection and tied refund retries to an approval. |
| design-ride-dispatch | Two riders may share the nearest driver. At most one can receive a confirmed trip with that driver. | — |
| design-rolling-node-upgrades | One missing replica leaves exactly the two replicas required for quorum. | Asked how simultaneous reboots affect available replicas. |
| design-schema-registry | Two submissions can both target version 7 even after one changes the compatibility check. | Made the acceptance order explicit. |
| design-search-index | A search must check access before it reveals a matching title or preview. | — |
| design-season-leaderboard | A corrected race time can change rank without changing the total points. | Specified up to five neighbors on either side, including at the ends of the list. |
| design-sensor-calibration | A correction applies to the measurement interval. Earlier reports must still show the original sample values and calibration. | Explained how a rule for one sensor could conflict with a rule for the entire model. |
| design-service-discovery | A client reconnecting after old events expire must find the current instances. | Clarified the missing update history and the resume hint. |
| design-shuffle-service | 20,000 map tasks and 2,000 reducers can produce 40 million partitions. | Used the job dimensions in the sizing hint. |
| design-split-payments | The seller amounts and fee must sum to the original amount, including any rounding remainder. | — |
| design-sports-stat-corrections | Moving a goal from player 12 to player 9 leaves the team score unchanged. | Asked how the latest correction reaches season totals. |
| design-spot-checkpoints | A new worker may start from checkpoint 18 before the previous attempt publishes 19. | Asked how saving time compares with repeated work. |
| design-sql-proxy | A temporary table may outlive a transaction and restrict connection reuse. | Introduced the proxy and clarified the open-transaction follow-up. |
| design-storage-tiering | A four-hour retrieval precedes the 48-hour availability window. | Identified when the window begins and asked when removal is safe. |
| design-stream-joins | The qualifying shipment happened within one hour. The message about it arrived the next day. | Distinguished the time of shipment from the time the system receives the record. |
| design-tcp-load-balancer | A connection that lasts hours can survive the full 15-minute drain window. | Named the existing backend and the deadline. |
| design-telescope-time | Cloud cover changes which observations can finish within the remaining visibility windows. | — |
| design-test-scheduling | A returning worker can supply a result after another worker reruns the test. | Clarified the competing results and normal arrival rate. |
| design-ticket-reservations | A payment can complete after the five-minute hold expires and a second buyer takes the seat. | — |
| design-time-sync | A reboot separates two readings of a monotonic clock. | Asked how to identify readings from the same boot. |
| design-time-travel-ledger | Monday’s correction changes the effective Friday balance without changing the original Friday report. | Distinguished the two query dates. |
| design-tournament-brackets | An overturned semifinal affects a final already in progress. | Distinguished a score report from confirmation. |
| design-traffic-replay | A new staging order ID must reach a later request that depends on it. | Distinguished scheduled arrivals from requests that require an earlier reply. |
| design-transit-arrivals | A delayed position update must not send a bus back to a stop that it already passed. | — |
| design-transit-peering | A new network with a reused name must have the correct owner approvals. | Clarified deletion and recreation. |
| design-trending-videos | A video with 90 views in each of two regions beats a regional leader with 100 views overall. | — |
| design-two-sided-discovery | An acknowledged pause stops delivery of new invitations even when a search result still shows the seller. | — |
| design-vehicle-map-matching | Two parallel roads can fit one reading. Later readings can change the final route. | — |
| design-video-transcoding | A complete low-resolution video can be available while a higher resolution needs another attempt. | — |
| design-volume-attach | Storage can reject the old host before the controller records the change. | Explained what the caller retries and when writes remain buffered. |
| design-volume-snapshots | A confirmed snapshot must survive power loss before cleanup. | Clarified the order of confirmation and restart. |
| design-watch-parties | A guest who buffers for four seconds exceeds the settled 500 ms target. | Clarified when playback positions should agree. |
| design-webhook-delivery | A lost response can cause redelivery even when the shop recorded the shipment. | Clarified that shops receive shipment notifications. |
| design-word-games | An offline score may be practice only when completion time cannot be verified. | Asked whether the score qualifies before assigning it a leaderboard. |
