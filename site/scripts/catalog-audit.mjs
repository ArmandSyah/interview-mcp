// Run with Node 24. This report identifies review candidates. It never edits the catalog.
import { readFileSync } from "node:fs";
import {
  mixedPractice,
  patternOf,
  relatedQuestion,
  taskId,
  variants,
} from "../../shared/coaching/catalog.ts";
import { questionIndex } from "../practice/topics.mjs";
import bank from "../practice/catalog.json" with { type: "json" };
import design from "../practice/design/briefs.json" with { type: "json" };

const coding = bank.map(({ id }) =>
  JSON.parse(
    readFileSync(
      new URL(`../practice/questions/${id}.json`, import.meta.url),
      "utf8",
    ),
  ),
);
const words = (text) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const bigrams = (tokens) =>
  tokens.slice(1).map((token, i) => tokens[i] + " " + token);

function similar(rows, field, extract) {
  const signatures = rows.map((p) => new Set(extract(p)));
  const matches = [];
  const exact = new Map();
  for (let i = 0; i < rows.length; i++) {
    const text = rows[i][field];
    if (exact.has(text))
      console.log("Exact match", exact.get(text), rows[i].id);
    exact.set(text, rows[i].id);
    for (let j = 0; j < i; j++) {
      const a = signatures[i];
      const b = signatures[j];
      let shared = 0;
      for (const term of a) if (b.has(term)) shared++;
      if (shared)
        matches.push({
          first: rows[j].id,
          second: rows[i].id,
          score: shared / (a.size + b.size - shared),
        });
    }
  }
  console.log(field, rows.length, "entries,", exact.size, "unique texts");
  console.table(
    matches
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((row) => ({
        ...row,
        score: row.score.toFixed(3),
        reviewedPair: taskId(row.first) === taskId(row.second),
      })),
  );
}

for (const [rows, field] of [
  [coding, "description"],
  [design, "brief_md"],
]) {
  similar(rows, "title", (p) =>
    words(p.title).filter(
      (word) => !["design", "a", "an", "the", "for", "service"].includes(word),
    ),
  );
  similar(rows, field, (p) => bigrams(words(p[field].replace(/`[^`]*`/g, ""))));
}

console.log(
  "Worked cases",
  coding.reduce((n, p) => n + p.cases.length, 0),
);
const checkOpenings = coding.filter(
  (p) =>
    !p.params.some((param) =>
      words(p.description.replaceAll("_", "")).includes(
        param.name.replaceAll("_", "").toLowerCase(),
      ),
    ),
);
console.log(
  "Descriptions without any named input",
  checkOpenings.map((p) => p.id),
);

function previous(problem) {
  const tags = new Set(problem.topics);
  let count = 0,
    best;
  for (const p of bank) {
    if (p.id === problem.id) continue;
    const score = p.topics.filter((tag) => tags.has(tag)).length;
    if (score > count) {
      count = score;
      best = p;
    }
  }
  return best;
}

function metrics(pairs) {
  return {
    pairs: pairs.length,
    sameTask: pairs.filter(([a, b]) => taskId(a.id) === taskId(b.id)).length,
    samePattern: pairs.filter(([a, b]) => patternOf(a) === patternOf(b)).length,
  };
}

function neighbors(questions) {
  return metrics(questions.slice(1).map((p, i) => [questions[i], p]));
}

console.log("Reviewed duplicate groups", variants.size);
const current = (p, attempted = []) => relatedQuestion(p, bank, (q) => q.topics, attempted);
const returns = [false, true].map((useHistory) => {
  const count = bank.filter(p => {
    const next = current(p);
    if (!next) return false;
    const third = current(next, useHistory ? [p.id, next.id] : []);
    return third && taskId(third.id) === taskId(p.id);
  }).length;
  return { useHistory, returnsToStartingTask: count };
});
console.table(returns);
console.table(
  [previous, current].map((fn) => ({
    recommendations: fn.name,
    ...metrics(bank.map((p) => [p, fn(p)]).filter((pair) => pair[1])),
  })),
);

const filters = [
  "All",
  "Easy",
  "Medium",
  "Hard",
  ...new Set(bank.flatMap((p) => [...questionIndex(p).labels])),
];
console.table(
  filters.map((label) => {
    const before = bank.filter(
      (p) =>
        label === "All" ||
        p.difficulty === label ||
        questionIndex(p).labels.has(label),
    );
    const focused = !["All", "Easy", "Medium", "Hard"].includes(label);
    const after = focused ? before : mixedPractice(before, (p) => p);
    return {
      label,
      focused,
      before: before.length,
      after: after.length,
      distinct: new Set(after.map((p) => taskId(p.id))).size,
      easy: after.filter((p) => p.difficulty === "Easy").length,
      patternBefore: neighbors(before).samePattern,
      patternAfter: neighbors(after).samePattern,
      taskBefore: neighbors(before).sameTask,
      taskAfter: neighbors(after).sameTask,
    };
  }),
);
