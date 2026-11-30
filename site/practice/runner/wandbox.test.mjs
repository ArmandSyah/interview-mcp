// Explicit live check. Sends one public exercise with an intentionally incomplete draft per language to Wandbox.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const url = process.argv[2];
if (!url)
  throw new Error(
    "Pass the built practice URL to opt into the live compiler check.",
  );
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
try {
  const page = await browser.newPage();
  await page.goto(url);
  const languages = process.argv.slice(3);
  for (const language of languages.length
    ? languages
    : ["cpp", "java", "go", "csharp", "rust"]) {
    console.log("Checking", language);
    const result = await page.evaluate(async (language) => {
      const { runSamples } = await import(
        new URL("runner/index.mjs", document.baseURI)
      );
      const catalog = await (
        await fetch(new URL("catalog.json", document.baseURI))
      ).json();
      const problem = catalog.find(
        (p) => p.id === "0011-conveyor-permit-route",
      );
      const code = problem.starters[language].replace(
        /^    +(?:throw |panic\(|todo!\().*$/m,
        language === "go"
          ? "    return station_count"
          : "    return station_count;",
      );
      return runSamples({ language, problem, code, allowRemote: true });
    }, language);
    for (const sample of result)
      assert.equal(sample.actual, sample.input[0], JSON.stringify(sample));
    assert.equal(result[0].passed, false, "the stub returns the station count");
    console.log(
      language,
      "compiled once and returned all",
      result.length,
      "public sample results",
    );
  }
} finally {
  await browser.close();
}
