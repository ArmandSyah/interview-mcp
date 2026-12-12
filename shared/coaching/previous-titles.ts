// Preserve searches for titles that appeared in earlier versions. Drafts use the stable IDs.
export const previousTitles = new Map<string, string>([
  ["0003-budget-pair-order", "First Pair of Prices That Meets the Budget"],
  ["0004-maintenance-overlap", "Do Two Maintenance Windows Overlap?"],
  ["0005-outage-clusters", "Merge Nearby Outage Intervals"],
  ["0007-release-prerequisites", "Can All Release Jobs Finish?"],
  ["0008-alert-leaderboard", "Top Alerts by Score"],
  ["0010-consultant-schedule", "Maximum Fee From Nonconsecutive Projects"],
  ["0014-inspection-grant-plan", "Maximum Inspection Grants With Cooldowns"],
  ["0018-replay-batch-capacity", "Minimum Capacity for Replay Batches"],
  ["0019-audit-matrix-square", "Largest Square of Open Cells"],
  ["0020-unpaired-device-codes", "Unpaired Device Codes"],
  ["0021-policy-bundle-count", "Count Valid Policy Combinations"],
  ["0023-quota-credit-matching", "Match Credits to the Most Quotas"],
  ["0025-median-hub-distance", "Minimum Total Distance to a Hub"],
  [
    "0026-ledger-balance-windows",
    "Count Consecutive Changes With a Target Sum",
  ],
  ["0030-nearest-mirror-latency", "Shortest Travel Time to Any Mirror"],
  ["0031-retry-budget-window", "Longest Affordable Run With One Free Retry"],
  ["0032-incident-cooldown-waits", "Minutes Until a Lower Severity"],
  ["0033-patch-coverage-radius", "Minimum Hub Radius to Cover All Services"],
  ["0035-gateway-visibility-count", "Count Gateways With No Higher Ancestor"],
  ["0036-release-dependency-waves", "Fewest Parallel Release Rounds"],
  [
    "0039-milestone-deadline-selector",
    "Most Milestones Before Their Deadlines",
  ],
  ["0040-first-unique-scan", "First Unique Badge Code After Each Scan"],
  ["0041-deployment-lane-count", "Minimum Lanes for Deployment Windows"],
  ["0044-shared-permission-mask", "Bits Shared by Every Number in a Range"],
  [
    "0045-escalation-drill-orders",
    "Count Drill Orders Without Forbidden Neighbors",
  ],
  [
    "0046-link-threshold-reachability",
    "Can a Path Meet the Reliability Threshold?",
  ],
  ["0047-upload-pair-batches", "Most File Pairs Within a Size Limit"],
  ["0048-rolling-latency-median", "Lower Median After Each Request"],
  ["0049-alert-threshold-window", "Shortest Run With Enough Total Impact"],
  ["0050-escalation-distance-queries", "Distance Between Teams in a Tree"],
  ["0051-service-split-check", "Can Services Use Two Test Pools?"],
  ["0052-incident-run-catalog", "Longest Run of Consecutive Ticket IDs"],
  ["0053-maintenance-window-pruning", "Fewest Maintenance Windows to Remove"],
  [
    "0054-adjacent-backup-rewards",
    "Maximum Reward From Nonconsecutive Backup Slots",
  ],
  ["0055-signal-cancellation-stack", "Cancel Adjacent Opposite Signals"],
  [
    "0060-review-lane-switching-cost",
    "Minimum Cost With Different Lanes at Consecutive Stages",
  ],
  ["0061-trace-repeat-gaps", "Sum the Distances Between Equal IDs"],
  ["0062-window-floor-sum", "Sum of Minimum Values in All Consecutive Windows"],
  ["0063-refresh-queue-order", "Order of the First K Shard Refreshes"],
  ["0064-handoff-hop-counts", "Fewest Handoffs to Each Queue"],
  [
    "0065-adjacent-batch-review-cost",
    "Minimum Cost to Review Tasks Alone or in Pairs",
  ],
  ["0067-parity-drift-spans", "Count Spans With at Most One Odd Frequency"],
  ["0068-drill-subset-budget", "Count Exercise Sets Within a Time Range"],
  [
    "0069-mirror-link-reversals",
    "Fewest Link Reversals From a Starting Service",
  ],
  [
    "0072-canary-slot-spacing",
    "Maximize the Minimum Gap Between Selected Slots",
  ],
  ["0074-tight-sample-band", "Smallest Range Covering Every Region"],
  [
    "0075-alternating-ownership-chain",
    "Longest Tree Path With Different Adjacent Owners",
  ],
  [
    "0076-owner-loop-audit",
    "Longest Service Loop With Different Adjacent Owners",
  ],
  [
    "0077-masked-command-catalog",
    "Count Command Names That Match Each Pattern",
  ],
  ["0078-feedback-credit-line", "Fewest Credits for Reviewers in a Line"],
  ["0080-review-pass-cost", "Minimum Pass Cost to Cover Every Review Day"],
  [
    "0081-clean-replay-segment",
    "Longest Segment That Can Have All Distinct IDs",
  ],
  ["0086-first-missing-release-slot", "First Missing Release Slot"],
  ["0089-rollback-window-stitch", "Insert and Merge a Rollback Window"],
  ["0090-support-queue-spans", "Consecutive Days With No Higher Ticket Count"],
  ["0091-rotated-build-lookup", "Find a Build ID in a Rotated Sorted List"],
  ["0092-escalation-hop-budget", "Cheapest Route With a Limit on Transfers"],
  ["0093-risk-signal-product", "Maximum Product of Consecutive Multipliers"],
  ["0094-alert-label-variants", "Uppercase and Lowercase Label Variants"],
  [
    "0095-audit-token-trim",
    "Can a String Form a Palindrome With at Most One Deletion?",
  ],
  [
    "0096-audit-balance-span",
    "Longest Run With Equal Counts of Zeros and Ones",
  ],
  ["0097-suffix-rule-firewall", "Apply the Longest Matching Hostname Suffix"],
  ["0098-redundant-cable-alert", "Find the First Redundant Cable"],
  ["0099-review-jump-plan", "Fewest Jumps to the Last Stage"],
  ["0100-review-route-counts", "Count Paths Through an Obstacle Grid"],
  ["0101-stable-alert-window", "Longest Alert Window Within a Score Range"],
  ["0102-merge-replay-bundles", "Minimum Cost to Merge All Bundles"],
  ["0103-kth-latency-gap", "Kth Smallest Difference Between Latency Samples"],
  [
    "0104-smoothed-impact-segment",
    "Maximum Segment Sum After at Most One Deletion",
  ],
  [
    "0105-singleton-checksum-code",
    "Find the Only Checksum Code That Occurs Once",
  ],
  ["0106-same-ray-sensor-pairs", "Same-Ray Sensor Pairs"],
  ["0107-review-score-pair-band", "Count Score Pairs With Sums in a Range"],
  ["0108-relay-upgrade-route", "Cheapest Route With One Free Link"],
  [
    "0110-response-code-arrangements",
    "Count Codes With Different Adjacent Digits",
  ],
  [
    "0111-label-crosswalk-check",
    "Do the Label Lists Form a One-to-One Mapping?",
  ],
  ["0112-audit-level-width", "Maximum Width of a Binary Tree Level"],
  ["0115-review-row-momentum", "Maximum Row Score After Column Movement Costs"],
  [
    "0116-range-grant-threshold",
    "Shortest Grant Prefix That Meets Every Requirement",
  ],
  [
    "0117-alert-run-compactor",
    "Remove Consecutive Alerts at Their Count Limit",
  ],
  [
    "0118-terminal-safe-services",
    "Which Services Always Reach a Terminal Node?",
  ],
  ["0119-review-bundle-ceiling", "Minimum Sum of Batch Maximums"],
  [
    "0122-quota-coverage-window",
    "Shortest Event Window That Meets Every Quota",
  ],
  ["0124-audit-cross-score", "Largest Cross of Open Cells"],
  ["0126-prefix-traffic-counts", "Count Command Names With Each Prefix"],
  ["0128-review-stream-union", "Smallest Distinct IDs From Sorted Lists"],
  ["0129-active-component-loads", "Total Load of Each Connected Service Group"],
  [
    "0130-consecutive-review-cap",
    "Maximum Score With a Limit on Consecutive Days",
  ],
  [
    "0136-collision-audit-span",
    "Shortest Span That Preserves the Highest Frequency",
  ],
  ["0137-incident-load-cap", "Smallest Load Cap Within a Deferral Budget"],
  ["0138-latency-sightline-counts", "Count Visible Readings to the Right"],
  ["0139-critical-alert-bridges", "Find Critical Links in a Network"],
  ["0140-handoff-window-successors", "Find the Next Window for Each End Time"],
  [
    "0141-mask-removal-influence",
    "Count Removals That Reveal a New Shared Permission",
  ],
  [
    "0142-near-command-lookup",
    "Find the First Command Exactly One Letter Away",
  ],
  [
    "0143-exact-review-budget-plans",
    "Count Subsets With an Exact Total Duration",
  ],
  ["0144-backlog-halving-passes", "Minimum Backlog After Repeated Halving"],
  [
    "0146-even-flag-route",
    "Cheapest Route With an Even Number of Flagged Crossings",
  ],
  ["0148-refresh-batch-groups", "Fewest Certificate Refresh Batches"],
  ["0149-schema-edit-cost", "Minimum Cost to Edit an Ordered Field List"],
  [
    "0150-cycle-balanced-spans",
    "Count Consecutive Runs With Sums Divisible by a Period",
  ],
  [
    "0154-mutual-escalation-groups",
    "Count Groups of Queues With Two-Way Reachability",
  ],
  ["0156-session-echo-pairs", "Count Nearby Event Pairs With a Target Sum"],
  [
    "0157-retention-chain-peaks",
    "Find Scores That Match or Beat the Next Scores",
  ],
  ["0158-odd-snapshot-codes", "Find the Codes That Occur Once and Three Times"],
  [
    "0160-common-blast-radius",
    "Count Services Reachable From Every Starting Service",
  ],
  ["0161-kth-review-score", "Find the Kth Smallest Score Across Sorted Rows"],
  [
    "0162-stable-histogram-panel",
    "Largest Product of Run Length and Minimum Capacity",
  ],
  [
    "0164-progressive-command-chain",
    "Longest Command With Every Prefix in the Catalog",
  ],
  [
    "0166-balanced-rollout-span",
    "Longest Run With Equal Counts of Three Stages",
  ],
  [
    "0169-feature-quorum-segment",
    "Shortest Run That Contains Every Required Feature",
  ],
  [
    "0172-odd-even-checkpoint-chain",
    "List Chain Values From Odd Positions First",
  ],
  ["0173-minimum-repair-network", "Minimum Cost to Connect All Services"],
  [
    "0175-first-command-completion",
    "First Alphabetical Command for Each Prefix",
  ],
  ["0177-shard-split-limit", "Minimize the Largest Chunk After Splits"],
  ["0179-dual-review-sweep", "Maximum Grid Score for Two Reviewers"],
  ["0180-normalization-credit-window", "Make as Many Scores Equal as Possible"],
  [
    "0182-feature-gate-flip-count",
    "Fewest Bit Changes to Match Target OR Values",
  ],
  ["0183-audit-anchor-points", "Fewest Times That Cover All Intervals"],
  [
    "0184-release-quality-chain",
    "Longest Increasing Sequence of Release Scores",
  ],
  ["0186-channel-gap-audit", "Count Codes That Never Repeat Too Soon"],
  [
    "0187-credit-coverage-patches",
    "Fewest Extra Credits to Cover Every Amount",
  ],
  [
    "0188-weighted-release-windows",
    "Choose Release Windows with Maximum Total Value",
  ],
  [
    "0189-checksum-route-remainders",
    "Count Grid Paths with a Given Sum Remainder",
  ],
  ["0190-checkpoint-chain-rotation", "Rotate the Values of a Linked List"],
  [
    "0191-label-frequency-cleanup",
    "Fewest Deletions for Distinct Label Counts",
  ],
  [
    "0192-token-restore-count",
    "Count Ways to Split Digits into Numbers from 1 to 26",
  ],
  ["0193-backlog-pair-frontier", "First K Pairs by Increasing Sum"],
  [
    "0194-search-ordered-subtree-size",
    "Size of the Largest Binary Search Subtree",
  ],
  ["0195-peak-badge-xor", "Largest XOR of Two Badge Codes"],
  [
    "0196-shift-signature-pairs",
    "Count Label Pairs That Match After a Letter Shift",
  ],
  ["0197-budgeted-noise-stretch", "Longest Event Run Within Both Limits"],
  [
    "0200-compact-review-subsequence",
    "Smallest Subsequence of K Review Scores",
  ],
  ["0201-audit-drift-window", "Shortest Section to Sort"],
  ["0202-relay-bottleneck-route", "Route with the Lowest Maximum Link Risk"],
  ["0203-checklist-turn-path", "Find a Word with a Limited Number of Turns"],
  ["0204-tile-boundary-length", "Tile Boundary Length"],
  ["0205-version-band-counts", "Count Version Numbers in Each Range"],
  ["0206-namespace-prefix-conflicts", "Find the First Conflicting Namespace"],
  ["0207-coverage-root-count", "Count Subtrees with All Required Permissions"],
  ["0208-sprint-capacity-plans", "Count Ways to Split Tasks into Sprints"],
  [
    "0209-outline-effort-totals",
    "Total Effort from Each Outline Item to Its Root",
  ],
  ["0210-clearance-gated-services", "Count Services You Can Unlock and Audit"],
  ["0211-alert-quorum-codes", "Codes in More Than a Quarter of Alerts"],
  [
    "0212-replica-threshold-day",
    "First Day Enough Replicas Reach the Target Capacity",
  ],
  [
    "0213-rightward-spill-balancer",
    "Fewest Rightward Moves to Fit All Buckets",
  ],
  [
    "0216-offset-pair-audit",
    "Count Pairs with Equal Reading and Index Differences",
  ],
  [
    "0219-two-shift-component-plan",
    "Maximize the Number of Services on the Primary Shift",
  ],
  ["0220-checkpoint-jump-cost", "Minimum Cost to Jump Between Checkpoints"],
  ["0221-warm-cache-misses", "Fewest Misses in an Initially Empty Cache"],
  ["0222-missing-badge-rank", "Kth Missing Positive Badge ID"],
  [
    "0223-checkpoint-zip-values",
    "Read Linked List Values from Alternating Ends",
  ],
  ["0224-equal-load-buckets", "Split Workloads into K Equal Loads"],
  ["0225-closest-active-mask", "Closest Mask with a Given Number of Set Bits"],
  [
    "0226-shared-replay-multiplicity",
    "Find Codes That Repeat Enough in Both Lists",
  ],
  [
    "0227-shadowed-maintenance-windows",
    "Count Windows That No Other Window Fully Covers",
  ],
  [
    "0228-shared-prefix-pressure",
    "Sum of Shared Prefix Lengths Across All Pairs",
  ],
  [
    "0229-exception-budget-route",
    "Lowest-Risk Grid Path with Limited Exceptions",
  ],
  [
    "0230-incident-variety-windows",
    "Count Windows with Exactly K Distinct Codes",
  ],
  [
    "0231-release-cut-boundaries",
    "Count Splits Where Left Scores Never Exceed Right Scores",
  ],
  [
    "0232-artifact-stack-trace",
    "Check Whether a Stack Can Produce a Pop Order",
  ],
  ["0234-checkpoint-route-counts", "Count Directed Paths Between Checkpoints"],
  [
    "0235-credit-backed-audits",
    "Minimum Audit Cost When Payments Earn Credits",
  ],
  [
    "0236-alert-stream-threshold",
    "First Time Alert Pressure Reaches the Target",
  ],
  ["0237-digest-page-width", "Smallest Page Width That Fits the Page Limit"],
  ["0238-clean-trace-overlap", "Longest Shared Block Without a Reset Code"],
  ["0239-review-order-count", "Count Valid Orders for Review Steps"],
  ["0240-shared-permission-floor", "Largest Bitwise AND of K Permission Masks"],
  [
    "0241-burst-collision-budget",
    "Longest Window with a Limit on Pairs of Matching IDs",
  ],
  [
    "0242-window-coverage-queries",
    "Check Whether Each Time Range Is Fully Covered",
  ],
  ["0243-snapshot-block-packs", "Fewest Packs for an Exact Block Count"],
  ["0245-rollout-segment-cover", "Fewest Intervals to Cover the Timeline"],
  ["0246-replay-double-pairs", "Can Every Value Pair with Its Double?"],
  ["0247-shortest-review-bridge", "Fewest Cells to Connect Two Regions"],
  ["0248-deepest-active-level", "Sum of Values on the Deepest Tree Level"],
  [
    "0251-remainder-batch-leftovers",
    "Fewest Unpaired Records After Pairing Divisible Sums",
  ],
  ["0252-slot-budget-preorder", "Validate a Binary Tree in Preorder"],
  ["0253-universal-destination", "Do All Routes End at the Destination?"],
  [
    "0254-incident-merge-threshold",
    "Merge the Two Smallest Scores Until All Meet the Threshold",
  ],
  [
    "0256-smallest-dispatch-trail",
    "Smallest Hub Sequence That Uses Every Trip",
  ],
  ["0258-monotone-batch-splits", "Fewest Splits to Put Batch Sizes in Order"],
  ["0259-earliest-blocked-phrase", "Find the Blocked Phrase That Ends First"],
  [
    "0260-shortest-milestone-trace",
    "Shortest Window Containing the Milestones in Order",
  ],
  [
    "0261-rollout-readiness-floor",
    "Raise the Lowest Score with Fixed-Width Upgrades",
  ],
  ["0262-typed-review-plans", "Count Valid Sequences of Three Bracket Types"],
  [
    "0263-cancelled-window-coverage",
    "Keep the Most Coverage After Canceling One Window",
  ],
  [
    "0264-reviewer-streak-cost",
    "Cheapest Reviewer Schedule with a Streak Limit",
  ],
  [
    "0265-cooldown-clean-window",
    "Longest Window That Respects Every Label Cooldown",
  ],
  [
    "0266-balanced-replay-cuts",
    "Find Cuts That Nearly Balance Every Code Count",
  ],
  [
    "0267-stream-merge-transition-cost",
    "Merge Two Lists with Minimum Total Score Change",
  ],
  [
    "0268-waived-tree-path-score",
    "Maximum Tree Path Sum When You May Ignore One Node’s Score",
  ],
  [
    "0269-escalation-leader-updates",
    "Highest-Priority Escalation After Each Update",
  ],
  [
    "0270-permission-mask-span-catalog",
    "Longest Span for Each Bitwise AND Result",
  ],
  [
    "0271-bounded-volatility-total",
    "Sum of Score Ranges in Length-Limited Windows",
  ],
  [
    "0272-minimum-relay-starts",
    "Fewest Extra Starting Nodes to Reach Every Relay",
  ],
  ["0274-bounded-score-triples", "Count Score Triples Within a Given Spread"],
  ["0275-chain-cycle-profiles", "Find the Tail and Cycle Length for Each Head"],
  [
    "0276-observation-match-tolerance",
    "Smallest Tolerance That Matches All Required Timestamps",
  ],
  ["0277-critical-replica-links", "Find Links Whose Removal Disconnects Nodes"],
  [
    "0278-blocked-seat-assignments",
    "Count Cell Selections with Distinct Rows and Columns",
  ],
  [
    "0279-one-drop-quality-run",
    "Longest Increasing Run After at Most One Deletion",
  ],
  ["0280-equal-load-block-pairs", "Count Pairs of Blocks with Equal Sums"],
  [
    "0281-cycle-phase-window",
    "Longest Segment That Matches a Repeating Pattern",
  ],
  [
    "0283-adjacent-load-transfers",
    "Fewest Transfers Between Neighbors to Match Target Loads",
  ],
  ["0284-midpoint-parallelograms", "Count Parallelograms from a Set of Points"],
  [
    "0285-toggle-distance-segments",
    "Count Segments That Change Exactly K Bits",
  ],
  [
    "0286-balanced-experiment-windows",
    "Count Balanced Windows with a Divisible Cost",
  ],
  [
    "0287-service-separation-anchors",
    "Find Nodes Whose Removal Leaves Only Small Components",
  ],
  ["0288-mandatory-shortest-handoffs", "Nodes on Every Shortest Route"],
  [
    "0289-calibration-cohort-tolerance",
    "Form Groups with the Smallest Maximum Spread",
  ],
  [
    "0290-checkpoint-spacing-cost",
    "Cheapest Checkpoints with a Limit on Unselected Stages",
  ],
  [
    "0291-readiness-gap-pairing",
    "Maximum Number of Pairs with a Minimum Score Gap",
  ],
  [
    "0293-prefix-budget-coverage",
    "Choose Command Prefixes with Maximum Total Weight",
  ],
  [
    "0294-discounted-circular-merges",
    "Cheapest Circular Merge with One Discount",
  ],
  ["0297-hub-coverage-time", "First Time Every Site Has a Path to a Hub"],
  ["0298-required-checkpoint-cover", "Fewest Windows to Cover All Checkpoints"],
  [
    "0299-duplicate-label-budget",
    "Longest Segment with at Most K Repeated Labels",
  ],
  [
    "0300-best-reflection-support",
    "Most Points with Reflections Across One Vertical Line",
  ],
  [
    "0301-largest-stable-migration-block",
    "Longest Shared Block in Forward or Reverse Order",
  ],
  [
    "0305-disjoint-permission-pairs",
    "Count Pairs with No Shared Permission Bits",
  ],
  ["0306-bounded-disorder-window", "Longest Window with a Limit on Inversions"],
  [
    "0307-budgeted-percentile-lift",
    "Maximize the Value at a Given Sorted Rank",
  ],
  ["0308-blocked-tree-watch-posts", "Fewest Watch Posts to Cover Every Room"],
  ["0315-rolling-top-score-sums", "Sum of the Largest K Scores in Each Window"],
  [
    "0316-opposite-charge-compaction",
    "Combine Adjacent Charges with Opposite Signs",
  ],
  [
    "0317-concurrent-load-histogram",
    "Total Length at Each Interval Overlap Count",
  ],
  [
    "0318-one-move-balance-cuts",
    "Find Cuts That Balance After at Most One Move",
  ],
  [
    "0320-integer-checkpoint-gap-fill",
    "Add Checkpoints to Minimize the Largest Gap",
  ],
  [
    "0321-provider-cooldown-hop-counts",
    "Fewest Hops Without Reusing Either Recent Provider",
  ],
  [
    "0322-subtree-depth-query-counts",
    "Count Nodes a Given Distance Below Each Node",
  ],
  [
    "0324-minimum-audit-batches",
    "Fewest Audit Batches Within Size and Label Limits",
  ],
  [
    "0325-bounded-spread-window-starts",
    "Find Fixed-Width Windows Within a Spread Limit",
  ],
  [
    "0327-catalog-lexicographic-ranks",
    "Find Each Catalog Word’s Alphabetical Rank",
  ],
  [
    "0329-checksum-token-orders",
    "Count Digit Orders Divisible by a Given Number",
  ],
  [
    "0331-low-conflict-split-counts",
    "Count Cuts with at Most a Given Number of Shared Labels",
  ],
  ["0332-unreachable-source-groups", "Fewest New Links to Reach Every Service"],
  [
    "0335-guaranteed-upgrade-gap",
    "Maximize the Smallest Gap Between Paired Levels",
  ],
  [
    "0336-common-mask-collapse",
    "Shortest Segment with Bitwise AND Equal to Zero",
  ],
  [
    "0337-required-span-histogram",
    "Largest Histogram Rectangle That Covers the Required Bars",
  ],
  [
    "0338-balanced-packet-split-cost",
    "Split Packets to Minimize the Sum of Squares",
  ],
  [
    "0340-bounded-hop-score-route",
    "Highest Checkpoint Score with Limited Jump Lengths",
  ],
  ["0341-required-gateway-cycle", "Shortest Cycle Through the Gateway"],
  [
    "0342-cross-region-sample-triples",
    "Count Triples Within a Given Range Across Three Regions",
  ],
  [
    "0343-weighted-window-xor-repair",
    "Minimum Flip Cost to Reach the Target XOR in Every Window",
  ],
  [
    "0345-dual-schedule-alignments",
    "Count Times When Two Repeating Schedules Coincide",
  ],
  [
    "0346-dominated-chain-pruning",
    "Remove Chain Nodes When a Later Score Is High Enough",
  ],
  [
    "0348-quota-constrained-review-rotations",
    "Count Review Sequences That Meet Type Quotas",
  ],
  [
    "0349-balanced-endpoint-segments",
    "Count Segments Whose Endpoints Sum to the Interior Total",
  ],
  [
    "0350-edge-credit-network-tree",
    "Minimum Cost to Connect All Vertices with One Edge Discount",
  ],
  ["0351-shortest-missing-command-prefix", "Shortest Missing Command Prefix"],
  [
    "0353-exact-mask-distance-pairs",
    "Count Pairs That Differ in Exactly the Requested Number of Bits",
  ],
  [
    "0354-review-batch-variation-cost",
    "Minimum Cost to Divide Review Scores into Batches",
  ],
  [
    "0357-minimum-label-repair",
    "Shortest Segment to Relabel to Meet the Target Counts",
  ],
  [
    "0358-strict-interval-containers",
    "Count the Intervals That Strictly Contain Each Interval",
  ],
  [
    "0360-waived-peak-batch-capacity",
    "Minimum Batch Capacity After Dropping Each Batch’s Largest Load",
  ],
  [
    "0361-longest-target-average-span",
    "Longest Run of Readings with the Target Average",
  ],
  [
    "0365-exact-block-portfolio",
    "Maximum Sum of Nonoverlapping Fixed-Length Blocks",
  ],
  [
    "0367-safe-prefix-cover",
    "Fewest Prefixes That Cover Only the Required Names",
  ],
  [
    "0368-turn-limited-grid-trace",
    "Spell a Word on a Grid Within a Turn Limit",
  ],
  [
    "0369-minimum-audit-checkpoints",
    "Minimum Audit Cost with a Limit on Skipped Checkpoints",
  ],
  ["0370-review-mentor-pairs", "Maximum Number of Mentor–Trainee Pairs"],
]);
