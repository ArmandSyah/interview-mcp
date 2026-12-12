// Each pair was checked against the prompts and worked cases. Keep original IDs for saved work.
type Variant = { primary: string; difference: string };
export const variants = new Map<string, Variant>([
  [
    "0012-training-mix-segment",
    {
      primary: "0001-category-burst-window",
      difference:
        "The input lists lesson categories. The counting rule is the same.",
    },
  ],
  [
    "0005-outage-clusters",
    {
      primary: "0015-delivery-hold-clusters",
      difference:
        "Use the gap between incidents in place of the grace period between delivery holds.",
    },
  ],
  [
    "0054-adjacent-backup-rewards",
    {
      primary: "0010-consultant-schedule",
      difference: "The array can contain twice as many values, up to 200,000.",
    },
  ],
  [
    "0097-suffix-rule-firewall",
    {
      primary: "0057-prefix-rule-router",
      difference: "Match the end of each string and return a number for each decision.",
    },
  ],
  [
    "0149-schema-edit-cost",
    {
      primary: "0070-milestone-sync-deletions",
      difference: "Change one list into the other. A replacement costs as much as a deletion and an insertion.",
    },
  ],
  [
    "0278-blocked-seat-assignments",
    {
      primary: "0134-review-marker-placements",
      difference:
        "A 1 marks an available cell. The grid can have ten rows and ten columns.",
    },
  ],
  [
    "0368-turn-limited-grid-trace",
    {
      primary: "0203-checklist-turn-path",
      difference:
        "Trace a nonempty word on a nonempty grid of uppercase letters.",
    },
  ],
  [
    "0332-unreachable-source-groups",
    {
      primary: "0272-minimum-relay-starts",
      difference:
        "The starting vertex is fixed. Count the edges you must add from it.",
    },
  ],
  [
    "0333-overlap-cap-removals",
    {
      primary: "0282-overlap-cap-suppressions",
      difference: "The list is nonempty and the overlap limit is positive.",
    },
  ],
  [
    "0369-minimum-audit-checkpoints",
    {
      primary: "0290-checkpoint-spacing-cost",
      difference: "The cost array must contain at least one value.",
    },
  ],
  [
    "0370-review-mentor-pairs",
    {
      primary: "0291-readiness-gap-pairing",
      difference: "The array must contain at least one score.",
    },
  ],
  [
    "0303-adjacent-load-merge-trace",
    {
      primary: "0366-adjacent-merge-ledger",
      difference:
        "The merge rule is the same. The first example combines the three middle values.",
    },
  ],
]);

type Question = { id: string; pattern?: string; pattern_tags?: string[] };
const aliases = new Map([
  ["fixed-window", "sliding-window"],
  ["variable-window", "sliding-window"],
  ["positive-sum-window", "sliding-window"],
  ["bit-count-window", "sliding-window"],
  ["binary-search-on-answer", "binary-search"],
  ["1d-dynamic-programming", "1d-dp"],
  ["2d-dynamic-programming", "2d-dp"],
  ["prefix-dp", "1d-dp"],
  ["heap-priority-queue", "priority-queue"],
  ["min-heap", "priority-queue"],
]);

export function patternOf(problem: Question) {
  const pattern = problem.pattern ?? problem.pattern_tags?.[0] ?? problem.id;
  return aliases.get(pattern) ?? pattern;
}

export function taskId(id: string) {
  return variants.get(id)?.primary ?? id;
}

export function hasVariants(questions: Question[]) {
  const ids = new Set(questions.map((question) => question.id));
  for (const [id, { primary }] of variants)
    if (ids.has(id) && ids.has(primary)) return true;
  return false;
}

// The primary can be absent from a filtered catalog or a list of due reviews.
function distinct<T>(items: T[], question: (item: T) => Question) {
  const ids = new Set(items.map((item) => question(item).id));
  const seen = new Set<string>();
  return items.filter((item) => {
    const { id } = question(item);
    const task = taskId(id);
    if (seen.has(task) || (task !== id && ids.has(task))) return false;
    seen.add(task);
    return true;
  });
}

// Preserve order where possible. Start with the majority pattern when every other
// question is needed to separate its remaining entries.
export function mixedPractice<T>(
  items: T[],
  question: (item: T) => Question,
  includeVariants = false,
): T[] {
  const entries = includeVariants ? items : distinct(items, question);
  const counts = new Map<string, number>();
  const pending = entries.map((item) => {
    const pattern = patternOf(question(item));
    counts.set(pattern, (counts.get(pattern) ?? 0) + 1);
    return { item, pattern };
  });
  const ordered = [];
  let previous = "";
  while (pending.length) {
    const mustStart = pending.findIndex(
      ({ pattern }) =>
        pattern !== previous && counts.get(pattern)! * 2 > pending.length,
    );
    const index =
      mustStart >= 0
        ? mustStart
        : pending.findIndex((row) => row.pattern !== previous);
    const [{ item, pattern }] = pending.splice(Math.max(index, 0), 1);
    ordered.push(item);
    counts.set(pattern, counts.get(pattern)! - 1);
    previous = pattern;
  }
  return ordered;
}

// The bank uses both "Arrays" and "array", as well as spaces and hyphens.
function normalizedTag(tag: string) {
  return tag
    .toLowerCase()
    .trim()
    .replace(/[-_\s]+/g, " ")
    .replace(/^arrays$/, "array");
}

// Require a shared topic. Rank by change of pattern, unattempted task, then shared tags.
export function relatedQuestion<T extends Question>(
  problem: T,
  catalog: T[],
  tags: (p: T) => string[],
  attemptedIds: string[] = [],
): T | undefined {
  const attempted = new Set(attemptedIds.map(taskId));
  const originalTags = new Set(tags(problem).map(normalizedTag));
  const source = catalog.find((p) => p.id === problem.id) ?? problem;
  let best: T | undefined;
  let bestCount = 0;
  for (const candidate of distinct(catalog, (p) => p)) {
    if (taskId(candidate.id) === taskId(problem.id)) continue;
    const commonTags = new Set(
      tags(candidate)
        .map(normalizedTag)
        .filter((tag) => originalTags.has(tag)),
    );
    if (!commonTags.size) continue;
    const score =
      commonTags.size +
      (attempted.has(taskId(candidate.id)) ? 0 : originalTags.size) +
      (patternOf(candidate) !== patternOf(source) ? 2 * originalTags.size : 0);
    if (
      score > bestCount ||
      (best && score === bestCount && candidate.id < best.id)
    ) {
      best = candidate;
      bestCount = score;
    }
  }
  return best;
}
