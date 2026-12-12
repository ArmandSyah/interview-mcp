import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export async function checkDeployment(directory, origin, request, { staging = false } = {}) {
  const read = (file) => readFileSync(join(directory, file));
  const policy = read("_headers")
    .toString()
    .match(/^\s*Content-Security-Policy: (.+)$/m)?.[1];
  if (!policy) throw new Error("Missing Content-Security-Policy.");
  const paths = [
    "/",
    "/app.js",
    "/config.json",
    "/practice/",
    "/practice/coach-config.json",
    "/practice/catalog.json",
    "/practice/practice.mjs",
    "/practice/solution.js",
    "/practice/editor-worker.js",
    "/practice/online-panel.mjs",
    "/practice/design/",
    "/practice/design/briefs.json",
    "/practice/design/studio.mjs",
    ...(staging ? ["/auth-callback", "/auth-callback.js"] : ["/robots.txt", "/sitemap.xml"]),
  ];
  // The build omits guides and demos when their questions leave the Free catalog.
  for (const path of ["/demos/", "/guides/sliding-window/", "/guides/rate-limiter/"])
    if (existsSync(join(directory, path, "index.html"))) paths.push(path);
  const missing = "/iwb-missing-page-check";
  paths.push(missing);

  if (staging) {
    for (const file of readdirSync(join(directory, "practice/questions"))) {
      if (/^[0-9]{4}-[a-z0-9-]+\.json$/.test(file)) paths.push("/practice/questions/" + file);
    }
    paths.push("/practice/wording-report.mjs");
  }

  async function check(path) {
    const status = path === missing ? 404 : 200;
    const expected = read(
      path === missing ? "404.html" :
        path === "/auth-callback" ? "auth-callback.html" :
        path.endsWith("/") ? path + "index.html" : path,
    );
    const url = origin + path;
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
    if (staging && headers.get("X-Robots-Tag") !== "noindex, nofollow")
      throw new Error(path + " has missing or incorrect X-Robots-Tag.");
    for (const [name, value] of [
      ["Content-Security-Policy", policy],
      ["X-Content-Type-Options", "nosniff"],
      ["Referrer-Policy", "no-referrer"],
    ]) {
      if (headers.get(name) !== value)
        throw new Error(path + " has missing or incorrect " + name + ".");
    }
    if (
      (path.endsWith("config.json") || path === "/auth-callback") &&
      !headers.get("Cache-Control")?.toLowerCase().split(/,\s*/).includes("no-store")
    )
      throw new Error(path + " requires Cache-Control no-store.");
    if (
      /\.m?js$/.test(path) &&
      !/^(text|application)\/javascript(?:;|$)/i.test(headers.get("Content-Type"))
    )
      throw new Error(path + " requires a JavaScript Content-Type.");
    if (!expected.equals(Buffer.from(await response.arrayBuffer())))
      throw new Error(path + " does not match the local " + (staging ? "staging" : "production") + " build.");
  }
  // Limit simultaneous requests when checking the complete preview catalog.
  const pending = paths.values();
  async function checkNext() {
    for (const path of pending) await check(path);
  }
  await Promise.all(Array.from({ length: staging ? 4 : 1 }, checkNext));
  return paths.length;
}
