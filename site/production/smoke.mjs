import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { verify } from "./deploy.mjs";

export async function smoke(directory, env, request = fetch) {
  const { domain, digest } = verify(directory, env);
  if (env.IWB_VERIFIED_DIGEST && digest !== env.IWB_VERIFIED_DIGEST)
    throw new Error("The local build differs from the verified deployment.");
  const read = (file) => readFileSync(join(directory, file));
  const policy = read("_headers")
    .toString()
    .match(/^\s*Content-Security-Policy: (.+)$/m)?.[1];
  if (!policy) throw new Error("Missing production Content-Security-Policy.");
  const paths = [
    "/",
    "/app.js",
    "/config.json",
    "/practice/",
    "/practice/coach-config.json",
    "/practice/catalog.json",
    "/practice/practice.mjs",
    "/practice/design/",
    "/practice/design/briefs.json",
    "/practice/design/studio.mjs",
    "/robots.txt",
    "/sitemap.xml",
  ];
  // The build omits guides and demos when their questions leave the Free catalog.
  for (const path of ["/demos/", "/guides/sliding-window/", "/guides/rate-limiter/"])
    if (existsSync(join(directory, path, "index.html"))) paths.push(path);
  const missing = "/iwb-missing-page-check";
  paths.push(missing);

  for (const path of paths) {
    const status = path === missing ? 404 : 200;
    const expected = read(
      path === missing ? "404.html" : path.endsWith("/") ? path + "index.html" : path,
    );
    const url = "https://" + domain + path;
    const response = await request(url, {
      method: "GET",
      credentials: "omit",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== status || response.redirected || (response.url && response.url !== url))
      throw new Error(
        path +
          " expected HTTP " +
          status +
          " without a redirect. Received " +
          response.status +
          ".",
      );
    const headers = response.headers;
    for (const [name, value] of [
      ["Content-Security-Policy", policy],
      ["X-Content-Type-Options", "nosniff"],
      ["Referrer-Policy", "no-referrer"],
    ]) {
      if (headers.get(name) !== value)
        throw new Error(path + " has missing or incorrect " + name + ".");
    }
    if (
      path.endsWith("config.json") &&
      !headers.get("Cache-Control")?.toLowerCase().split(/,\s*/).includes("no-store")
    )
      throw new Error(path + " requires Cache-Control no-store.");
    if (
      /\.m?js$/.test(path) &&
      !/^(text|application)\/javascript(?:;|$)/i.test(headers.get("Content-Type"))
    )
      throw new Error(path + " requires a JavaScript Content-Type.");
    if (!expected.equals(Buffer.from(await response.arrayBuffer())))
      throw new Error(path + " does not match the local production build.");
  }
  return { domain, digest, checked: paths.length };
}

if (import.meta.main) {
  const assets = fileURLToPath(new URL("../dist-production/", import.meta.url));
  const { domain, digest, checked } = await smoke(assets, process.env);
  console.log(
    "Verified " + checked + " public responses at " + domain + ". Local build SHA-256 " + digest,
  );
}
