import { languages } from "../../practice/state.mjs";

// This binding must point to the Workbench gateway for services/code_judge/examples.py.
// The binding fixes the destination. Only the access token goes to the trusted gateway.
const limit = 150000;
const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const failure = (status) => Response.json({ error: "examples_unavailable" }, {
  status, headers: status === 429 ? { ...headers, "Retry-After": "5" } : headers,
});

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  if (request.method !== "POST") return failure(405);
  if (
    url.protocol !== "https:" ||
    url.pathname !== "/api/examples" ||
    url.search ||
    url.origin !== env.WORKBENCH_ORIGIN ||
    request.headers.get("Origin") !== url.origin ||
    request.headers.get("Sec-Fetch-Site") !== "same-origin"
  )
    return failure(403);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json" || !request.body)
    return failure(415);
  const authorization = request.headers.get("Authorization") ?? "";
  if (!/^Bearer [^,\s]+$/.test(authorization)) return failure(401);
  if (!env.WORKBENCH_EXAMPLES) return failure(503);
  if (Number(request.headers.get("Content-Length")) > limit) return failure(413);
  const buffer = new Uint8Array(limit);
  let size = 0;
  try {
    const reader = request.body.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > limit) {
        await reader.cancel();
        return failure(413);
      }
      buffer.set(value, size);
      size += value.length;
    }
    let payload;
    try {
      payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, size)));
    } catch {
      return failure(422);
    }
    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      Object.keys(payload).some(
        (key) => !["language", "questionId", "code", "customInput"].includes(key),
      ) ||
      typeof payload.language !== "string" ||
      !Object.hasOwn(languages, payload.language) ||
      typeof payload.questionId !== "string" ||
      !/^\d{4}-[a-z0-9-]+$/.test(payload.questionId) ||
      typeof payload.code !== "string" ||
      new TextEncoder().encode(payload.code).length > 100000 ||
      ("customInput" in payload && !Array.isArray(payload.customInput))
    )
      return failure(422);
    // Forward the original bytes. Re-encoding the parsed object would round large integers.
    const response = await env.WORKBENCH_EXAMPLES.fetch("https://workbench.internal/api/examples", {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json", Authorization: authorization },
      body: buffer.subarray(0, size),
      signal: request.signal,
    });
    if (!response.ok)
      return failure([401, 403, 413, 415, 422, 429].includes(response.status) ? response.status : 503);
    if (
      response.status !== 200 ||
      response.headers.get("Content-Type")?.split(";")[0] !== "application/json"
    )
      return failure(503);
    return new Response(response.body, { status: 200, headers });
  } catch {
    return failure(503);
  }
}
