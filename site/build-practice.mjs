import { build } from "esbuild";
import { validateConfig } from "./src/config.js";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const source = fileURLToPath(new URL("./practice/", import.meta.url));
const staging = process.argv.includes("--staging");
const root = staging ? "dist-staging" : "dist";
const output = resolve(root,"practice");
await mkdir(output, { recursive: true });
const config = validateConfig(JSON.parse(await readFile(staging ? resolve(root,"config.json") : new URL("./public/config.json", import.meta.url), "utf8")));
const accountConfig = config.hostedCoach === "enabled" || config.hostedExample === "enabled" || config.hostedInterview === "enabled"
  ? {project:config.supabaseUrl, oauthProviders:config.oauthProviders, oauthCallbackUrl:config.oauthCallbackUrl, publicKey:config.publishableKey, signupMode:config.signupMode, interviewEnabled:config.hostedInterview === "enabled", chatEnabled:config.hostedCoach === "enabled", exampleEnabled:config.hostedExample === "enabled"} : {};
await writeFile(join(output,"coach-config.json"), JSON.stringify(accountConfig));
await cp(new URL("./src/hosted-coach.js", import.meta.url), join(output, "hosted-coach.js"));
await build({entryPoints:[fileURLToPath(new URL("./src/hosted-session.js", import.meta.url))],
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
  "custom-case.mjs",
  "state.mjs",
  "topics.mjs",
  "resume-entry.mjs",
  "conversation.mjs",
  "hosted-example.mjs",
  "provider-chat.mjs",
  "provider-chat.css",
  "choice.css",
  "catalog.json",
]) {
  await cp(join(source, file), join(output, file));
}
await build({entryPoints: [join(source, "coaching-flow.mjs")], outfile: join(output, "coaching-flow.mjs"),
  bundle: true, platform: "browser", format: "esm", target: "es2022"});
await build({entryPoints: [join(source, "coach-turn.mjs")], outfile: join(output, "coach-turn.mjs"),
  bundle: true, platform: "browser", format: "esm", minify: true, target: "es2022"});
await build({entryPoints: [join(source, "work-transfer.mjs")], outfile: join(output, "work-transfer.mjs"),
  bundle: true, platform: "browser", format: "esm", minify: true, target: "es2022"});
await cp(join(source, "questions"), join(output, "questions"), { recursive: true });
await cp(new URL("../problems/figures/", import.meta.url), join(output, "figures"), {
  recursive: true,
  filter: path => !path.endsWith(".puml") && !path.endsWith(".json"),
});
await mkdir(join(output, "design"), { recursive: true });
for (const file of ["index.html", "studio.css", "briefs.json"]) {
  await cp(join(source, "design", file), join(output, "design", file));
}
await build({entryPoints: [join(source, "design", "studio.mjs")], outfile: join(output, "design", "studio.mjs"),
  bundle: true, platform: "browser", format: "esm", target: "es2022"});
await cp(join(source, "online-entry.mjs"), join(output, "online-entry.mjs"));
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
for (const file of ["index.mjs", "exact-json.mjs"]) {
  await cp(join(source, "runner", file), join(runner, file));
}
await cp("../docs/media/friends-pilot", resolve(root,"demos"), {recursive: true});

// Resolve from the old path so bookmarks also work under the GitHub Pages project prefix.
for (const [path, target] of [
  ["", "../../practice/"],
  ["practice", "../../../practice/"],
  ["practice/design", "../../../../practice/design/"],
]) {
  const directory = resolve(root,"previews/friends", path);
  await mkdir(directory, {recursive: true});
  await writeFile(join(directory, "index.html"), `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex">
<title>Open Interview Workbench</title>
<a href="${target}">Open Interview Workbench</a>
<script>location.replace("${target}" + location.search + location.hash)</script></html>`);
}
