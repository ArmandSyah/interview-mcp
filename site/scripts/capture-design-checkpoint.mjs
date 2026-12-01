import assert from "node:assert/strict";
import { recordDemo } from "./browser-demo.mjs";

const note =
  "Read aliases from one database first. A cache can speed up redirects, but it can also serve an old destination after a link changes.";
const checkpoint = "Redirect lookup";

await recordDemo(
  {
    name: "design-checkpoint",
    url: process.argv[2] || "http://127.0.0.1:4173/practice/design/",
    ready: async (app) =>
      app.getByRole("heading", { name: "System design studio" }).waitFor(),
    initialCaption: "Choose a system design question.",
  },
  async ({ app, caption, pause, click, poster }) => {
    const center = (locator) =>
      locator.evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
    const component = app.getByLabel("Component name");
    const diagram = app.locator("#architecture .graph");
    const pair = app.getByRole("img", {
      name: "2 components and 1 connection",
    });
    const tradeoff = app.getByRole("textbox", {
      name: "Decisions and tradeoffs notes",
    });
    const openCheckpoint = app.getByRole("button", {
      name: "Open copy of " + checkpoint,
    });
    const brief = app.getByRole("link", { name: /Design a URL Shortener/ });
    await brief.hover();
    await pause(3800);

    await caption("Read the link creation and redirect requirements.");
    await click(brief);
    await app.getByRole("heading", { name: "Design a URL Shortener" }).waitFor();
    await pause(4900);

    for (const [name, kind, instruction] of [
      [
        "Redirect API",
        "Service",
        "Add the service that receives each redirect request.",
      ],
      [
        "Alias database",
        "Database",
        "Add the database that stores each destination.",
      ],
    ]) {
      await caption(instruction);
      await center(diagram);
      await component.pressSequentially(name, { delay: 65 });
      await app.locator("#component select").selectOption(kind);
      await click(
        app.getByRole("button", { name: "Add component", exact: true }),
      );
      await center(diagram);
      await pause(3800);
    }

    await caption("Connect the service to the database it reads.");
    await app
      .getByLabel("Connection label")
      .pressSequentially("look up alias", { delay: 65 });
    await click(app.getByRole("button", { name: "Connect", exact: true }));
    await pair.waitFor();
    await app
      .getByText("Redirect API → Alias database · look up alias")
      .waitFor();
    await center(diagram);
    await pause(4400);

    await caption("Explain when a cache is worth adding.");
    await center(tradeoff);
    await tradeoff.pressSequentially(note, { delay: 18 });
    assert.equal(await tradeoff.inputValue(), note);
    await pause(4700);

    await caption("Save the diagram and notes as a checkpoint.");
    const name = app.getByRole("textbox", { name: "Checkpoint name" });
    await center(name);
    await name.pressSequentially(checkpoint, { delay: 80 });
    await click(app.getByRole("button", { name: "Save checkpoint" }));
    await openCheckpoint.waitFor();
    await center(app.locator("#history"));
    await pause(4400);

    const saved = await app.locator("body").evaluate((body, label) => {
      const storage = body.ownerDocument.defaultView.localStorage;
      return Object.keys(storage)
        .filter(
          (key) =>
            key.startsWith("iw.design.v1.") && key.includes(".checkpoint."),
        )
        .map((key) => JSON.parse(storage.getItem(key)))
        .find((entry) => entry.label === label);
    }, checkpoint);
    assert.equal(saved?.label, checkpoint);
    assert.deepEqual(
      saved.draft.nodes.map((n) => [n.name, n.kind]),
      [
        ["Redirect API", "Service"],
        ["Alias database", "Database"],
      ],
    );
    assert.deepEqual(
      saved.draft.edges.map(({ from, to, label }) => [from, to, label]),
      [[saved.draft.nodes[0].id, saved.draft.nodes[1].id, "look up alias"]],
    );
    assert.equal(saved.draft.notes.tradeoffs, note);

    await caption("Open the saved checkpoint and check the tradeoff note.");
    await click(app.getByRole("link", { name: "System design questions", exact: true }));
    await app.getByRole("heading", { name: "System design studio" }).waitFor();
    await click(brief);
    await app.getByRole("heading", { name: "Design a URL Shortener" }).waitFor();
    await center(openCheckpoint);
    await click(openCheckpoint);
    await app
      .getByText("Checkpoint opened as a new draft.", { exact: true })
      .waitFor();
    await center(tradeoff);
    assert.equal(await tradeoff.inputValue(), note);
    await pause(4200);

    await caption(
      "The checkpoint restores both components and their connection.",
    );
    await center(diagram);
    await pair.waitFor();
    await app
      .locator(":focus")
      .evaluateAll((nodes) => nodes.forEach((node) => node.blur()));
    await pause(5800);
    await poster();
  },
);
