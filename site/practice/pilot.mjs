// Keep one voluntary check-in outside the draft and transfer namespaces.
const key = "iw.pilot.v1";
const week = 7 * 24 * 60 * 60 * 1000;

function read() {
  const state = JSON.parse(localStorage.getItem(key));
  return Number.isFinite(state?.start) ? state : null;
}

// The draft key identifies a local question and, for code, its language.
// Never pass answer text, search terms, account details or a run result.
export function notePilot(action, id, language = "", now = Date.now()) {
  try {
    const state = read();
    if (!state || now < state.start || state.action) return;
    const draft = language ? id + "/" + language : id;
    if (action === "open" && state.discoveryMs == null) {
      state.discoveryMs = now - state.start;
      state.firstKind = language ? "Coding" : "System design";
    } else if (action === "edit" && !state.draft) {
      state.draft = draft;
      state.saved = now;
    } else {
      if (state.draft !== draft || now <= state.saved || now > state.saved + week ||
          new Date(now).toDateString() === new Date(state.saved).toDateString()) return;
      if (action === "reopen" && !state.reopened) state.reopened = now;
      else if (state.reopened && now >= state.reopened && (action === "edit" || action === "run")) {
        state.action = action === "run" ? "Ran code" : language ? "Edited code" : "Revised design";
        state.actionAt = now;
      } else return;
    }
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // A failed check-in must never interrupt practice or imply a successful save.
  }
}

function summary(state) {
  const date = value => new Date(value).toLocaleDateString();
  const rows = [];
  if (state.discoveryMs != null) {
    const timing = state.discoveryMs <= 60_000 ? "within 60 seconds" : "over 60 seconds";
    rows.push(`First question opened · ${state.firstKind}, ${timing}`);
  } else rows.push("No question opened yet");
  if (!state.draft) return [...rows, "No edit saved yet"];
  const kind = String(state.draft).includes("/") ? "Coding" : "System design";
  rows.push(`First edit saved · ${kind}, ${date(state.saved)}`);
  const deadline = state.saved + week;
  if (state.reopened) rows.push("Reopened on another day · " + date(state.reopened));
  if (state.action) rows.push(state.action + " · " + date(state.actionAt));
  if (Date.now() < deadline) rows.push("Observation ends " + new Date(deadline).toLocaleString());
  else if (!state.reopened) rows.push("No return recorded within seven days");
  else if (!state.action) rows.push("No further edit or run recorded within seven days");
  return rows;
}

export function showPilot(main) {
  const invited = new URLSearchParams(location.search).get("pilot") === "1";
  let state;
  try { state = read(); } catch { /* Allow a fresh start from an invitation. */ }
  if (!state && !invited) return;
  const panel = document.createElement("details");
  panel.className = "case";
  panel.open = !state;
  main.querySelector(".filters").before(panel);
  panel.innerHTML = '<summary>Volunteer check-in</summary><div role="status"></div><button class="btn" type="button"></button>';
  const status = panel.querySelector("div");
  const button = panel.querySelector("button");
  function render() {
    const lines = state ? summary(state) : [
      "Start the optional timer when you are ready to find a question.",
      "This browser records how long it takes to open a question. It keeps the first edited question ID and language.",
      "It also records when you save, return and edit or run your work. The check-in never copies answers or sends data.",
      "You can delete the check-in here without losing your drafts.",
    ];
    status.replaceChildren(...lines.map(text => {
      const line = document.createElement("p");
      line.textContent = text;
      return line;
    }));
    button.textContent = state ? "Stop and delete check-in" : "Start check-in";
  }
  button.onclick = () => {
    try {
      if (state) {
        localStorage.removeItem(key);
        state = null;
      } else {
        const next = { start: Date.now() };
        localStorage.setItem(key, JSON.stringify(next));
        state = next;
      }
      render();
    } catch {
      status.textContent = "This browser could not update your check-in. You can still practice.";
    }
  };
  render();
}
