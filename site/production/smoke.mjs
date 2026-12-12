import { checkDeployment } from "../check-deployment.mjs";
import { fileURLToPath } from "node:url";
import { verify } from "./deploy.mjs";

export async function smoke(directory, env, request = fetch) {
  const { domain, digest } = verify(directory, env);
  if (env.IWB_VERIFIED_DIGEST && digest !== env.IWB_VERIFIED_DIGEST)
    throw new Error("The local build differs from the verified deployment.");
  const checked = await checkDeployment(directory, "https://" + domain, request);
  return { domain, digest, checked };
}

if (import.meta.main) {
  const assets = fileURLToPath(new URL("../dist-production/", import.meta.url));
  const { domain, digest, checked } = await smoke(assets, process.env);
  console.log(
    "Verified " + checked + " public responses at " + domain + ". Local build SHA-256 " + digest,
  );
}
