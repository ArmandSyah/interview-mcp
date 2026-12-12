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

// A tab keeps only pending IDs and hashes. The server checks the account and exact input again.
const pending = new Map();

function exampleRequest(hash) {
  const name = "iwb:pending-example:" + hash;
  let previous = pending.get(name);
  try { previous ??= sessionStorage.getItem(name); } catch { /* Storage is optional. */ }
  const key = previous || crypto.randomUUID();
  pending.set(name, key);
  try { sessionStorage.setItem(name, key); } catch { /* Retry in memory. */ }
  return {
    key,
    retry: Boolean(previous),
    clear() {
      if (pending.get(name) === key) pending.delete(name);
      try {
        if (sessionStorage.getItem(name) === key) sessionStorage.removeItem(name);
      } catch { /* Storage is optional. */ }
    },
  };
}

async function authorizeExamples(consent) {
  if (!consent?.owner) throw new Error("Sign in from Online interview to run code.");
  const { account } = consent;
  const { owner, token } = await account.exampleAuthorization();
  if (owner !== consent.owner) throw new Error("The account changed. Confirm the run again.");
  const { beginSubmission } = await import("../submission.mjs");
  beginSubmission(owner);
  return {token, owner, account};
}

export async function runSamples({ problem, language, code, signal, allowRemote = false, consent, customInput }, authorize = authorizeExamples) {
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
  const {token, owner, account} = await authorize(consent);
  signal?.throwIfAborted();
  if (!token) throw new Error("Sign in from Online interview to run code.");
  const body = exactJSONString({ language, questionId: problem.id, code, customInput });
  const bytes = new TextEncoder().encode(JSON.stringify(owner) + ":" + body);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  if (await account.identity() !== owner)
    throw new Error("The account changed. Run the examples again.");
  signal?.throwIfAborted();
  const request = exampleRequest(btoa(String.fromCharCode(...new Uint8Array(hash))));
  const deadline = AbortSignal.timeout(120000);
  let response;
  try {
    response = await fetch(new URL("../../api/examples", import.meta.url), {
      method: "POST", credentials: "omit", redirect: "error", mode: "same-origin",
      referrerPolicy: "no-referrer", cache: "no-store",
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      headers: {
        "Content-Type": "application/json", Authorization: "Bearer " + token,
        "Idempotency-Key": request.key,
        ...(request.retry && { "X-Example-Retry": "1" }),
      },
      body,
    });
  } catch {
    signal?.throwIfAborted();
    throw new Error(deadline.aborted ? "The runner timed out. Try again." : unavailable);
  }
  if (response.status === 202)
    throw new Error("Your run is still in progress. Try again to get its result.");
  if (response.status === 409 || response.status === 410) {
    request.clear();
    throw new Error("The previous result is unavailable. Run again to start a new request.");
  }
  if (!request.retry && [401, 403, 413, 415, 422, 429].includes(response.status))
    request.clear();
  if (response.status === 401) throw new Error("Sign in from Online interview to run code.");
  if (response.status === 403) {
    const denial = await response.json().catch(() => null);
    if (denial?.error === "question_access_required")
      throw new Error("Your account cannot run examples or custom input for this question. Check your Pro plan or choose a Free question in the library.");
    throw new Error("Use a confirmed account to run code.");
  }
  if (response.status === 429) {
    const seconds = Number(response.headers.get("Retry-After"));
    const delay = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 5;
    throw new Error(`Run limit reached or runner busy. Wait at least ${delay} second${delay === 1 ? "" : "s"} before trying again.`);
  }
  if (response.status === 422) throw new Error("Check the input arguments for this question.");
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json"))
    throw new Error(unavailable);
  const result = parseExactJSON(await response.text());
  if (await account.identity() !== owner)
    throw new Error("The account changed. Run the examples again.");
  if (result?.language !== language || result?.questionId !== problem.id ||
      !Array.isArray(result.cases) || result.cases.length !== cases.length)
    throw new Error("The runner returned a different question or an incomplete result.");
  const rows = cases.map(({ input, expected }, i) => {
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
  signal?.throwIfAborted();
  request.clear();
  return rows;
}
