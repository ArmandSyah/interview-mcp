import { parseExactJSON, exactJSONString } from "./exact-json.mjs";

const languages = ["python", "javascript", "typescript", "cpp", "csharp", "go", "java", "rust"];

export function runnerCapability(language) {
  if (!languages.includes(language)) throw new Error("Unsupported language.");
  return {
    mode: "microvm",
    label: "Isolated microVM",
    destination: "Interview Workbench",
    requiresConsent: true,
  };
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

const unavailable = "The isolated runner is unavailable. Your draft is still in the editor.";

async function authorizeExamples() {
  const { hostedAccount } = await import("../hosted-coach.js");
  const account = await hostedAccount("interviewEnabled");
  if (!account) throw new Error(unavailable);
  const {owner, token} = await account.exampleAuthorization();
  const { beginSubmission } = await import("../submission.mjs");
  beginSubmission(owner);
  return {token, owner, account};
}

export async function runSamples({ problem, language, code, signal, allowRemote = false, customInput }, authorize = authorizeExamples) {
  runnerCapability(language);
  signal?.throwIfAborted();
  if (allowRemote !== true) throw new Error("Confirm before sending your code to Interview Workbench.");
  if (!/^\d{4}-[a-z0-9-]+$/.test(problem.id) || !problem.cases?.length)
    throw new Error("Choose a question with worked examples.");
  if (typeof code !== "string" || new TextEncoder().encode(code).length > 100000)
    throw new Error("Drafts must contain at most 100,000 bytes.");
  const custom = customInput !== undefined;
  if (custom && !Array.isArray(customInput)) throw new Error("Enter the arguments as a JSON array.");
  const cases = custom ? [{ input: customInput }] : problem.cases;
  const {token, owner, account} = await authorize();
  signal?.throwIfAborted();
  if (!token) throw new Error("Sign in from Online interview to run code.");
  const deadline = AbortSignal.timeout(120000);
  let response;
  try {
    response = await fetch(new URL("../../api/examples", import.meta.url), {
      method: "POST", credentials: "omit", redirect: "error", mode: "same-origin",
      referrerPolicy: "no-referrer", cache: "no-store",
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: exactJSONString({ language, questionId: problem.id, code, customInput }),
    });
  } catch {
    signal?.throwIfAborted();
    throw new Error(deadline.aborted ? "The runner timed out. Try again." : unavailable);
  }
  if (response.status === 401) throw new Error("Sign in from Online interview to run code.");
  if (response.status === 403) throw new Error("Use a confirmed account to run code.");
  if (response.status === 429) throw new Error("Run limit reached or runner busy. Wait at least five seconds before trying again.");
  if (response.status === 422) throw new Error("Check the input arguments for this question.");
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json"))
    throw new Error(unavailable);
  const result = parseExactJSON(await response.text());
  if (await account.identity() !== owner)
    throw new Error("The account changed. Run the examples again.");
  if (result?.language !== language || result?.questionId !== problem.id ||
      !Array.isArray(result.cases) || result.cases.length !== cases.length)
    throw new Error("The runner returned a different question or an incomplete result.");
  return cases.map(({ input, expected }, i) => {
    const output = result.cases[i];
    if (!output || (typeof output.error !== "string" && !Object.hasOwn(output, "actual")))
      throw new Error("The runner returned an invalid result.");
    const actual = output.actual ?? null;
    const row = { input, actual };
    if (!custom) {
      row.expected = expected;
      row.passed = !Object.hasOwn(output, "error") && equal(actual, expected);
    }
    if (Object.hasOwn(output, "error")) row.error = String(output.error).slice(0, 2500);
    for (const field of ["user_stdout","user_stderr"]) {
      if (typeof output[field] === "string") row[field] = output[field].slice(0, 2500);
    }
    if (Number.isSafeInteger(output.line) && output.line > 0) row.line = output.line;
    // Draft history uses ordinary JSON. Save the exact text for values outside its safe range.
    for (const key of ["input", "expected", "actual"]) {
      if (!Object.hasOwn(row, key)) continue;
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
