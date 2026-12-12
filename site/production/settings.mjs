export function publicOrigin(value) {
  const url = typeof value === "string" && URL.parse(value);
  if (!url || url.protocol !== "https:" || url.port ||
      (value !== url.origin && value !== url.origin + "/") ||
      url.hostname.length > 253 ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname) ||
      /\.(?:localhost|local|internal)$/.test(url.hostname)) {
    throw new Error("Set IWB_PUBLIC_URL to a public HTTPS origin such as https://workbench.pages.dev/.");
  }
  return url.origin;
}

export const anonymousConfig = Object.freeze({ paymentMode: "sandbox" });

export function buildTarget() {
  const staging = process.argv.includes("--staging");
  const production = process.argv.includes("--production");
  if (staging && production) throw new Error("Choose either staging or production.");
  if (production) publicOrigin(process.env.IWB_PUBLIC_URL);
  return { staging, production, root: production ? "dist-production" : staging ? "dist-staging" : "dist" };
}
