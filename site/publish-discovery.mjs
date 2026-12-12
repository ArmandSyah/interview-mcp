import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { publicOrigin } from "./production/settings.mjs";
import { publishGuides } from "./publish-guides.mjs";

export async function publishDiscovery(root, catalog, { staging = false, publicUrl } = {}) {
  const pages = ["", "practice/", "practice/design/"];
  if (existsSync(join(root, "demos/index.html"))) pages.push("demos/");
  pages.push(...await publishGuides(root, catalog));
  const sitemap = join(root, "sitemap.xml");
  const robots = join(root, "robots.txt");
  await rm(robots, { force: true });
  await rm(sitemap, { force: true });
  const base = publicUrl === undefined ? "https://armandsyah.github.io/interview-mcp/" : publicOrigin(publicUrl) + "/";
  for (const path of pages) {
    const file = join(root, path, "index.html");
    const html = (await readFile(file, "utf8")).replace(/<!-- discovery -->[\s\S]*?<!-- \/discovery -->\n/g, "");
    if (staging) {
      await writeFile(file, html);
      continue;
    }
    const title = html.match(/<title>([^<]+)<\/title>/i)?.[1];
    const description = html.match(/<meta\s+name="description"\s+content="([^"]+)"/i)?.[1];
    if (!title || !description) throw new Error("Missing title or description in " + file);
    const tags = [
      '<!-- discovery -->',
      `<link rel="canonical" href="${base + path}">`,
      `<meta property="og:url" content="${base + path}">`,
      '<meta property="og:type" content="website">',
      `<meta property="og:title" content="${title.replaceAll('"', '&quot;')}">`,
      `<meta property="og:description" content="${description}">`,
    ];
    const design = path === "practice/design/" || path === "demos/" || !path;
    const image = design ? "demos/design-checkpoint.png" : "demos/coding-example.png";
    if (path !== "guides/rate-limiter/" && existsSync(join(root, image))) {
      const alt = design ? "A saved URL shortener design." : "A sliding window coding example.";
      tags.push(`<meta property="og:image" content="${base + image}">`,
        `<meta property="og:image:alt" content="${alt}">`,
        '<meta name="twitter:card" content="summary_large_image">');
    }
    tags.push("<!-- /discovery -->", "");
    await writeFile(file, html.replace("</head>", () => tags.join("\n") + "</head>"));
  }
  if (staging) return;
  const entries = pages.map(path => `  <url><loc>${base + path}</loc></url>`);
  await writeFile(sitemap, ['<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...entries, "</urlset>", ""].join("\n"));
  if (publicUrl) await writeFile(robots, `User-agent: *\nAllow: /\nSitemap: ${base}sitemap.xml\n`);
}
