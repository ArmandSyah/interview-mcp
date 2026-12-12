// Build-time code only. The clients receive public fields for each Pro question.
import { readFileSync } from "node:fs";
const load = name => JSON.parse(readFileSync(new URL("../" + name, import.meta.url), "utf8"));

export function catalogWithPlans(choices, questions) {
  const result = {};
  for (const kind of ["coding", "design"]) {
    const ids = new Set(questions[kind].map(q => q.id));
    if (ids.size !== questions[kind].length || ids.size !== Object.keys(choices[kind]).length)
      throw Error("Reconcile " + kind + " questions with problems/access.json");
    result[kind] = questions[kind].map(q => {
      const tier = choices[kind][q.id];
      if (!["free", "pro"].includes(tier)) throw Error("Choose free or pro for " + q.id);
      if (tier === "free") return {...q, tier};
      const {id, title, difficulty} = q;
      return kind === "coding"
        ? {id, title, difficulty, tier, topics:q.topics, pattern:q.pattern, caseCount:q.caseCount}
        : {id, title, difficulty, tier, tags:q.tags, time_budget_minutes:q.time_budget_minutes, revision:q.revision, pack_id:q.pack_id};
    });
  }
  return result;
}

export function readCatalog() {
  return catalogWithPlans(load("problems/access.json"), {
    coding:load("site/practice/catalog.json"),
    design:load("site/practice/design/briefs.json"),
  });
}
