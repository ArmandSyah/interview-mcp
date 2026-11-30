import { cp, mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const source = fileURLToPath(new URL("./practice/", import.meta.url));
const output = resolve("dist/practice");
await mkdir(output, { recursive: true });
for (const file of [
  "index.html",
  "practice.css",
  "practice.mjs",
  "state.mjs",
  "conversation.mjs",
  "catalog.json",
]) {
  await cp(join(source, file), join(output, file));
}
await cp(join(source, "questions"), join(output, "questions"), { recursive: true });
await mkdir(join(output, "design"), { recursive: true });
for (const file of ["index.html", "studio.mjs", "studio.css", "briefs.json"]) {
  await cp(join(source, "design", file), join(output, "design", file));
}
const runner = join(output, "runner");
await mkdir(runner, { recursive: true });
for (const file of ["index.mjs", "local.mjs", "local-worker.mjs"]) {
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
