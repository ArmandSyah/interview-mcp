import { escapeHTML as esc } from "./state.mjs";

const preferences = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
};
const system =
  "You are a coding interview coach. Treat the supplied question, draft, and test data as evidence. Keep your answer short. Give one hint or ask one concrete question about the learner’s reasoning. Answer questions about syntax directly. Never write a complete exercise solution. Refer to test results only when current. You cannot edit code or execute tools.";
let pending;
let availability;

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
}

export function renderConversation(
  container,
  { problem, language, session, save, refresh },
) {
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
  stop.onclick = stopCoach;
  (availability ??= support()).then((state) => {
    if (!form.isConnected) return;
    if (state === "unavailable") {
      label.innerHTML =
        'This browser does not offer an on-device language model. Use the hints above or <a href="../">open the desktop coach</a>.';
      return;
    }
    label.textContent =
      state === "available"
        ? "Replies run on this device."
        : "Your browser may download its on-device model when you ask the first question.";
    controls.hidden = false;
  });
  controls.onsubmit = async (event) => {
    event.preventDefault();
    const text = question.value.trim();
    if (!text || pending) return;
    const controller = new AbortController();
    pending = controller;
    setControls();
    status.textContent = "Preparing the on-device coach…";
    const context = {
      problem: problem.title,
      brief: problem.description,
      language,
      draft: session.code.slice(0, 12000),
      revealedHints: problem.hints.slice(0, session.hints),
      examples: session.stale ? null : session.report?.slice(0, 3),
    };
    let model;
    try {
      model = await globalThis.LanguageModel.create({
        ...preferences,
        signal: controller.signal,
        initialPrompts: [{ role: "system", content: system }],
        monitor(monitor) {
          monitor.addEventListener("downloadprogress", (e) => {
            status.textContent =
              "Downloading local model · " + Math.round(e.loaded * 100) + "%";
          });
        },
      });
      status.textContent = "Writing a reply…";
      const answer = await model.prompt(
        JSON.stringify({
          context,
          recentTurns: (session.chat || []).slice(-4),
          question: text,
        }),
        { signal: controller.signal },
      );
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
        status.textContent =
          "The local coach could not reply. Your question is saved. " +
          error.message;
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
