import { createClient } from "@supabase/supabase-js";
import { validateConfig } from "./config.js";

export function createHostedSession(config) {
  const { supabaseUrl, publishableKey } = validateConfig({
    paymentMode: "sandbox",
    hostedCoach: "enabled",
    supabaseUrl: config.project,
    publishableKey: config.publicKey,
  });
  const client = createClient(supabaseUrl, publishableKey, {
    auth: { flowType: "pkce", detectSessionInUrl: false },
  });
  async function post(action, userId, payload, signal, limit) {
    const { data, error } = await client.auth.getSession();
    if (error || !data.session || data.session.user.id !== userId)
      throw new Error("Sign in again to continue.");
    signal.throwIfAborted();
    const body = JSON.stringify(payload);
    if (new TextEncoder().encode(body).byteLength > limit)
      throw new Error(
        "This message exceeds the size limit. Shorten your question or exclude your draft.",
      );
    const result = await fetch(
      new URL("/functions/v1/" + action, supabaseUrl),
      {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.any([signal, AbortSignal.timeout(50000)]),
        headers: {
          Authorization: "Bearer " + data.session.access_token,
          apikey: publishableKey,
          "Content-Type": "application/json",
        },
        body,
      },
    );
    if (result.status === 401) throw new Error("Sign in again to continue.");
    if (result.status === 403) {
      const failure = await result.json().catch(() => ({}));
      if (failure?.error === "subscription_required")
        throw new Error("Your account needs an active coaching subscription.");
    }
    if (result.status === 429)
      throw new Error("The daily coaching limit has been reached.");
    if (result.status === 404 && action === "coach-turn")
      return Response.json({ state: "missing" });
    if (result.status === 502 && action === "coach-turn")
      return Response.json({ state: "failed" });
    if (!result.ok)
      throw new Error("Hosted coaching is unavailable. Try again later.");
    return result;
  }
  return {
    observeIdentity(listener) {
      let previous;
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        const current = session?.user?.id ?? null;
        if (current === previous) return;
        previous = current;
        listener(current);
      });
      return () => data.subscription.unsubscribe();
    },
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({
        email,
        password,
      });
      if (error)
        throw new Error("Sign-in failed. Check your email and password.");
    },
    async signOut() {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw new Error("Sign-out failed. Try again.");
    },
    exampleEnabled: config.exampleEnabled === true,
    chatEnabled: config.chatEnabled !== false,
    async turn(userId, payload, signal) {
      if (!config.exampleEnabled)
        throw new Error("Hosted example sharing is disabled.");
      return (await post("coach-turn", userId, payload, signal, 4096)).json();
    },
    async reply(userId, payload, signal) {
      const result = await post("coach", userId, payload, signal, 32768);
      const { reply } = await result.json();
      if (typeof reply !== "string" || !reply.trim() || reply.length > 12000)
        throw new Error("The model returned an unusable reply. Try again.");
      return reply;
    },
  };
}
