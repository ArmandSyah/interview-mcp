import { fileURLToPath } from "node:url";
import { checkDeployment } from "../check-deployment.mjs";
import { origin } from "./settings.mjs";

export function checkPreview(directory, request = fetch) {
  return checkDeployment(directory, origin, request, { staging: true });
}

if (import.meta.main) {
  const assets = fileURLToPath(new URL("../dist-staging/", import.meta.url));
  console.log("Verified", await checkPreview(assets), "responses at", origin);
}
