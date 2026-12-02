import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const mime = {
  ".html": "text/html",
  ".css": "text/css",
  ".mjs": "text/javascript",
  ".json": "application/json",
};
const server = createServer(async (req, res) => {
  let pathname = new URL(req.url, "http://localhost").pathname;
  if (pathname.endsWith("/")) pathname += "index.html";
  const file = resolve(root, "." + pathname);
  if (!file.startsWith(resolve(root) + sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    res
      .writeHead(200, {
        "Content-Type": mime[extname(file)] || "application/octet-stream",
      })
      .end(await readFile(file));
  } catch {
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 840 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(
    process.env.DESIGN_STUDIO_URL ||
      "http://127.0.0.1:" + server.address().port + "/design/",
  );
  await page.getByRole("heading", { name: "System design studio" }).waitFor();
  const catalog = page.locator(".brief-card");
  const bundled = JSON.parse(await readFile(resolve(root, "design/briefs.json"), "utf8"));
  assert.deepEqual(await catalog.locator("h2").allTextContents(), bundled.map(p => p.title));
  await catalog.first().focus();
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: "Design a URL Shortener" }).waitFor();
  const name = page.getByLabel("Component name");
  for (const label of ["Gateway", "Store"]) {
    await name.fill(label);
    await page.getByRole("button", { name: "Add component" }).click();
  }
  await page.getByLabel("Connection label").fill("reads");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.getByText("Gateway → Store · reads").waitFor();
  await page
    .getByRole("img", { name: "2 components and 1 connection" })
    .waitFor();
  if (process.env.DESIGN_SCREENSHOT)
    await page.screenshot({ path: process.env.DESIGN_SCREENSHOT });
  const notes = page.getByRole("textbox", { name: "Requirements notes" });
  await notes.fill("Owner-only changes");
  await page.getByText("Use ChatGPT or Claude", { exact: true }).click();
  const excerpt = page.getByLabel("Text to copy");
  assert.match(await excerpt.inputValue(), /Design a URL Shortener/);
  assert.doesNotMatch(await excerpt.inputValue(), /Owner-only changes/);
  await page.getByLabel("Include my design notes").check();
  assert.match(await excerpt.inputValue(), /Owner-only changes/);
  await page.getByText("Use ChatGPT or Claude", { exact: true }).click();
  const hint = page.getByRole("button", { name: /Next prompt/ });
  await hint.click();
  await page.getByLabel("Checkpoint name").fill("Baseline");
  await page.getByRole("button", { name: "Save checkpoint" }).click();
  await notes.fill("A revised design");
  await page.reload();
  await notes.waitFor();
  assert.equal(await notes.inputValue(), "A revised design");
  await page.getByRole("button", { name: "Open copy of Baseline" }).click();
  assert.equal(await notes.inputValue(), "Owner-only changes");
  await page.getByText("Start again", { exact: true }).click();
  await page.getByRole("button", { name: "Restart question" }).click();
  assert.equal(await notes.inputValue(), "");
  await page.getByRole("button", { name: "Open copy of Baseline" }).click();
  assert.equal(await notes.inputValue(), "Owner-only changes");
  await page.getByText("Components (2)", { exact: true }).click();
  await page.getByRole("button", { name: "Edit component Store" }).click();
  await name.fill("Alias store");
  await page.getByRole("button", { name: "Save component" }).click();
  await page.getByText("Gateway → Alias store · reads").waitFor();
  await page.getByText("Components (2)", { exact: true }).click();
  await page
    .getByRole("button", { name: "Remove component Alias store" })
    .click();
  await page
    .getByRole("img", { name: "1 component and 0 connections" })
    .waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.getByRole("link", { name: "System design questions" }).click();
  const card = page.getByRole("link", { name: /Design a URL Shortener/ });
  assert.match(await card.innerText(), /Resume design/);
  await page.getByRole("link", { name: /Design a Chronological Feed/ }).click();
  await page.getByRole("heading", { name: "Design a Chronological Feed" }).waitFor();
  assert.equal(await notes.inputValue(), "");
  await page.getByRole("link", { name: "System design questions" }).click();
  await page.getByRole("link", { name: /Design a Ticket Reservation Service/ }).click();
  assert.equal(await page.getByText("Worked design", { exact: true }).count(), 0);
  await page.getByText("Follow-up 1", {exact:true}).click();
  await page.getByText("Follow-up 2", {exact:true}).click();
  await page.getByRole("button", { name: "Add starter diagram" }).click();
  await page.getByRole("img", { name: "4 components and 3 connections" }).waitFor();
  await page.getByLabel("Checkpoint name").fill("Seat hold");
  await page.getByRole("button", { name: "Save checkpoint" }).click();
  await page.getByText("Worked design", { exact: true }).click();
  await page.getByText(/Keep one row per event and seat/).waitFor();
  await page.reload();
  await page.getByText("Worked design", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Public system design catalog, staged follow-ups, worked designs, keyboard entry, graph editing, notes, prompts, snapshots, restart, persistence, and mobile layout passed.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
