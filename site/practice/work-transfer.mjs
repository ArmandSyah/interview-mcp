import { z } from "zod";
import { languages } from "./state.mjs";

const coding = "interview-workbench:practice:v1:";
const design = "iw.design.v1.";
const version = "interview-workbench-local-work-v1";
const maxBytes = 16 * 1024 * 1024;
const id = z.string().regex(/^[a-z0-9-]{1,160}$/);
const text = z.string();
const count = z.int().nonnegative();
const language = z.enum(Object.keys(languages));
const item = z.object({ runId: id, revision: id, passed: z.boolean(), actual: text });
const report = z.object({
  input: z.array(z.json()),
  expected: z.json(),
  actual: z.json(),
  passed: z.boolean(),
  inputText: text.optional(),
  expectedText: text.optional(),
  actualText: text.optional(),
  error: text.optional(),
  user_stdout: text.optional(),
  user_stderr: text.optional(),
  line: count.optional(),
});
const run = z.object({ id, questionId: id, language, code: text.optional(), attemptId: id, revision: id });
const customRun = z.object({
  code: text,
  revision: id,
  input: text,
  expected: text.optional(),
  output: text,
  error: text.optional(),
  stdout: text.optional(),
  stderr: text.optional(),
  line: count.optional(),
});
// Select local fields explicitly. Session tokens, hosted turns and chat stay on the source site.
const solution = z.object({
  code: text,
  customInput: text.optional(),
  hints: count.optional(),
  stale: z.boolean().optional(),
  customRun: customRun.optional(),
  previousCustomRun: customRun.optional(),
  passingRuns: count.optional(),
  attemptId: id.optional(),
  revision: id.optional(),
  report: z.array(report).nullish(),
  run: run.nullish(),
  previousRun: z.object({ run: run.nullish(), report: z.array(report) }).optional(),
  prediction: z
    .object({
      runId: id,
      index: count,
      promptId: text,
      caseKey: text.optional(),
      text,
      answered: z.boolean(),
    })
    .nullish(),
  history: z
    .array(
      z.object({
        runId: id,
        revision: id,
        index: count,
        text,
        input: text,
        expected: text,
        original: text,
        outcomes: z.array(item),
      }),
    )
    .optional(),
});
const notes = z.partialRecord(
  z.enum(["requirements", "data", "api", "request_path", "capacity", "failure_modes", "tradeoffs"]),
  text,
);
const check = z.object({
  answer: text,
  revision: id,
  graph: text.nullish(),
  feedback: z.object({ observation: text, question: text }).nullish(),
});
const guide = z.object({
  index: count.max(5),
  finished: z.boolean().optional(),
  checks: z.partialRecord(z.enum(["scope", "data", "interfaces", "path", "capacity", "review"]), check),
  prediction: z.object({ choice: z.boolean(), statement: text, revision: id }).optional(),
});
const diagram = z
  .object({
    nodes: z.array(z.object({ id, name: text, kind: text })),
    edges: z.array(z.object({ id, from: id, to: id, label: text })),
    notes,
    hints: count.default(0),
    workspace: z.enum(["studio", "guided"]).optional(),
    guide: guide.optional(),
  })
  .refine((draft) => {
    const ids = new Set(draft.nodes.map((node) => node.id));
    return (
      ids.size === draft.nodes.length &&
      draft.edges.every((edge) => ids.has(edge.from) && ids.has(edge.to))
    );
  });
const checkpoint = z.object({ id, label: text, time: count, draft: diagram });
const resume = z.object({
  id,
  title: text,
  action: text,
  kind: z.enum(["coding", "design"]),
  language: language.optional(),
});
const archive = z.strictObject({
  format: z.literal(version),
  records: z.array(z.strictObject({ key: text, value: z.unknown() })).max(20000),
});

function validate(key, value, catalog) {
  if (key === coding + "resume") {
    const entry = resume.parse(value);
    if (entry.kind === "coding" && !entry.language) throw new Error("Missing language.");
    if (!catalog[entry.kind].has(entry.id)) return;
    return entry;
  }
  if (key.startsWith(coding)) {
    const last = key === coding + "last";
    const name = last ? text.parse(value) : key.slice(coding.length);
    const [question, lang] = z.tuple([id, language]).parse(name.split("/"));
    if (!catalog.coding.has(question)) return;
    if (last) return name;
    const parsed = solution.parse(value);
    for (const saved of [parsed.run, parsed.previousRun?.run]) {
      if (saved && (saved.questionId !== question || saved.language !== lang))
        throw new Error("The saved run belongs to another draft.");
    }
    if (parsed.report && parsed.report.length !== catalog.coding.get(question).caseCount)
      parsed.stale = true;
    return parsed;
  }
  if (!key.startsWith(design)) throw new Error("Unsupported storage key.");
  const parts = key.slice(design.length).split(".checkpoint.");
  const question = id.parse(parts[0]);
  if (!catalog.design.has(question)) return;
  if (parts.length === 1) return diagram.parse(value);
  const saved = checkpoint.parse(value);
  if (parts.length !== 2 || saved.id !== parts[1]) throw new Error("Invalid checkpoint ID.");
  return saved;
}

const decode = (key, raw) => (key === coding + "last" ? raw : JSON.parse(raw));
const encode = (key, value) => (key === coding + "last" ? value : JSON.stringify(value));

export function exportWork(storage, catalog) {
  const records = [];
  let skipped = 0;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(coding) && !key?.startsWith(design)) continue;
    try {
      const value = validate(key, decode(key, storage.getItem(key)), catalog);
      if (value === undefined) skipped++;
      else records.push({ key, value });
    } catch {
      skipped++;
    }
  }
  return { file: { format: version, records }, skipped };
}

export function importWork(storage, file, catalog) {
  const pending = new Map();
  const counts = { copied: 0, unchanged: 0, conflicts: 0, unavailable: 0, failed: 0 };
  // Check every record before writing any of them. Never accept arbitrary localStorage names.
  for (const { key, value } of archive.parse(file).records) {
    if (pending.has(key)) throw new Error("Duplicate record.");
    pending.set(key, validate(key, value, catalog));
  }
  for (const [key, value] of pending) {
    if (value === undefined) {
      counts.unavailable++;
      continue;
    }
    try {
      const current = storage.getItem(key);
      const encoded = encode(key, value);
      if (current === null) {
        storage.setItem(key, encoded);
        counts.copied++;
      } else {
        let saved;
        try {
          saved = validate(key, decode(key, current), catalog);
        } catch {
          /* Keep the original. */
        }
        if (saved && encode(key, saved) === encoded) counts.unchanged++;
        else counts.conflicts++;
      }
    } catch {
      counts.failed++;
    }
  }
  return counts;
}

export async function transferWork() {
  const dialog = document.createElement("dialog");
  dialog.className = "consent";
  dialog.setAttribute("aria-labelledby", "transfer-title");
  dialog.innerHTML = `<h2 id="transfer-title">Transfer saved work</h2>
    <p>Download your code, example results, design notes, diagrams, checkpoints, and progress. Keep this file private.</p>
    <p>On the other website, select this file to import it. Existing records stay unchanged. Keep the file if versions differ.</p>
    <p>Accounts, chat, and shared interviews stay out of the file.</p>
    <button class="btn" id="export-work" disabled>Download saved work</button>
    <label>Import saved work<input type="file" accept=".json,application/json" disabled></label>
    <p role="status">Reading the question library…</p>
    <details>
      <summary>No transfer button on the old site?</summary>
      <p>On the old site, select <strong>Save file</strong> for each solution. Open the file and copy its code into the same question and language here.</p>
      <p>Copy design notes into the matching question separately. Use a new browser profile if you already have a draft here.</p>
      <p>This method transfers only code and notes. Leave the original browser data in place for diagrams, checkpoints and results.</p>
    </details>
    <form method="dialog"><button class="btn" type="submit">Close</button></form>`;
  document.body.append(dialog);
  dialog.showModal();
  const status = dialog.querySelector("[role=status]");
  const describe = (n) => (n === 1 ? "1 record" : n + " records");
  const download = dialog.querySelector("#export-work");
  const input = dialog.querySelector("input");
  input.style.maxWidth = "100%";
  let changed = false;
  dialog.onclose = () => {
    dialog.remove();
    if (changed) location.reload();
  };
  try {
    const questions = await Promise.all(
      ["catalog.json", "design/briefs.json"].map(async (path) =>
        (await fetch(new URL(path, import.meta.url))).json(),
      ),
    );
    const catalog = {
      coding: new Map(questions[0].map((item) => [item.id, item])),
      design: new Set(questions[1].map((item) => item.id)),
    };
    status.textContent = "";
    download.disabled = input.disabled = false;
    download.onclick = () => {
      try {
        const { file, skipped } = exportWork(localStorage, catalog);
        const blob = new Blob([JSON.stringify(file)], { type: "application/json" });
        if (blob.size > maxBytes) throw new Error();
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "interview-workbench-local-work.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        status.textContent = `Saved ${describe(file.records.length)}.` +
          (skipped ? ` Skipped ${describe(skipped)} because the data or question was unavailable.` : "");
      } catch {
        status.textContent =
          "Could not download your saved work. Check browser storage and the 16 MB file limit.";
      }
    };
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      input.value = "";
      try {
        if (file.size > maxBytes) throw new Error();
        const parsed = JSON.parse(await file.text());
        if (!dialog.open) return;
        const { copied, unchanged, conflicts, unavailable, failed } = importWork(
          localStorage,
          parsed,
          catalog,
        );
        changed ||= copied > 0;
        status.textContent = [
          `Copied ${describe(copied)}.`,
          unchanged && `${describe(unchanged)} already matched.`,
          conflicts && `${describe(conflicts)} differed. This browser opens your local work. The other version is in the import file. To view it, open this site in a new browser profile and import the file there.`,
          unavailable && `Skipped ${describe(unavailable)} for questions outside this library.`,
          failed && `Could not save ${describe(failed)}.`,
          changed && "Close to refresh the library.",
        ].filter(Boolean).join(" ");
      } catch {
        status.textContent =
          "Import failed. Choose a valid Workbench file up to 16 MB. No records changed.";
      }
    };
  } catch {
    status.textContent = "Could not load the library. Reconnect and try again.";
  }
}
