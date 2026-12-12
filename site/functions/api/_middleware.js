// Only Cloudflare's public ingress may set the source address. Never trust forwarding headers.
const encoder = new TextEncoder();
const error = (status, message, retry) =>
  Response.json(
    { error: message },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...(retry && { "Retry-After": String(retry) }),
      },
    },
  );

async function networkKey(address, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode("network:" + address),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function onRequest({ request, env, next, data }) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  // Read the two route settings without invoking Supabase or a guest.
  const status =
    request.method === "GET" &&
    url.pathname === "/api/code-runs" &&
    url.search === "?status";
  if (!status && request.method !== "POST")
    return error(405, "method_not_allowed");
  if (
    url.protocol !== "https:" ||
    url.origin !== env.WORKBENCH_ORIGIN ||
    (!status && url.search) ||
    !["/api/examples", "/api/code-runs"].includes(url.pathname) ||
    (origin !== null && origin !== url.origin) ||
    request.headers.has("CF-Worker")
  )
    return error(403, "invalid_origin");
  if (
    !status &&
    !/^Bearer [^,\s]+$/.test(request.headers.get("Authorization") ?? "")
  )
    return error(401, "sign_in_required");
  const source = request.headers.get("CF-Connecting-IP");
  const {
    IWB_GATEWAY_TOKEN: secret,
    IWB_SUPABASE_URL: project,
    IWB_PUBLIC_KEY: publicKey,
  } = env;
  if (
    !source ||
    !/^[a-fA-F0-9:.]{2,45}$/.test(source) ||
    !/^[a-f0-9]{64}$/.test(secret ?? "") ||
    !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(project ?? "") ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicKey ?? "")
  )
    return error(503, "gateway_unavailable");
  const direct = url.pathname === "/api/examples";
  const configured =
    /^[a-f0-9]{64}$/.test(env.IWB_EXAMPLES_TOKEN ?? "") &&
    env.IWB_EXAMPLES_TOKEN !== secret;
  if (status) {
    if (request.headers.get("Sec-Fetch-Site") !== "same-origin")
      return error(403, "invalid_origin");
    return Response.json(
      {
        examples: configured && typeof env.WORKBENCH_EXAMPLES?.fetch === "function",
        submissions: true,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  if (direct && !configured) return error(503, "gateway_unavailable");
  const endpoint = project + "/functions/v1/code-runs";
  const headers = {
    "Content-Type": "application/json",
    apikey: publicKey,
    "X-IWB-Gateway": secret,
  };
  try {
    const result = await fetch(endpoint + "/network", {
      method: "POST",
      redirect: "error",
      headers,
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ addressHash: await networkKey(source, secret) }),
    });
    if (result.status === 429) {
      const wait = Number(result.headers.get("Retry-After"));
      return error(
        429,
        "network_limit",
        Number.isInteger(wait) && wait > 0 && wait <= 60 ? wait : 60,
      );
    }
    if (result.status !== 204) return error(503, "gateway_unavailable");
  } catch {
    return error(503, "gateway_unavailable");
  }
  if (direct) data.exampleToken = env.IWB_EXAMPLES_TOKEN;
  else data.submission = { endpoint, headers };
  return next();
}
