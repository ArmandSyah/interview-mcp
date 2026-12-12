// The filter exposes curriculum topics. Search also indexes every original catalog tag.
const groups = {
  "Arrays and hashing": ["array", "arrays", "arrays hashing", "arrays & hashing", "hash table", "hash map", "hash set", "hashing"],
  "Backtracking": ["backtracking"],
  "Binary search": ["binary search", "binary search on answer"],
  "Bit manipulation": ["bit manipulation", "bitmask"],
  "Dynamic programming": ["dynamic programming", "memoization", "tree dp", "prefix dp", "grid dp", "interval dp"],
  "1D dynamic programming": ["1d dp", "1 d dynamic programming", "1d dynamic programming", "one dimensional dynamic programming"],
  "2D dynamic programming": ["2d dp", "2 d dynamic programming", "2d dynamic programming", "two dimensional dynamic programming"],
  "Graphs": ["graph", "graphs", "advanced graphs", "directed graph", "breadth first search", "depth first search", "bfs", "dfs", "topological sort", "union find"],
  "Greedy algorithms": ["greedy", "greedy matching"],
  "Heaps and priority queues": ["heap", "heap priority queue", "heap / priority queue", "priority queue", "min heap", "max heap"],
  "Intervals": ["intervals", "sweep line"],
  "Linked lists": ["linked list", "linked lists"],
  "Math and geometry": ["math", "geometry", "math geometry", "combinatorics"],
  "Matrices": ["matrix", "matrices"],
  "Prefix sums": ["prefix sum", "prefix sums"],
  "Sliding windows": ["sliding window", "fixed window", "variable window"],
  "Sorting": ["sorting", "sort and scan"],
  "Stacks and queues": ["stack", "queue", "deque", "monotonic stack", "monotonic queue"],
  "Strings": ["string", "strings"],
  "Trees": ["tree", "trees", "binary tree"],
  "Tries": ["trie", "tries"],
  "Two pointers": ["two pointers"],
};
const normalize = value => value.toLowerCase().replace(/[-_\s]+/g, " ").trim();
const byAlias = new Map(Object.entries(groups).flatMap(([label, aliases]) =>
  [label, ...aliases].map(alias => [normalize(alias), label])));
export function questionIndex(problem, previousTitle = "") {
  const labels = new Set(problem.topics.map(tag => byAlias.get(normalize(tag))).filter(Boolean));
  if (labels.has("1D dynamic programming") || labels.has("2D dynamic programming")) labels.add("Dynamic programming");
  const terms = [problem.id, problem.title, previousTitle, ...problem.topics, ...labels];
  for (const label of labels) terms.push(...groups[label]);
  return { labels, searchText: normalize(terms.join(" ")) };
}
export function searchTerm(value) { return normalize(value); }
