// Reads, cancellation and history stay on the authenticated Supabase API.
const fail = (status) =>
  Response.json(
    { error: "submission_unavailable" },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    },
  );

export async function onRequest({ request, data }) {
  if (!data?.submission) return fail(503);
  const authorization = request.headers.get("Authorization") ?? "";
  if (!/^Bearer [^,\s]+$/.test(authorization)) return fail(401);
  if (
    request.headers.get("Content-Type")?.split(";")[0] !== "application/json" ||
    !request.body
  )
    return fail(415);
  // The Edge Function also bounds the body and verifies the raw user session.
  const limit = 610000;
  if (Number(request.headers.get("Content-Length")) > limit) return fail(413);
  const body = new Uint8Array(limit);
  let size = 0;
  try {
    const reader = request.body.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > limit) {
        await reader.cancel();
        return fail(413);
      }
      body.set(value, size);
      size += value.length;
    }
    const { endpoint, headers } = data.submission;
    const response = await fetch(endpoint + "/submit", {
      method: "POST",
      redirect: "manual",
      headers: { ...headers, Authorization: authorization },
      body: body.subarray(0, size),
      signal: request.signal,
    });
    if (
      ![200, 202, 400, 401, 403, 404, 409, 413, 415, 422, 429, 503].includes(
        response.status,
      ) ||
      response.headers.get("Content-Type")?.split(";")[0] !== "application/json"
    )
      return fail(503);
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
        ...(response.status === 429 && { "Retry-After": "5" }),
      },
    });
  } catch {
    return fail(503);
  }
}
