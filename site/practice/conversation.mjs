import { coachingStep, coachGuidance } from "./coaching-flow.mjs";
import { escapeHTML as esc } from "./state.mjs";

const preferences = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
};
let pending;
let availability;
let unsubscribe;
let stopLogin;
let identity;

async function support() {
  if (!("LanguageModel" in globalThis)) return "unavailable";
  try {
    return await globalThis.LanguageModel.availability(preferences);
  } catch {
    return "unavailable";
  }
}

export function stopCoach() {
  pending?.abort();
  pending = null;
  stopLogin?.();
  stopLogin = null;
  unsubscribe?.();
  unsubscribe = null;
}

export function renderConversation(
  container,
  { problem, language, session, save, refresh },
) {
  stopLogin?.();
  stopLogin = null;
  unsubscribe?.();
  unsubscribe = null;
  const form = document.createElement("section");
  form.className = "conversation";
  form.innerHTML = `<h2>Ask a follow-up</h2><div class="transcript">${(session.chat || []).map((turn) => `<div><strong>${turn.role === "user" ? "You" : "Coach"}</strong><p>${esc(turn.content)}</p></div>`).join("")}</div>
    <p class="meta availability">Checking this browser’s on-device model…</p>
    <form hidden><label for="coach-question">Your question</label><textarea id="coach-question" rows="2" maxlength="1500" placeholder="Ask about your approach or a failed example"></textarea>
    <div class="actions"><button class="btn primary" type="submit">Ask coach</button><button class="btn stop" type="button" hidden>Stop response</button></div></form>
    <p role="status" class="model-status"></p>`;
  container.append(form);
  const label = form.querySelector(".availability"),
    status = form.querySelector(".model-status");
  const controls = form.querySelector("form"),
    question = form.querySelector("textarea"),
    submit = controls.querySelector("[type=submit]"),
    stop = controls.querySelector(".stop");
  question.value = session.question || "";
  question.oninput = () => {
    session.question = question.value;
    save();
  };
  const setControls = () => {
    submit.disabled = !!pending;
    stop.hidden = !pending;
  };
  setControls();
  stop.onclick = () => pending?.abort();
  let hosted;
  const hostedAccount = import("./hosted-coach.js")
    .then(module => module.hostedAccount("chatEnabled"))
    .catch(() => null);
  Promise.all([(availability ??= support()), hostedAccount]).then(
    ([state, account]) => {
      if (!form.isConnected) return;
      const updateAccount = (userId) => {
        if (identity !== undefined && identity !== userId) {
          pending?.abort();
          pending = null;
          setControls();
        }
        identity = userId;
        if (!form.isConnected) return;
        hosted = userId && account.chatEnabled !== false ? account : null;
        form.querySelector(".coach-account")?.remove();
        status.textContent = "";
        controls.hidden = !hosted && state === "unavailable";
        if (hosted) {
          label.textContent =
            "Signed in. When you ask, the hosted coach checks your subscription and receives this question and recent chat.";
        } else if (state === "unavailable") {
          label.innerHTML =
            'This browser does not offer an on-device language model. Use the hints above or <a href="../">open the desktop coach</a>.';
        } else {
          label.textContent =
            state === "available"
              ? "Replies run on this device."
              : "Your browser may download its on-device model when you ask the first question.";
        }
        if (!account) return;
        const accountControls = document.createElement("details");
        accountControls.className = "coach-account";
        if (userId) {
          accountControls.innerHTML =
            '<summary>Coaching account</summary><label><input type="checkbox" class="send-draft"> Include my code draft</label><button class="btn" type="button">Sign out</button>';
          if (!hosted) accountControls.querySelector("label").remove();
          accountControls.querySelector("button").onclick = async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            pending?.abort();
            try {
              await account.signOut();
            } catch (error) {
              status.textContent = error.message;
              button.disabled = false;
            }
          };
        } else {
          accountControls.innerHTML =
            '<summary>Sign in for hosted coaching</summary><form><label>Email<input type="email" name="email" autocomplete="username" required></label><label>Password<input type="password" name="password" autocomplete="current-password" required></label><button class="btn" type="submit">Sign in</button></form>';
          const login = accountControls.querySelector("form");
          login.onsubmit = async (event) => {
            event.preventDefault();
            const button = login.querySelector("button");
            button.disabled = true;
            try {
              await account.signIn(
                login.elements.email.value,
                login.elements.password.value,
              );
            } catch (error) {
              status.textContent = error.message;
              button.disabled = false;
            }
          };
        }
        let login;
        accountControls.addEventListener("toggle", () => {
          if (!accountControls.open) login?.abort();
        });
        stopLogin = () => login?.abort();
        for (const provider of account.providers || []) {
          const button = document.createElement("button");
          button.className = "btn";
          button.type = "button";
          const name = provider === "github" ? "GitHub" : "Google";
          const label = (userId ? "Link " : "Continue with ") + name;
          button.textContent = label;
          button.onclick = async () => {
            if (login) {
              login.abort();
              return;
            }
            login = new AbortController();
            button.textContent = "Cancel sign-in";
            try {
              await account.browserSignIn(provider, userId, login.signal);
              if (userId && accountControls.isConnected)
                status.textContent = name + " is linked to your account.";
            } catch (error) {
              if (accountControls.isConnected) status.textContent = error.message;
            } finally {
              login = null;
              button.textContent = label;
            }
          };
          accountControls.append(button);
        }
        form.insertBefore(accountControls, controls);
      };
      if (account) unsubscribe = account.observeIdentity(updateAccount);
      else updateAccount(null);
    },
  );
  controls.onsubmit = async (event) => {
    event.preventDefault();
    const text = question.value.trim();
    if (!text || text.length > 1500 || pending || controls.hidden) return;
    const controller = new AbortController();
    pending = controller;
    setControls();
    status.textContent = hosted
      ? "Asking the hosted coach…"
      : "Preparing the on-device coach…";
    const step = coachingStep(problem, language, session);
    const context = {
      problem: problem.title,
      brief: problem.description,
      language,
      draft: session.code.slice(0, 12000),
      revealedHints: problem.hints.slice(0, session.hints),
      nextCoachingStep: coachGuidance(step),
      examples: "row" in step ? [step.row] : null,
    };
    const account = hosted;
    const userId = identity;
    const includeDraft = account && form.querySelector(".send-draft").checked;
    let model;
    try {
      const { codingPrompt, runCoachTurn } = await import("./coach-turn.mjs");
      const { text: answer } = await runCoachTurn({
        step,
        messages: [{ role: "user", text }],
        signal: controller.signal,
        complete: async (messages) => {
          const reply = await replyWithModel(messages.at(-1).text);
          return { text: reply, calls: [] };
        },
      });
      async function replyWithModel(message) {
        if (account) {
          return account.reply(
            userId,
            {
              question: `${problem.title}\n${problem.description}`.slice(0, 5000),
              ...(includeDraft ? { draft: context.draft.slice(0, 8000) } : {}),
              messages: [
                ...(session.chat || []).slice(-3).map((turn) => ({
                  role: turn.role,
                  content: turn.content.slice(0, 1500),
                })),
                { role: "user", content: message },
              ],
            },
            controller.signal,
          );
        } else {
          model = await globalThis.LanguageModel.create({
            ...preferences,
            signal: controller.signal,
            initialPrompts: [{ role: "system", content: codingPrompt }],
            monitor(monitor) {
              monitor.addEventListener("downloadprogress", (e) => {
                status.textContent =
                  "Downloading local model · " + Math.round(e.loaded * 100) + "%";
              });
            },
          });
          status.textContent = "Writing a reply…";
          return model.prompt(
            JSON.stringify({
              context,
              recentTurns: (session.chat || []).slice(-4),
              question: message,
            }),
            { signal: controller.signal },
          );
        }
      }
      if (controller.signal.aborted) return;
      session.chat = [
        ...(session.chat || []),
        { role: "user", content: text },
        { role: "assistant", content: String(answer).slice(0, 8000) },
      ].slice(-12);
      if (session.question.trim() === text) session.question = "";
      save();
    } catch (error) {
      if (!controller.signal.aborted)
        status.textContent = "Your question is saved. " + error.message;
      else status.textContent = "Response stopped. Your question is saved.";
      return;
    } finally {
      model?.destroy();
      if (pending === controller) pending = null;
      setControls();
    }
    refresh();
  };
}
