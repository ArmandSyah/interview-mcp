import { solutionEditor } from "../test/solution-editor.mjs";
import assert from "node:assert/strict";
import { recordDemo } from "./browser-demo.mjs";

await recordDemo(
  {
    name: "coding-example",
    url: process.argv[2] || "http://127.0.0.1:4173/practice/",
    initialCaption: "Choose a question from the library.",
    ready: (app) =>
      app.getByRole("heading", { name: "Question library" }).waitFor(),
  },
  async ({ app, caption, pause, click, poster }) => {
    await pause(3500);
    await caption("Search for Maximum Sum of Consecutive Readings.");
    const search = app.getByRole("searchbox", { name: "Search questions" });
    await click(search);
    await search.pressSequentially("Maximum Sum of Consecutive Readings", { delay: 120 });
    const question = app.getByRole("link", { name: "Maximum Sum of Consecutive Readings" });
    await question.waitFor();
    await pause(3200);
    await click(question);
    const editor = solutionEditor(app);
    await editor.waitFor();
    await caption(
      "The example asks for the largest sum of two consecutive readings.",
    );
    await pause(4800);

    const draft = [
      "def peak_signal_window(signals, size):",
      "    total = sum(signals[:size])",
      "    best = total",
      "    for end in range(size, len(signals) - 1):",
      "        total += signals[end] - signals[end - size]",
      "        best = max(best, total)",
      "    return best",
    ].join("\n");
    await caption("Write a first draft, then run all three examples.");
    await click(app.locator("#editor .view-lines"));
    const lines = draft.split("\n");
    for (const [index] of lines.entries()) {
      await editor.fill(lines.slice(0, index + 1).join("\n"));
      await pause(3600);
    }
    assert.equal(await editor.inputValue(), draft);
    await pause(3300);
    await app
      .getByText(
        "Run the 3 worked examples to compare your output with the expected values.",
      )
      .waitFor();
    const run = app.getByRole("button", { name: "Run examples", exact: true });
    await click(run);
    await pause(5500);
    await click(app.getByRole("button", { name: "Run in isolated VM", exact: true }));
    const wrong = app.getByText("2 of 3 examples passed", { exact: true });
    await wrong.waitFor({ timeout: 75000 });
    const details = app.locator("#feedback .case[open]");
    await details.scrollIntoViewIfNeeded();
    const [inputText, expected, actual] = await details
      .locator("pre")
      .allTextContents();
    assert.deepEqual(JSON.parse(inputText), [[2, -1, 4, 3], 2]);
    assert.equal(expected, "7");
    assert.equal(actual, "3");
    await caption("The draft returned 3. The last two readings add up to 7.");
    await poster();
    await pause(30000);

    await caption("Open the coach for the example that failed.");
    await click(app.getByRole("button", { name: "Discuss failed example" }));
    const prediction = app.getByLabel("Which adjacent pair did your loop inspect last?");
    await prediction.waitFor();
    await pause(5200);
    await caption("Trace the loop. Write down the last pair it inspected.");
    await click(prediction);
    await prediction.pressSequentially("It stopped at -1 and 4.", { delay: 115 });
    await pause(3300);
    await click(app.getByRole("button", { name: "Save prediction" }));
    await app.getByText("It stopped at -1 and 4.", { exact: true }).waitFor();
    await caption("Compare that pair with the final pair in the input.");
    await pause(5200);

    await caption(
      "Include the last reading by removing the extra subtraction.",
    );
    await click(app.locator("#editor .view-lines"));
    await editor.press("ControlOrMeta+Home");
    for (let line = 0; line < 3; line++) await editor.press("ArrowDown");
    await editor.press("End");
    await editor.press("ArrowLeft");
    await editor.press("ArrowLeft");
    for (let i = 0; i < 4; i++) await editor.press("Shift+ArrowLeft");
    await pause(2200);
    await editor.press("Backspace");
    const corrected = draft.replace("len(signals) - 1", "len(signals)");
    assert.equal(await editor.inputValue(), corrected);
    await pause(3200);
    await caption("Run all three examples again.");
    await click(run);
    await pause(5500);
    await click(app.getByRole("button", { name: "Run in isolated VM", exact: true }));
    const passed = app.getByText("3 of 3 examples passed", { exact: true });
    await passed.waitFor({ timeout: 75000 });
    await passed.scrollIntoViewIfNeeded();
    await pause(30000);

    await caption(
      "Return to the library. Open the question to resume your draft.",
    );
    await click(app.locator("#library-link"));
    await question.waitFor();
    await app.getByRole("cell", { name: "Examples passed" }).waitFor();
    await pause(3100);
    await click(question);
    await passed.waitFor();
    assert.equal(await editor.inputValue(), corrected);
    await caption("The browser restored the code and its example result.");
    await pause(5800);
  },
);
