// Point this at the built practice root, where runner/index.mjs and vendor files are served.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = process.argv[2];
if (!url) throw new Error("Pass the URL of the built practice page.");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: true,
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (err) => console.error(err));
  await page.goto(url);
  async function sample(language, code, input = [4, 3], expected = 7) {
    return page.evaluate(
      async (args) => {
        const { runSamples } = await import(
          new URL("runner/index.mjs", document.baseURI)
        );
        const problem = {
          entrypoint: "sample",
          cases: [{ input: args.input, expected: args.expected }],
        };
        return (
          await runSamples({
            problem,
            language: args.language,
            code: args.code,
          })
        )[0];
      },
      { language, code, input, expected },
    );
  }
  for (const language of ["python", "javascript", "typescript"]) {
    const observed = await page.evaluate(async lang => {
      const { runSamples } = await import(new URL("runner/index.mjs", document.baseURI));
      const { parseExactJSON } = await import(new URL("runner/exact-json.mjs", document.baseURI));
      const response = await fetch(new URL("questions/0328-reachable-toggle-signatures.json", document.baseURI));
      const problem = parseExactJSON(await response.text());
      // Reading the low bit distinguishes the two neighboring 60-bit masks.
      const code = lang === "python"
        ? "def count_reachable_toggle_signatures(masks, bit_width): return masks[-1] - masks[0] + 3"
        : "function count_reachable_toggle_signatures(masks, bit_width) { return masks[masks.length-1] - masks[0] + 3n; }";
      const precise = 576460752303423489n;
      const maskCase = problem.cases.find(({input: [masks]}) => masks.includes(precise));
      if (!maskCase) throw new Error(problem.id + " is missing the example with mask " + precise);
      const [grade] = await runSamples({language:lang, problem:{...problem, cases:[maskCase]}, code});
      const exactProblem = {entrypoint:"sample", cases:[{input:[precise], expected:precise}]};
      const exact = await runSamples({language:lang, problem:exactProblem, code:lang === "python"
        ? "def sample(n): return n" : "function sample(n) { return n; }"});
      return [grade, exact[0]];
    }, language);
    assert.equal(observed[0].passed, true, language + " question 0328: " + JSON.stringify(observed[0]));
    assert.equal(observed[1].passed, true, language + " exact integer output");
    assert.equal(observed[1].actualText, "576460752303423489");
  }
  for (const [lang, code] of [
    ["javascript", "function sample(a,b) { return a+b; }"],
    ["typescript", "function sample(a:number,b:number):number { return a+b; }"],
    ["python", "def sample(a, b):\n    return a+b"],
  ]) {
    const result = await sample(lang, code);
    assert.equal(result.passed, true, JSON.stringify(result));
    console.log(lang, "public sample passed");
  }
  assert.equal(
    (await sample("javascript", "function sample(){ return 42; }")).passed,
    false,
  );
  assert.match(
    (
      await sample(
        "python",
        'def sample(a,b):\n    raise ValueError("check input")',
      )
    ).error,
    /check input/,
  );
  assert.match(
    (await sample("javascript", "function sample(){while(true){}}")).error,
    /Time limit/,
  );
  const requests = [];
  page.on("request", req => {
    if (req.url().endsWith("/isolation-check")) requests.push(req.url());
  });
  const endpoint = JSON.stringify(new URL("isolation-check", url).href);
  const probe = `async function sample() {
    if (self.origin !== "null" || typeof document !== "undefined" ||
        typeof localStorage !== "undefined" || typeof sessionStorage !== "undefined") return false;
    try { await fetch(${endpoint}); return false; } catch {}
    return true;
  }`;
  for (const language of ["javascript", "typescript", "python"]) {
    const code = language === "python" ? `def sample():
    import js
    return js.self.origin == 'null' and not hasattr(js, 'document') and not hasattr(js, 'localStorage')` : probe;
    const isolated = await sample(language, code, [], true);
    assert.equal(isolated.passed, true, language + " must use the sandbox " + JSON.stringify(isolated));
  }
  assert.deepEqual(requests, [], "A request reached the app outside the isolated worker");
  const chatter = await sample("javascript",
    'function sample() { self.postMessage({type:"fatal",error:"unrelated"}); return 7; }');
  assert.equal(chatter.passed, true, "Only the runtime can send a case result");
  const oversized = await sample("javascript", "function sample(){return 'x'.repeat(100001)}");
  assert.match(oversized.error, /output limit/);
  const aborted = await page.evaluate(async () => {
    const { runSamples } = await import(
      new URL("runner/index.mjs", document.baseURI)
    );
    const controller = new AbortController();
    const problem = {
      entrypoint: "sample",
      cases: [{ input: [], expected: 0 }],
    };
    const pending = runSamples({
      problem,
      language: "javascript",
      code: "function sample(){while(true){}}",
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 100);
    try {
      await pending;
    } catch (error) {
      return error.name;
    }
  });
  assert.equal(aborted, "AbortError");
  assert.equal(
    await page.locator('iframe[sandbox="allow-scripts"]').count(),
    0,
  );
  console.log(
    "Wrong answers, exceptions, termination, isolation, and cleanup passed",
  );
} finally {
  await browser.close();
}
