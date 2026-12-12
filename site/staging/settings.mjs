import { validateConfig } from "../src/config.js";

export const branch = "review";
export const project = "interview-workbench-staging";
export const origin = `https://${branch}.${project}.pages.dev`;

export function stagingConfig(published, supplied) {
  const config = supplied ? JSON.parse(supplied) : { paymentMode: "sandbox" };
  const validated = validateConfig(config);
  if (
    validated.accountsReady &&
    ((published.supabaseUrl && validated.supabaseUrl === new URL(published.supabaseUrl).origin) ||
      !validated.supabaseUrl.startsWith("https://") ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey) ||
      config.publishableKey === published.publishableKey)
  )
    throw new Error("Use a separate staging Supabase project and its publishable key.");
  if (config.submissionOrigin && config.submissionOrigin !== origin)
    throw new Error("Use the staging gateway origin.");
  if (config.oauthProviders && config.oauthCallbackUrl !== origin + "/auth-callback.html")
    throw new Error("Use the exact staging callback URL.");
  if (config.billingUrl || config.paddleClientToken)
    throw new Error("Checkout is disabled on this staging site.");
  return config;
}
