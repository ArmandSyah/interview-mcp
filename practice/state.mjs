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
  } catch {
    durable = false;
  }
}

export function lastSession() {
  return read("last") || "";
}
export function remember(id, language) {
  write("last", id + "/" + language);
}

export function loadSession(problem, language) {
  const raw = read(problem.id + "/" + language);
  if (raw) {
    try {
      const found = JSON.parse(raw);
      if (typeof found.code === "string") {
        return {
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
          question: typeof found.question === "string" ? found.question : "",
          report: Array.isArray(found.report) ? found.report : null,
          stale: found.stale === true,
          opened: true,
        };
      }
    } catch {
      /* A damaged record can still be replaced with a fresh starter. */
    }
  }
  return {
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
  write(id + "/" + lang, JSON.stringify(session));
}

export function practiceStatus(problem) {
  let opened = false;
  for (const lang of Object.keys(languages)) {
    const session = loadSession(problem, lang);
    if (!session.opened) continue;
    opened = true;
    if (
      !session.stale &&
      session.report?.length === problem.cases.length &&
      session.report.every((item) => item.passed)
    )
      return "Examples passed";
  }
  return opened ? "In progress" : "Not started";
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
