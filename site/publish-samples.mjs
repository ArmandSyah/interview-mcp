import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Screenshots, recordings and the debrief contain question text outside the catalog.
export async function publishSamples(output, catalog) {
  const free = (kind, id) => catalog[kind].some(q => q.id === id && q.tier === "free");
  const coding = free("coding", "0002-peak-signal-window");
  const design = free("design", "design-link-aliases");
  const screens = design && free("coding", "0001-category-burst-window");
  const visible = {coding, design, screens, sessions: coding || design};

  // A practice-only rebuild must also retire previously published files.
  for (const file of ["coding-workbench.png", "design-workbench.png"]) {
    const target = join(output, file);
    if (screens) await cp(new URL("public/" + file, import.meta.url), target);
    else await rm(target, {force:true});
  }
  const demos = join(output, "demos");
  await rm(demos, {recursive:true, force:true});
  for (const [name, enabled] of [["coding-prediction", coding], ["design-revision", design]]) {
    if (!enabled) continue;
    for (const ext of ["webm", "vtt"]) {
      const file = name + "." + ext;
      await cp(new URL("../docs/media/friends-pilot/" + file, import.meta.url), join(demos, file));
    }
  }
  let home = await readFile(new URL("public/index.html", import.meta.url), "utf8");
  const sample = coding ? await readFile(new URL("sample-debrief.html", import.meta.url), "utf8") : "";
  for (const [name, enabled] of Object.entries(visible)) {
    const block = new RegExp("<!-- " + name + " -->([\\s\\S]*?)<!-- /" + name + " -->", "g");
    home = home.replace(block, enabled ? "$1" : "");
  }
  await writeFile(join(output, "index.html"), home.replace("<!-- sample-debrief -->", sample.trim()));
}
