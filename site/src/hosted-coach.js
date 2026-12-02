async function readConfig() {
  const response = await fetch(
    new URL("./coach-config.json", import.meta.url),
    {
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
    },
  );
  if (!response.ok) return null;
  return response.json();
}
const settings = readConfig().catch(() => null);
let session;
export async function hostedAccount(feature) {
  const config = await settings;
  if (!config?.project) return null;
  // Older deployments enabled hosted chat by supplying just the public project.
  const enabled = feature === "chatEnabled" ? config.chatEnabled !== false : config[feature] === true;
  if (!enabled) return null;
  session ??= import("./hosted-session.js").then(m => m.createHostedSession(config));
  return session;
}
