import { allowanceText, runLimitMessage } from "../../shared/online-interview/submission.mjs";
import { createClient } from "@supabase/supabase-js";
import { providerSignIn } from "./provider-sign-in.js";
import { validateConfig } from "./config.js";

export function createHostedSession(config) {
  const settings = validateConfig({
    ...(config.oauthProviders !== undefined && { oauthProviders: config.oauthProviders }),
    ...(config.oauthCallbackUrl !== undefined && { oauthCallbackUrl: config.oauthCallbackUrl }),
    paymentMode: "sandbox",
    hostedCoach: "enabled",
    hostedInterview: config.interviewEnabled ? "enabled" : "disabled",
    supabaseUrl: config.project,
    publishableKey: config.publicKey,
  });
  const { supabaseUrl, publishableKey } = settings;
  const client = createClient(supabaseUrl, publishableKey, {
    auth: { flowType: "pkce", detectSessionInUrl: false },
  });
  const social = providerSignIn(client.auth, settings);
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
    const submit = action === "code-runs" && payload.action === "create";
    const result = await fetch(
      submit ? new URL("/api/code-runs", location.origin) : new URL("/functions/v1/" + action, supabaseUrl),
      {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.any([signal, AbortSignal.timeout(50000)]),
        headers: {
          Authorization: "Bearer " + data.session.access_token,
          ...(!submit && {apikey: publishableKey}),
          "Content-Type": "application/json",
        },
        body,
      },
    );
    const current = await client.auth.getSession();
    if (current.error || current.data.session?.user.id !== userId)
      throw new Error("The account changed. Sign in again before you continue.");
    if (result.status === 401) throw new Error("Sign in again to continue.");
    if (result.status === 403) {
      const failure = await result.json().catch(() => ({}));
      if (action === "code-runs") throw new Error(failure?.error === "subscription_required"
        ? "This question requires Pro." : "Use a confirmed account to run code.");
      if (failure?.error === "subscription_required")
        throw new Error("Your account needs an active coaching subscription.");
    }
    if (result.status === 429)
      throw new Error(action === "code-runs" ? runLimitMessage(result.headers) : "The daily coaching limit has been reached.");
    if (result.status === 404 && action === "coach-turn")
      return Response.json({ state: "missing" });
    if (result.status === 502 && action === "coach-turn")
      return Response.json({ state: "failed" });
    if (action === "coach" && [409, 410, 502].includes(result.status)) {
      const failure = await result.json().catch(() => ({}));
      if (failure?.error === "turn_in_progress")
        throw new Error("The coach is still working. Ask again in a few seconds to check the same reply.");
      if (["turn_expired", "turn_conflict", "provider_unavailable"].includes(failure?.error)) {
        const error = new Error("This reply is unavailable. Asking again will use a new coaching request.");
        error.turnEnded = true;
        throw error;
      }
    }
    if (!result.ok && ["interview-session", "code-runs"].includes(action)) {
      const body = await result.json().catch(() => ({}));
      const err = new Error("Online service ("+result.status+"): "+String(body.error || "Request failed.").slice(0,180));
      err.status=result.status; throw err;
    }
    if (!result.ok)
      throw new Error("Hosted coaching is unavailable. Try again later.");
    return result;
  }
  return {
    ...social,
    interviewEnabled: config.interviewEnabled === true,
    async identity() { return (await client.auth.getSession()).data.session?.user.id ?? null; },
    async allowance(userId, kind, signal) {
      // Only obtain the signed-in account's counters. No code, question or chat leaves the device.
      const response = await post("code-runs", userId, { action: "capabilities" }, signal, 4096);
      return allowanceText((await response.json()).plan, kind);
    },
    async exampleAuthorization() {
      if (!config.interviewEnabled) throw new Error("Online runs are unavailable.");
      const {data, error} = await client.auth.getSession();
      if (error || !data.session) throw new Error("Sign in from Online interview to run code.");
      return {owner:data.session.user.id, token:data.session.access_token};
    },
    async question(category, question) {
      const {data, error} = await client.rpc("iwb_question", {category, question});
      if (error?.code === "42501") throw new Error("This question requires an active Pro plan.");
      if (error) throw new Error("Could not verify your plan. Try again.");
      return data;
    },
    async request(endpoint,userId,payload,signal) {
      if (!config.interviewEnabled || !["interview-session","code-runs"].includes(endpoint)) throw new Error("Online interviews are disabled.");
      return (await post(endpoint,userId,payload,signal,610000)).json();
    },
    observeIdentity(listener) {
      let previous;
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        const current = session?.user?.id ?? null;
        if (current === previous) return;
        previous = current;
        queueMicrotask(() => listener(current));
      });
      return () => data.subscription.unsubscribe();
    },
    ...(config.signupMode === "public" ? {
      async signUp(email, password) {
        const { error } = await client.auth.signUp({ email, password });
        if (error?.code === "email_address_not_authorized" || (error && error.status >= 500))
          throw new Error("Email confirmation is unavailable for this address. You can sign in with an existing confirmed account.");
        if (error) throw new Error(error.status === 429
          ? "Too many account requests. Try again later."
          : "Could not create the account. Check the email address and password, then try again.");
      },
    } : {}),
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({
        email,
        password,
      });
      if (error)
        throw new Error("Sign-in failed. Check your email and password.");
    },
    async signOut() {
      social.cancelBrowserSignIn?.();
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
