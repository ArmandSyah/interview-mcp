import { cp, rm } from "node:fs/promises";
import { join } from "node:path";

const guides = [
  ["coding", "0002-peak-signal-window", "sliding-window"],
  ["design", "design-request-admission", "rate-limiter"],
];

export async function publishGuides(root, catalog) {
  // A partial rebuild must remove guides for retired or restricted questions.
  const output = join(root, "guides");
  await rm(output, { recursive: true, force: true });
  const paths = [];
  for (const [kind, id, slug] of guides) {
    if (!catalog[kind].some(q => q.id === id && q.tier === "free")) continue;
    const source = new URL(`./guides/${slug}.html`, import.meta.url);
    await cp(source, join(output, slug, "index.html"));
    paths.push(`guides/${slug}/`);
  }
  if (paths.length) {
    await cp(new URL("./guides/guide.css", import.meta.url), join(output, "guide.css"));
  }
  return paths;
}
