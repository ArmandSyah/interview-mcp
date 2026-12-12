import { build } from "esbuild";
import { validateConfig } from "./src/config.js";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const source = fileURLToPath(new URL("./practice/", import.meta.url));
const pilot = process.argv.includes("--pilot");
const output = resolve(pilot ? "dist-pilot/practice" : "dist/practice");
await mkdir(output, { recursive: true });
const config = validateConfig(pilot ? {paymentMode: "sandbox"} : JSON.parse(await readFile(new URL("./public/config.json", import.meta.url), "utf8")));
const accountConfig = config.hostedCoach === "enabled" || config.hostedExample === "enabled" || config.hostedInterview === "enabled"
  ? {project:config.supabaseUrl, publicKey:config.publishableKey, signupMode:config.signupMode, interviewEnabled:config.hostedInterview === "enabled", chatEnabled:config.hostedCoach === "enabled", exampleEnabled:config.hostedExample === "enabled"} : {};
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
for (const file of ["index.mjs", "local.mjs", "local-worker.mjs", "exact-json.mjs"]) {
  await cp(join(source, "runner", file), join(runner, file));
}
await mkdir(join(runner, "licenses"), { recursive: true });
for (const file of [
  "Pyodide-MPL-2.0.txt",
  "Python-LICENSE.txt",
  "stackframe-LICENSE.txt",
]) {
  await cp(
    join(source, "runner/licenses", file),
    join(runner, "licenses", file),
  );
}
const result = spawnSync(
  process.execPath,
  [join(source, "runner/prepare-runtime.mjs"), runner],
  { stdio: "inherit" },
);
if (result.status !== 0) process.exit(result.status ?? 1);

if (pilot) {
  for (const file of ["index.html", "design/index.html"]) {
    const target = join(output, file);
    const html = await readFile(target, "utf8");
    await writeFile(target, html.replace('<html lang="en">', '<html lang="en" data-friends-pilot>')
      .replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="connect-src 'self'; form-action 'none'"><meta name="robots" content="noindex">`)
      .replace(">Desktop app</a>", ">Pilot home</a>"));
  }
  for (const file of ["appearance.js", "appearance.css", "fonts", "styles.css"]) {
    await cp(join("public", file), join(output, "..", file), {recursive: true});
  }
  await cp("../docs/media/friends-pilot", join(output, "..", "demos"), {recursive: true});
  const home = await readFile("pilot.html", "utf8");
  const sample = await readFile("sample-debrief.html", "utf8");
  await writeFile(join(output, "..", "index.html"), home.replace("<!-- sample-debrief -->", sample.trim()));
}
