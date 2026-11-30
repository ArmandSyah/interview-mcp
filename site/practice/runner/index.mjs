import { parseExactJSON, exactJSONString } from "./exact-json.mjs";
import { runLocal } from "./local.mjs";

const compilers = Object.freeze({
  cpp: "gcc-13.2.0",
  csharp: "mono-6.12.0.199",
  go: "go-1.24.13",
  java: "openjdk-jdk-21+35",
  rust: "rust-1.90.0",
});
const endpoint = "https://wandbox.org/api/compile.json";
const localLanguages = ["python", "javascript", "typescript"];

export function runnerCapability(language) {
  if (localLanguages.includes(language)) {
    return {
      mode: "local",
      label: "In this browser",
      destination: null,
      requiresConsent: false,
    };
  }
  if (Object.hasOwn(compilers, language)) {
    return {
      mode: "remote",
      label: "Wandbox",
      destination: "https://wandbox.org",
      requiresConsent: true,
    };
  }
  throw new Error("Unsupported language.");
}

function equal(a, b) {
  if (a === b) return true;
  if (typeof a === "bigint" && typeof b === "number" && Number.isInteger(b)) return a === BigInt(b);
  if (typeof b === "bigint" && typeof a === "number" && Number.isInteger(a)) return b === BigInt(a);
  if (
    !a ||
    !b ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]))
  );
}

// Keep conventional import statements before the Java program entry class.
// The generated Go harness supplies its own package declaration.
export function composeProgram(language, before, code, after) {
  if (language === "go")
    code = code.replace(
      /^[ \t]*package[ \t]+main[ \t]*;?[ \t]*(?:\/\/[^\n]*)?$/m,
      "",
    );
  if (language === "java") {
    const imports = [];
    code = code.replace(
      /^[ \t]*import[ \t]+(?:static[ \t]+)?[\w.*]+[ \t]*;[ \t]*/gm,
      (line) => {
        imports.push(line);
        return "";
      },
    );
    if (imports.length) before = imports.join("\n") + "\n" + before;
  }
  return before + code + after;
}

function readReport(report, count) {
  const marker = "__INTERVIEW_MCP_RESULT__";
  const chunks = String(report.program_output || "")
    .split(marker)
    .slice(1);
  const results = [];
  for (const chunk of chunks.slice(0, count)) {
    try {
      const payload = chunk.replace(/^\r?\n/, "").split(/\r?\n/, 1)[0];
      results.push({ actual: parseExactJSON(payload) });
    } catch {
      results.push({
        error: "The program produced an unreadable sample result.",
      });
    }
  }
  const failed = String(report.status) !== "0" || Boolean(report.signal);
  const details =
    report.program_error || report.signal || report.compiler_error;
  const error = String(
    details ||
      (failed
        ? "The program stopped."
        : "The program did not return a sample result."),
  ).slice(0, 2500);
  if (
    failed &&
    report.compiler_error &&
    !report.program_output &&
    !report.program_error &&
    !report.signal
  ) {
    return Array.from({ length: count }, () => ({ error }));
  }
  if (failed && results.length === count) results[count - 1] = { error };
  if (results.length < count) results.push({ error });
  while (results.length < count)
    results.push({ error: "Skipped because the program stopped." });
  return results;
}

async function runRemote(language, code, problem, signal) {
  const parts =
    problem.programs?.[language] ??
    (problem.cases.length === 1 && problem.cases[0].programs?.[language]);
  if (!Array.isArray(parts) || parts.length !== 2)
    throw new Error("Reload to load the sample compiler harness.");
  const timeout = AbortSignal.timeout(95000);
  const bounded = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: bounded,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        compiler: compilers[language],
        code: composeProgram(language, parts[0], code, parts[1]),
        save: false,
      }),
    });
    if (!response.ok)
      throw new Error(
        "Wandbox returned HTTP " + response.status + ". Try again later.",
      );
    return readReport(await response.json(), problem.cases.length);
  } catch (error) {
    signal?.throwIfAborted();
    if (timeout.aborted)
      throw new Error(
        "Wandbox did not respond within 95 seconds. Try again later.",
      );
    if (error instanceof TypeError)
      throw new Error(
        "Cannot reach Wandbox. Check your connection or try again later.",
      );
    throw error;
  }
}

export async function runSamples({
  problem,
  language,
  code,
  signal,
  allowRemote = false,
}) {
  const mode = runnerCapability(language);
  signal?.throwIfAborted();
  if (mode.requiresConsent && allowRemote !== true)
    throw new Error(
      "Choose Run on Wandbox to send this draft and the public samples.",
    );
  if (!/^[A-Za-z_]\w*$/.test(problem.entrypoint))
    throw new Error("Invalid problem entrypoint.");
  if (!Array.isArray(problem.cases) || !problem.cases.length)
    throw new Error("This problem has no public sample cases.");
  if (typeof code !== "string" || code.length > 100000)
    throw new Error("Drafts must contain at most 100,000 characters.");
  const output =
    mode.mode === "remote"
      ? await runRemote(language, code, problem, signal)
      : await runLocal(
          language,
          problem.entrypoint,
          code,
          problem.cases,
          signal,
          problem.bigintParameters || [],
        );
  return problem.cases.map(({ input, expected }, i) => {
    const actual = output[i].actual ?? null;
    const row = { input, expected, actual, passed: !Object.hasOwn(output[i], "error") && equal(actual, expected) };
    if (Object.hasOwn(output[i], "error")) row.error = output[i].error;
    // Draft history uses ordinary JSON. Save the exact text for values outside its safe range.
    for (const key of ["input", "expected", "actual"]) {
      const value = row[key];
      let wide = false;
      const serialized = JSON.stringify(value, (_key, item) => {
        if (typeof item !== "bigint") return item;
        if (Number.isSafeInteger(Number(item))) return Number(item);
        wide = true;
        return item.toString();
      });
      if (wide) row[key + "Text"] = exactJSONString(value);
      row[key] = JSON.parse(serialized);
    }
    return row;
  });
}
