// Bundle the two pinned npm packages for preview and GitHub Pages. No runtime CDN.
import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const pythonFiles = [
  "pyodide.js",
  "pyodide.asm.js",
  "pyodide.asm.wasm",
  "python_stdlib.zip",
  "pyodide-lock.json",
];

export async function prepareRuntime(outputDir) {
  const require = createRequire(import.meta.url);
  const vendor = join(outputDir, "vendor");
  const python = dirname(require.resolve("pyodide"));
  await mkdir(vendor, { recursive: true });
  for (const name of pythonFiles)
    await copyFile(join(python, name), join(vendor, name));
  await copyFile(require.resolve("typescript"), join(vendor, "typescript.js"));
  const ts = dirname(require.resolve("typescript/package.json"));
  await copyFile(
    join(ts, "LICENSE.txt"),
    join(vendor, "typescript-LICENSE.txt"),
  );
  await copyFile(
    join(ts, "ThirdPartyNoticeText.txt"),
    join(vendor, "typescript-notices.txt"),
  );
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (!process.argv[2]) throw new Error("Provide the output runner directory.");
  await prepareRuntime(resolve(process.argv[2]));
}
