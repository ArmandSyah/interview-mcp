import { exampleAccount } from "./example-fixture.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { solutionEditor } from "./solution-editor.mjs";

const base = process.argv[2] ?? "http://127.0.0.1:4173/practice/";
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const requests = [];
  await exampleAccount(page);
  const id = "0002-peak-signal-window";
  await page.route("**/api/examples", route => {
    assert.equal(route.request().headers().authorization,"Bearer test-session");
    requests.push(route.request().postDataJSON());
    return route.fulfill({status:503});
  });
  const unexpected = [];
  page.on("request", r => {
    if (/wandbox|pyodide|local-worker|\.wasm/.test(r.url())) unexpected.push(r.url());
  });
  for (const language of ["python","javascript","typescript","java","cpp","rust","csharp","go"]) {
    await page.goto(base+"#"+id+"/"+language);
    await page.waitForFunction(lang => document.querySelector("#language")?.value === lang, language);
    const editor = solutionEditor(page);
    const code = "draft for "+language;
    await editor.fill(code);
    const run = page.getByRole("button",{name:"Run examples",exact:true});
    await run.click();
    await page.getByRole("dialog").getByRole("button",{name:"Cancel"}).click();
    assert.equal(requests.length,0);
    await run.click();
    await page.getByRole("button",{name:"Run in isolated VM"}).click();
    await page.getByText(/isolated runner is unavailable/).waitFor();
    assert.deepEqual(requests.splice(0), [{questionId:id,code,language}]);
    assert.equal(await editor.inputValue(), code);
  }
  // Simulate a session change before the SDK sends its identity notification.
  await page.route("**/hosted-coach.js", route => route.fulfill({
    contentType: "application/javascript",
    body: `
      let owner = "alice";
      export const hostedAccount = async () => ({
        identity: async () => owner,
        allowance: async (_id, _kind, signal) => {
          if (window.pauseCheck) await new Promise(resolve => {
            signal.onabort = () => { window.canceled = true; resolve(); };
            window.checking = true;
          });
          return "Hosted runs remaining 4 of 7. The oldest run stops counting on Jan 2.";
        },
        exampleAuthorization: async () => {
          owner = owner === "alice" ? "bob" : "alice";
          return { owner, token: "test-session" };
        },
      });
    `,
  }));
  await page.reload();
  const editor = solutionEditor(page);
  await editor.waitFor();
  const before = await editor.inputValue();
  const dialog = page.getByRole("dialog");
  const approve = dialog.getByRole("button",{name:"Run in isolated VM"});
  const examples = page.getByRole("button",{name:"Run examples", exact:true});
  await page.evaluate(() => { window.pauseCheck = true; });
  await examples.click();
  await page.waitForFunction(() => window.checking);
  assert.ok(await approve.isDisabled());
  await dialog.getByRole("button",{name:"Cancel"}).click();
  await page.waitForFunction(() => window.canceled);
  await page.evaluate(() => { window.pauseCheck = false; });
  for (const custom of [false, true]) {
    if (custom) {
      await page.locator("#custom-case > summary").click();
      await page.getByRole("button",{name:"Run custom input"}).click();
    } else await examples.click();
    await dialog.getByRole("status").filter({hasText:/4 of 7.*Jan 2/}).waitFor();
    await approve.click();
    await page.locator(custom ? "#custom-case" : "#feedback").getByText(/account changed/).waitFor();
    assert.equal(requests.length, 0, "A different account cannot send a confirmed draft.");
    assert.equal(await editor.inputValue(), before);
  }
  assert.deepEqual(unexpected,[]);
  console.log("All eight languages passed the consent and runner outage checks. Cancellation and account changes sent no code.");
} finally { await browser.close(); }
