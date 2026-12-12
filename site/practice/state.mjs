import { exactJSONString } from "./runner/exact-json.mjs";

const languages = {
  python: ["Python", "py"],
  cpp: ["C++", "cpp"],
  go: ["Go", "go"],
  java: ["Java", "java"],
  csharp: ["C#", "cs"],
  rust: ["Rust", "rs"],
  javascript: ["JavaScript", "js"],
  typescript: ["TypeScript", "ts"],
};
export { languages };

const prefix = "interview-workbench:practice:v1:";
const memory = new Map();
export let durable = true;

function read(key) {
  if (memory.has(key)) return memory.get(key);
  try {
    return localStorage.getItem(prefix + key);
  } catch {
    durable = false;
    return null;
  }
}

function write(key, value) {
  memory.set(key, value);
  try {
    localStorage.setItem(prefix + key, value);
    return true;
  } catch {
    durable = false;
    return false;
  }
}

export function rememberPractice(entry) {
  write("resume", JSON.stringify(entry));
}
export function lastPractice() {
  try { return JSON.parse(read("resume")); } catch { return null; }
}

export function lastSession() {
  return read("last") || "";
}
export function remember(id, language) {
  write("last", id + "/" + language);
}

// The library can compare public examples without loading every question or rounding large integers.
export function exampleValues({input, expected, inputText, expectedText}) {
  return [inputText ?? exactJSONString(input), expectedText ?? exactJSONString(expected)];
}

export function matchesExamples(problem, report) {
  const examples = problem.cases?.map(exampleValues) ?? problem.exampleValues;
  if (!examples?.length || !Array.isArray(report)) return false;
  return report.length === examples.length && report.every((row, i) => {
    if (typeof row?.passed !== "boolean") return false;
    const [input, expected] = exampleValues(row);
    return input === examples[i][0] && expected === examples[i][1];
  });
}

function staleReport(session, problem) {
  const { run, report } = session;
  return session.stale === true || (Array.isArray(report) && (
    !matchesExamples(problem, report) ||
    (run?.revision !== undefined && run.revision !== session.revision) ||
    (run?.code !== undefined && run.code !== session.code)
  ));
}

export function loadSession(problem, language) {
  const raw = read(problem.id + "/" + language);
  if (raw) {
    try {
      const found = JSON.parse(raw);
      if (typeof found.code === "string") {
        return {
          attemptId: found.attemptId || crypto.randomUUID(),
          revision: found.revision || crypto.randomUUID(),
          run: found.run ?? null,
          previousRun: Array.isArray(found.previousRun?.report) ? found.previousRun : undefined,
          previousCustomRun: typeof found.previousCustomRun?.code === "string" ? found.previousCustomRun : undefined,
          passingRuns: found.passingRuns,
          customInput: typeof found.customInput === "string" ? found.customInput : undefined,
          customRun: typeof found.customRun?.code === "string" ? found.customRun : undefined,
          hostedTurns: Array.isArray(found.hostedTurns) ? found.hostedTurns : [],
          history: Array.isArray(found.history) ? found.history : [],
          prediction: typeof found.prediction?.text === "string" ? found.prediction : null,
          code: found.code,
          hints: Math.max(
            0,
            Math.min(Number(found.hints) || 0, problem.hints.length),
          ),
          chat: Array.isArray(found.chat)
            ? found.chat
                .filter(
                  (turn) =>
                    turn &&
                    ["user", "assistant"].includes(turn.role) &&
                    typeof turn.content === "string",
                )
                .slice(-12)
            : [],
          pendingChats: Array.isArray(found.pendingChats)
            ? found.pendingChats.filter(
                (item) =>
                  typeof item?.owner === "string" &&
                  typeof item.turnId === "string" &&
                  /^[a-f0-9]{64}$/.test(item.turnId),
              )
            : [],
          questionOwner: typeof found.questionOwner === "string" ? found.questionOwner : undefined,
          question: typeof found.question === "string" ? found.question : "",
          report: Array.isArray(found.report) ? found.report : null,
          stale: staleReport(found, problem),
          opened: true,
        };
      }
    } catch {
      /* A damaged record can still be replaced with a fresh starter. */
    }
  }
  return {
    attemptId: crypto.randomUUID(),
    revision: crypto.randomUUID(),
    run: null,
    prediction: null,
    history: [],
    code: problem.starters[language],
    hints: 0,
    chat: [],
    question: "",
    report: null,
    stale: false,
    opened: false,
  };
}

export function saveSession(id, lang, session) {
  session.opened = true;
  return write(id + "/" + lang, JSON.stringify(session));
}

// The library index contains no starter code. Read saved progress without loading questions.
export function catalogProgress(catalog) {
  const saved = new Set(memory.keys());
  try {
    const count = localStorage.length;
    for (let i = 0; i < count; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix)) saved.add(key.slice(prefix.length));
    }
  } catch {
    durable = false;
  }
  return new Map(catalog.map(problem => [problem.id, libraryProgress(problem, saved)]));
}

export function libraryProgress(problem, saved) {
  let language;
  let passed = false;
  for (const lang of Object.keys(languages)) {
    const key = problem.id + "/" + lang;
    if (saved && !saved.has(key)) continue;
    const raw = read(key);
    if (!raw) continue;
    try {
      const session = JSON.parse(raw);
      if (typeof session?.code !== "string") continue;
      language ??= lang;
      if (Array.isArray(session.report) && !staleReport(session, problem) &&
          session.report.every(item => item?.passed)) {
        passed = true;
      }
    } catch {
      // An unreadable draft can be replaced when the learner opens its question.
    }
  }
  return {language: language || "python", status: passed ? "Examples passed" : language ? "In progress" : "Not started"};
}

export function displayText(value) {
  return value.replace(/[-_]/g, " ");
}
export function escapeHTML(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
