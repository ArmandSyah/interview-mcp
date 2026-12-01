async function initialize() {
  const response = await fetch(
    new URL("./coach-config.json", import.meta.url),
    {
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
    },
  );
  if (!response.ok) return null;
  const config = await response.json();
  if (!config.project) return null;
  const { createHostedSession } = await import("./hosted-session.js");
  return createHostedSession(config);
}

export const hostedAccount = initialize().catch(() => null);
