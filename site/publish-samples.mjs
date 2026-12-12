import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Screenshots, recordings and the debrief contain question text outside the catalog.
export async function publishSamples(output, catalog, {production = false} = {}) {
  const free = (kind, id) => catalog[kind].some(q => q.id === id && q.tier === "free");
  const coding = free("coding", "0002-peak-signal-window");
  const design = free("design", "design-link-aliases");
  const limiter = free("design", "design-request-admission");
  const screens = design && free("coding", "0001-category-burst-window");
  const visible = {static: production, accounts: !production, coding, design, screens, limiter,
    sessions: coding || design, guides: coding || limiter};

  async function template(path) {
    let html = await readFile(new URL(path, import.meta.url), "utf8");
    for (const [name, enabled] of Object.entries(visible)) {
      const block = new RegExp("<!-- " + name + " -->([\\s\\S]*?)<!-- /" + name + " -->", "g");
      html = html.replace(block, enabled ? "$1" : "");
    }
    return html;
  }

  // A practice-only rebuild must also retire previously published files.
  for (const file of ["coding-workbench.png", "design-workbench.png"]) {
    const target = join(output, file);
    if (screens) await cp(new URL("public/" + file, import.meta.url), target);
    else await rm(target, {force:true});
  }
  const demos = join(output, "demos");
  await rm(demos, {recursive:true, force:true});
  for (const [name, short, enabled] of [
    ["coding-example", "coding-prediction", coding],
    ["design-checkpoint", "design-revision", design],
  ]) {
    if (!enabled) continue;
    for (const ext of ["gif", "png", "mp4"]) {
      const file = name + "." + ext;
      const source = ext === "mp4" ? "demos/" : "../docs/media/";
      await cp(new URL(source + file, import.meta.url), join(demos, file));
    }
    // Preserve earlier clip and caption URLs for existing invitations.
    for (const ext of ["webm", "vtt"]) {
      const file = short + "." + ext;
      await cp(new URL("../docs/media/friends-pilot/" + file, import.meta.url), join(demos, file));
    }
  }
  if (visible.sessions) {
    await cp(new URL("demos/timestamps.js", import.meta.url), join(demos, "timestamps.js"));
    await writeFile(join(demos, "index.html"), await template("demos/index.html"));
  }
  const home = await template("public/index.html");
  const sample = coding ? await readFile(new URL("sample-debrief.html", import.meta.url), "utf8") : "";
  await writeFile(join(output, "index.html"), home.replace("<!-- sample-debrief -->", sample.trim()));
}
