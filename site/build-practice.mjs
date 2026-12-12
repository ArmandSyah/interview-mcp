import { exampleValues } from "./practice/state.mjs";
import { parseExactJSON } from "./practice/runner/exact-json.mjs";
import { anonymousConfig, buildTarget } from "./production/settings.mjs";
import { publishDiscovery } from "./publish-discovery.mjs";
import { publishSamples } from "./publish-samples.mjs";
import { publicDesignAssets, readCatalog } from "../shared/question-plans.mjs";
import { build } from "esbuild";
import { validateConfig } from "./src/config.js";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const catalog = readCatalog();
const source = fileURLToPath(new URL("./practice/", import.meta.url));
const { staging, production, root } = buildTarget();
const output = resolve(root,"practice");
await mkdir(output, { recursive: true });
const config = validateConfig(production ? anonymousConfig : JSON.parse(await readFile(staging ? resolve(root,"config.json") : new URL("./public/config.json", import.meta.url), "utf8")));
const accountConfig = config.hostedCoach === "enabled" || config.hostedExample === "enabled" || config.hostedInterview === "enabled"
  ? {project:config.supabaseUrl, oauthProviders:config.oauthProviders, oauthCallbackUrl:config.oauthCallbackUrl, publicKey:config.publishableKey, signupMode:config.signupMode, interviewEnabled:config.hostedInterview === "enabled", chatEnabled:config.hostedCoach === "enabled", exampleEnabled:config.hostedExample === "enabled"} : {};
await writeFile(join(output,"coach-config.json"), JSON.stringify(accountConfig));
await cp(new URL("./src/hosted-coach.js", import.meta.url), join(output, "hosted-coach.js"));
if (!production) await build({entryPoints:[fileURLToPath(new URL("./src/hosted-session.js", import.meta.url))],
  outfile:join(output,"hosted-session.js"), platform:"browser", format:"esm", bundle:true, minify:true, target:"es2022"});
await build({
  entryPoints: {
    "solution": resolve("../shared/editor/solution.ts"),
    "editor-worker": "monaco-editor/editor/editor.worker.js",
  },
  nodePaths: [resolve("node_modules")],
  loader: { ".ttf": "file" },
  outdir: output, platform: "browser", bundle: true, minify: true, target: "es2022", format: "esm",
});
for (const file of ["monaco-editor/LICENSE", "monaco-editor/ThirdPartyNotices.txt", "dompurify/LICENSE", "dompurify/LICENSE-MPL", "marked/LICENSE.md"]) {
  await cp(join("node_modules", file), join(output, "licenses", file));
}
for (const file of [
  "index.html",
  "practice.css",
  "practice.mjs",
  "preview-import.mjs",
  "pilot.mjs",
  "wording-report.mjs",
  "custom-case.mjs",
  "state.mjs",
  "topics.mjs",
  "resume-entry.mjs",
  "conversation.mjs",
  "hosted-example.mjs",
  "provider-chat.mjs",
  "provider-chat.css",
  "choice.css",
  "question-access.mjs",
]) {
  await cp(join(source, file), join(output, file));
}
await build({entryPoints: [join(source, "coaching-flow.mjs")], outfile: join(output, "coaching-flow.mjs"),
  bundle: true, platform: "browser", format: "esm", target: "es2022"});
await build({entryPoints: [join(source, "coach-turn.mjs")], outfile: join(output, "coach-turn.mjs"),
  bundle: true, platform: "browser", format: "esm", minify: true, target: "es2022"});
await build({entryPoints: [join(source, "work-transfer.mjs")], outfile: join(output, "work-transfer.mjs"),
  bundle: true, platform: "browser", format: "esm", minify: true, target: "es2022"});
// Remove stale assets during a partial rebuild after a tier change.
for (const dir of ["figures", "questions"]) {
  await rm(join(output, dir), {recursive:true, force:true});
  await mkdir(join(output, dir));
}
const figures = JSON.parse(await readFile("../problems/figures/index.json", "utf8"));
for (const question of catalog.coding) {
  const {id, tier} = question;
  if (tier !== "free") continue;
  const file = join("questions", id + ".json");
  const content = await readFile(join(source, file), "utf8");
  const problem = parseExactJSON(content);
  if (problem.id !== id) throw Error("Question ID mismatch for " + id);
  question.exampleValues = problem.cases.map(exampleValues);
  await writeFile(join(output, file), content);
  if (Object.hasOwn(figures, id)) {
    await cp(join("../problems/figures", id + ".svg"), join(output, "figures", id + ".svg"));
  }
}
await writeFile(join(output, "catalog.json"), JSON.stringify(catalog.coding));
await mkdir(join(output, "design"), { recursive: true });
await writeFile(join(output, "design", "briefs.json"), JSON.stringify(catalog.design));
for (const file of ["index.html", "studio.css"]) {
  await cp(join(source, "design", file), join(output, "design", file));
}
await build({entryPoints: [join(source, "design", "studio.mjs")], outfile: join(output, "design", "studio.mjs"),
  plugins: [publicDesignAssets(catalog.design)],
  bundle: true, platform: "browser", format: "esm", target: "es2022"});
await cp(join(source, "online-entry.mjs"), join(output, "online-entry.mjs"));
await cp(new URL("../shared/online-interview/submission.mjs",import.meta.url), join(output,"submission.mjs"));
await cp(new URL("../shared/online-interview/panel.mjs",import.meta.url), join(output,"online-panel.mjs"));
if (config.hostedInterview === "enabled") {
  for (const file of ["index.html", "design/index.html"]) {
    const target = join(output, file);
    const html = await readFile(target, "utf8");
    await writeFile(target, html.replace('id="online-interview" hidden', 'id="online-interview"'));
  }
}
await cp(new URL("../shared/online-interview/panel.css",import.meta.url), join(output,"online-interview.css"));
const runner = join(output, "runner");
await mkdir(runner, { recursive: true });
for (const file of ["index.mjs", "exact-json.mjs", "status.mjs", "consent.mjs"]) {
  await cp(join(source, "runner", file), join(runner, file));
}
await publishSamples(root, catalog, { production });
await publishDiscovery(root, catalog, { staging, publicUrl: production ? process.env.IWB_PUBLIC_URL : undefined });

// Resolve from the old path so bookmarks also work under the GitHub Pages project prefix.
const previewRedirects = production ? [] : [
  ["", "../../practice/"],
  ["practice", "../../../practice/"],
  ["practice/design", "../../../../practice/design/"],
];
for (const [path, target] of previewRedirects) {
  const directory = resolve(root,"previews/friends", path);
  await mkdir(directory, {recursive: true});
  await writeFile(join(directory, "redirect.js"), `let hash = location.hash;
try {
  const decoded = decodeURIComponent(hash);
  if (/^#(?:[0-9]{4}-[a-z0-9-]+(?:[/][a-z]+)?|design-[a-z0-9-]+)$/.test(decoded)) hash = decoded;
} catch { /* A malformed fragment must not prevent the redirect. */ }
location.replace("${target}" + location.search + hash);`);
  await writeFile(join(directory, "index.html"), `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex">
<title>Open Interview Workbench</title>
<a href="${target}">Open Interview Workbench</a>
<script src="./redirect.js"></script></html>`);
}
