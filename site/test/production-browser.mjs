// Serve the production files and the Pages security policy without a Cloudflare account.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { chromium } from "playwright";
import { languages } from "../practice/state.mjs";
import { publicOrigin } from "../production/settings.mjs";

const origin = publicOrigin(process.env.IWB_PUBLIC_URL);
const root = resolve("dist-production");
const screenshots = process.env.SITE_QA_OUTPUT;
if (screenshots) await mkdir(screenshots, { recursive: true });
const policy = (await readFile(join(root, "_headers"), "utf8")).match(/Content-Security-Policy: (.+)/)[1];
const types = { ".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css",
  ".json": "application/json", ".html": "text/html", ".mp4": "video/mp4" };
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", event => { if (event.type() === "error") errors.push(event.text()); });
  await page.context().route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const file = resolve(root, "." + url.pathname + (url.pathname.endsWith("/") ? "index.html" : ""));
    if (url.origin !== origin || request.method() !== "GET" || url.pathname.startsWith("/api/") || !file.startsWith(root + sep)) {
      errors.push(request.method() + " " + url.href);
      return route.abort();
    }
    await route.fulfill({ path: file, contentType: types[extname(file)], headers: {
      "Content-Security-Policy": policy, "X-Content-Type-Options": "nosniff",
    } });
  });
  async function check(name) {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
    if (screenshots) await page.screenshot({path: join(screenshots, name + ".png"), animations:"disabled"});
  }
  await page.goto(origin);
  assert.equal(await page.locator("#account-open, #plans, form").count(), 0);
  await check("home");
  await page.getByRole("link", { name: "Watch a demo" }).click();
  await page.waitForURL(origin + "/demos/");
  await check("demos");
  for (const [id, stamp, seconds] of [["coding", "1:07", 67], ["design", "0:38", 38]]) {
    const section = page.locator('section[aria-labelledby="' + id + '"]');
    await section.locator("summary").click();
    await section.getByRole("button", { name: "Pause at " + stamp }).click();
    await page.waitForFunction(({id, seconds}) => {
      const v = document.getElementById(id).parentElement.querySelector("video");
      return v.paused && !v.seeking && Math.abs(v.currentTime - seconds) < 0.1;
    }, {id, seconds});
  }
  for (const [slug, target, ready] of [
    ["sliding-window", "/practice/#0002-peak-signal-window/python", "#editor .monaco-editor"],
    ["rate-limiter", "/practice/design/#design-request-admission", "#stage-answer"],
  ]) {
    await page.goto(origin);
    await page.locator('a[href="./guides/' + slug + '/"]').click();
    await page.waitForURL(origin + "/guides/" + slug + "/");
    await check(slug);
    await page.locator("a.open").click();
    await page.locator(ready).waitFor();
    assert.equal(page.url(), origin + target);
    if (slug === "sliding-window") {
      assert.ok(await page.locator("#run").isDisabled());
      assert.ok(await page.locator("#submit-code").isDisabled());
      assert.match(await page.locator("#runner-note").innerText(), /Online runs are disabled/);
      assert.doesNotMatch(await page.locator("#feedback").innerText(), /Sign in|Run the/);
      await page.locator("#coach-tab").click();
      await page.locator("#hint").click();
      assert.equal(await page.locator(".coach-list li").count(), 1);
      assert.equal(await page.locator("#coach-run").isVisible(), false);
      await page.locator("#results-tab").click();
    }
    await check(slug + "-question");
    if (slug === "sliding-window") {
      for (const [language, [, extension]] of Object.entries(languages)) {
        await page.locator("#language").selectOption(language);
        await page.locator(".filename").filter({hasText:"solution." + extension}).waitFor();
        const feedback = page.locator("#feedback");
        assert.doesNotMatch(await feedback.innerText(), /Sign in|Run the/);
        assert.match(await feedback.innerText(), language === "python" ? /offline Python/ : /Piston server/);
        assert.equal(await feedback.getByRole("link", {name:"Desktop downloads"}).evaluate(link => link.href), origin + "/#downloads");
        for (const selector of ["#run", "#submit-code", "#custom-case form button"])
          assert.ok(await page.locator(selector).isDisabled(), language + " " + selector);
      }
    }
  }
  await page.goto(origin + "/404.html");
  await page.getByRole("link", { name: "coding question" }).click();
  await page.getByLabel("Search questions").waitFor();
  assert.deepEqual(errors, []);
  console.log("Production passed both demo timestamps, both guide links, editor, design, disabled runs and error recovery. No external or API requests.");
} finally {
  await browser.close();
}
