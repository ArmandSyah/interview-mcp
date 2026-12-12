import { notePilot, showPilot } from "../pilot.mjs";
import { mountWordingReport } from "../wording-report.mjs";
import { loadProQuestion, showSavedWork } from "../question-access.mjs";
import { offerPreviewImport } from "../preview-import.mjs";
import { rememberPractice } from "../state.mjs";
import { mountProviderChat } from "../provider-chat.mjs";
import { designStep, guidedStages } from "../../../shared/design/guided.mjs";
const main = document.querySelector("#main");
const notice = document.querySelector("#notice");
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const keyPrefix = "iw.design.v1.";
const kinds = [
  "Client",
  "Service",
  "Database",
  "Queue",
  "Cache",
  "External system",
];
const fresh = () => ({ nodes: [], edges: [], notes: {}, hints: 0 });
let briefs,
  brief,
  draft,
  timer,
  storageFailed = false;
const records = new Map();

function announce(text) {
  clearTimeout(timer);
  notice.textContent = storageFailed
    ? text + " This tab holds your work. Browser storage is unavailable."
    : text;
  timer = setTimeout(() => (notice.textContent = ""), 4800);
}
function loadRecords() {
  try {
    for (let n = 0; n < localStorage.length; n++) {
      const key = localStorage.key(n);
      if (key?.startsWith(keyPrefix)) {
        try {
          records.set(key, JSON.parse(localStorage.getItem(key)));
        } catch {
          /* Ignore damaged records. */
        }
      }
    }
  } catch {
    storageFailed = true;
  }
}
function write(key, value) {
  records.set(key, structuredClone(value));
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    storageFailed = true;
    const status = document.querySelector("#storage-note");
    if (status)
      status.textContent =
        "This tab holds your draft. Browser storage is unavailable.";
    announce("The browser could not save this change.");
  }
}
function rememberDesign() {
  const stage = guidedStages(brief)[draft.guide?.index ?? 0];
  const action = draft.workspace === "studio" ? "Open studio" : draft.guide?.finished ? "Review interview" : stage?.title || "Continue design";
  rememberPractice({kind: "design", id: brief.id, title: brief.title, action});
}
function save(edited = false) {
  rememberDesign();
  if (write(keyPrefix + brief.id, draft) && edited) notePilot("edit", brief.id);
}
function history() {
  const prefix = keyPrefix + brief.id + ".checkpoint.";
  return Array.from(records.entries())
    .filter(([key]) => key.startsWith(prefix))
    .map(([, v]) => v)
    .sort((a, b) => b.time - a.time);
}
function checkpoint(label) {
  const id = crypto.randomUUID();
  write(keyPrefix + brief.id + ".checkpoint." + id, {
    id,
    label,
    time: Date.now(),
    draft: structuredClone(draft),
  });
}
function preserveCurrent(label) {
  const current = JSON.stringify(draft);
  if (
    current !== JSON.stringify(fresh()) &&
    !history().some((h) => JSON.stringify(h.draft) === current)
  )
    checkpoint(label);
}
const list = (values) =>
  "<ul>" + values.map((v) => "<li>" + esc(v) + "</li>").join("") + "</ul>";
const options = (nodes) =>
  nodes
    .map(
      (n) => '<option value="' + esc(n.id) + '">' + esc(n.name) + "</option>",
    )
    .join("");
let librarySearch = "";
function matchingQuestions() {
  const normalize = (value) => value.toLowerCase().trim().replace(/[\s_-]+/g, " ");
  const query = normalize(librarySearch);
  return briefs.filter((item) =>
    normalize([item.title, item.id, ...item.tags].join(" ")).includes(query),
  );
}
function cards(questions) {
  return questions
    .map(
      (p) =>
        '<a class="panel brief-card" href="#' +
        esc(p.id) +
        '"><p class="meta"><span class="difficulty">' +
        esc(p.difficulty) +
        "</span> · " +
        p.time_budget_minutes +
        " min</p><h2>" +
        esc(p.title) + (p.tier === "pro" ? " · Pro" : "") +
        '</h2><p class="topics">' +
        p.tags.map(esc).join(" · ") +
        '</p><span class="open">' +
        (records.has(keyPrefix + p.id) ? "Resume design" : "Open question") +
        " →</span></a>",
    )
    .join("");
}
function library() {
  const matches = matchingQuestions();
  return '<section class="library"><div class="library-head"><div><h1>System design studio</h1><p>Choose a question. Draw your architecture and explain your decisions.</p><button class="linkbtn" id="transfer-work">Transfer saved work</button></div></div>' +
    '<div class="filters"><label>Search system design questions<input id="design-search" type="search" placeholder="Title or topic" value="' + esc(librarySearch) + '"></label></div>' +
    '<p id="design-count" role="status">' + matchCount(matches) + '</p><div class="briefs">' + cards(matches) + '</div></section>';
}
function matchCount(matches) {
  if (!matches.length) return "No matching questions.";
  return librarySearch.trim() ? matches.length + " of " + briefs.length + " questions" : briefs.length + " questions";
}
function diagram() {
  const nodes = draft.nodes;
  if (!nodes.length) return "<p>Add a component to start your diagram.</p>";
  const columns = Math.min(3, nodes.length),
    width = columns * 180,
    height = Math.ceil(nodes.length / columns) * 108;
  const points = new Map(
    nodes.map((n, i) => [
      n.id,
      { x: (i % columns) * 180 + 90, y: Math.floor(i / columns) * 108 + 54 },
    ]),
  );
  const lines = draft.edges
    .map((edge) => {
      const a = points.get(edge.from),
        b = points.get(edge.to);
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const t = Math.min(
        dx ? 66 / Math.abs(dx) : Infinity,
        dy ? 24 / Math.abs(dy) : Infinity,
      );
      return (
        '<line x1="' +
        (a.x + dx * t) +
        '" y1="' +
        (a.y + dy * t) +
        '" x2="' +
        (b.x - dx * t) +
        '" y2="' +
        (b.y - dy * t) +
        '" stroke="var(--link)" stroke-width="2" marker-end="url(#arrow)"/>'
      );
    })
    .join("");
  const boxes = nodes
    .map((n) => {
      const { x, y } = points.get(n.id);
      return (
        "<g><title>" +
        esc(n.name) +
        '</title><rect x="' +
        (x - 65) +
        '" y="' +
        (y - 23) +
        '" width="130" height="46" rx="6" fill="var(--control)" stroke="var(--outline)"/><text x="' +
        x +
        '" y="' +
        (y - 1) +
        '" text-anchor="middle" class="node-label">' +
        esc(n.name.length > 15 ? n.name.slice(0, 14) + "…" : n.name) +
        '</text><text x="' +
        x +
        '" y="' +
        (y + 15) +
        '" text-anchor="middle" class="node-type">' +
        esc(n.kind) +
        "</text></g>"
      );
    })
    .join("");
  return (
    '<svg viewBox="0 0 ' +
    width +
    " " +
    height +
    '" style="max-width:' +
    width +
    'px" role="img" aria-label="' +
    nodes.length +
    (nodes.length === 1 ? " component and " : " components and ") +
    draft.edges.length +
    (draft.edges.length === 1 ? " connection" : " connections") +
    '"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="var(--link)"/></marker></defs>' +
    lines +
    boxes +
    "</svg>"
  );
}
function architecture() {
  const names = new Map(draft.nodes.map((n) => [n.id, n.name]));
  return (
    '<h2>Architecture diagram</h2><div class="graph">' +
    diagram() +
     '</div>' +
    (brief.starter_diagram && !draft.nodes.length ? '<button class="btn" id="starter">Add starter diagram</button>' : '') +
    '<form id="component"><label class="grow">Component name<input name="name" required maxlength="80" placeholder="e.g. API gateway"></label><label>Type<select name="kind">' +
    kinds.map((k) => "<option>" + k + "</option>").join("") +
    '</select></label><button class="btn" type="submit">Add component</button><button type="button" class="linkbtn" id="cancel-edit" hidden>Cancel edit</button></form>' +
    (draft.nodes.length
      ? "<details><summary>Components (" +
        draft.nodes.length +
        ')</summary><ul class="edit-list">' +
        draft.nodes
          .map(
            (n) =>
              "<li><span>" +
              esc(n.name) +
              " · " +
              esc(n.kind) +
              '</span><span class="actions"><button class="linkbtn" data-edit-node="' +
              esc(n.id) +
              '" aria-label="Edit component ' +
              esc(n.name) +
              '">Edit</button><button class="linkbtn" data-remove-node="' +
              esc(n.id) +
              '" aria-label="Remove component ' +
              esc(n.name) +
              '">Remove</button></span></li>',
          )
          .join("") +
        "</ul></details>"
      : "") +
    (draft.nodes.length > 1
      ? "<details open><summary>Connections (" +
        draft.edges.length +
        ')</summary><form id="connection"><label>From<select name="from">' +
        options(draft.nodes) +
        '</select></label><label>To<select name="to">' +
        options([...draft.nodes.slice(1), draft.nodes[0]]) +
        '</select></label><label class="grow">Connection label<input name="label" maxlength="100" placeholder="e.g. forwards request"></label><button class="btn">Connect</button></form><ul class="edit-list">' +
        draft.edges
          .map(
            (e) =>
              "<li><span>" +
              esc(names.get(e.from)) +
              " → " +
              esc(names.get(e.to)) +
              (e.label ? " · " + esc(e.label) : "") +
              '</span><button class="linkbtn" data-remove-edge="' +
              esc(e.id) +
              '" aria-label="Remove connection from ' +
              esc(names.get(e.from)) +
              " to " +
              esc(names.get(e.to)) +
              '">Remove</button></li>',
          )
          .join("") +
        "</ul></details>"
      : "")
  );
}
function prompts() {
  return (
    "<h2>Practice prompts</h2>" +
    (draft.hints
      ? list(brief.hints.slice(0, draft.hints))
      : '<p class="meta">Reveal a prompt when you need a direction.</p>') +
    '<button class="btn" id="hint" ' +
    (draft.hints >= brief.hints.length ? "disabled" : "") +
    ">Next prompt (" +
    draft.hints +
    "/" +
    brief.hints.length +
    ")</button>"
  );
}
function saved() {
  const snapshots = history();
  return (
    '<h2>Checkpoints</h2><p class="meta">Save a copy of your diagram, notes, and revealed prompts.</p><form id="checkpoint" class="check-row"><label class="grow">Checkpoint name<input name="label" maxlength="120" placeholder="e.g. First design"></label><button class="btn primary">Save checkpoint</button></form>' +
    (brief.worked_design?.length && snapshots.some(s => s.draft.nodes.length || Object.values(s.draft.notes).some(note => note.trim()))
      ? '<details><summary>Worked design</summary>' + brief.worked_design.map(p => '<p>' + esc(p) + '</p>').join('') + '</details>'
      : brief.worked_design?.length ? '<p>Save a checkpoint with your diagram or notes to see a worked design.</p>' : '') +
    (snapshots.length
      ? '<ul class="edit-list">' +
        snapshots
          .map(
            (s) =>
              "<li><span><strong>" +
              esc(s.label) +
              "</strong><br><small>" +
              esc(new Date(s.time).toLocaleString()) +
              '</small></span><button class="btn" data-open="' +
              esc(s.id) +
              '" aria-label="Open copy of ' +
              esc(s.label) +
              '">Open copy</button></li>',
          )
          .join("") +
        "</ul>"
      : "") +
    '<details><summary>Start again</summary><p class="meta">Restart with an empty draft. Your current work stays available as a checkpoint.</p><button id="restart" class="btn">Restart question</button></details>'
  );
}
function freeformWorkspace() {
  const p = brief;
  return (
    '<section class="practice"><p class="trail"><a href="#library">System design questions</a> / ' +
    esc(p.title) +
    '</p><button class="btn guide-switch" id="guided-view">Guided interview</button><div class="split"><article class="panel brief"><span class="time">' +
    esc(p.difficulty) +
    " · " +
    p.time_budget_minutes +
    " minutes</span><h1>" +
    esc(p.title) +
    "</h1>" +
    p.brief_md.split(/\n\s*\n/).map((paragraph) => "<p>" + esc(paragraph) + "</p>").join("") +
    "<h2>Requirements</h2>" +
    list(p.requirements) +
    "<h2>Constraints</h2>" +
    list(p.constraints) +
    (p.starter_diagram ?
      '<details><summary>Follow-up 1</summary><p>' + esc(p.scenarios[0]) +
      '</p><details><summary>Follow-up 2</summary><p>' + esc(p.scenarios[1]) + '</p></details></details>' :
      "<h2>Scenarios</h2>" + list(p.scenarios)) +
    '</article><div class="studio"><section class="panel" id="architecture">' +
    architecture() +
    '</section><section class="panel" id="prompts">' +
    prompts() +
    '</section><section class="panel"><h2>Design notes</h2><p id="storage-note" class="meta">' +
    (storageFailed
      ? "This tab holds your draft. Browser storage is unavailable."
      : "Your draft saves in this browser as you work.") +
    "</p>" +
    p.rubric
      .map(
        (r) =>
          '<label><span class="criterion">' +
          esc(r.title) +
          "</span><span>" +
          esc(r.prompt) +
          '</span><textarea aria-label="' +
          esc(r.title) +
          ' notes" data-note="' +
          esc(r.key) +
          '">' +
          esc(draft.notes[r.key] || "") +
          "</textarea></label>",
      )
      .join("") +
    '</section><div id="provider-chat"></div><section class="panel" id="history">' +
    saved() +
    "</section></div></div></section>"
  );
}
const stageNotes = ["requirements", "data", "api", "request_path", "capacity", "tradeoffs"];
function guideState() {
  return draft.guide ??= { index: 0, checks: {} };
}
function guideAnswer(index) {
  return draft.notes[stageNotes[index]] ?? "";
}
function graphRevision() {
  return JSON.stringify([draft.nodes, draft.edges]);
}
function reviewed(stage, index) {
  const check = guideState().checks[stage.key];
  return !!check && check.revision === brief.revision && check.answer === guideAnswer(index) &&
    (index !== 3 || check.graph === graphRevision());
}
function guideFeedback(stage, index) {
  const check = guideState().checks[stage.key];
  if (check && check.revision !== brief.revision) return '<p class="meta">The question changed. Review your saved answer against this version.</p>';
  const feedback = check && reviewed(stage, index)
    ? check.feedback ?? designStep(brief, stage, check.answer).feedback : null;
  return !check ? "" : reviewed(stage, index)
    ? `<section class="guide-feedback" aria-labelledby="feedback-title">
         <h3 id="feedback-title" tabindex="-1">Self-check</h3>
         <p>${esc(feedback?.observation ?? stage.check)}</p><p>${esc(feedback?.question ?? stage.reference)}</p>
         <button class="linkbtn" id="revise-answer">Revise answer</button>
       </section>`
    : '<p class="meta">Your answer changed. Compare this version when you are ready.</p>';
}

function syncGuideFeedback() {
  if (!document.getElementById("stage-feedback")) return;
  const index = guideState().index;
  const stage = guidedStages(brief)[index];
  const feedback = guideFeedback(stage, index);
  const panel = document.getElementById("stage-feedback");
  if (panel.innerHTML !== feedback) panel.innerHTML = feedback;
  const outline = main.querySelector('[aria-current="step"]');
  const current = reviewed(stage, index);
  const badge = outline.querySelector("small");
  if (current && !badge) outline.insertAdjacentHTML("beforeend", " <small>Compared</small>");
  if (!current) badge?.remove();
}
function predictionControls(stage) {
  const test = stage.prediction;
  if (!test) return "";
  const response = guideState().prediction;
  const choice = response?.statement === test.statement && response.revision === brief.revision
    ? response.choice : undefined;
  const verdict = choice === test.expected ? "That follows from this scenario." : "Reconsider this prediction.";
  return `<fieldset class="guide-prediction"><legend>Test your prediction</legend>
    <p>${esc(test.statement)}</p>
    <div class="actions">
      <button type="button" class="btn" data-prediction="agree" aria-pressed="${choice === true}">Agree</button>
      <button type="button" class="btn" data-prediction="disagree" aria-pressed="${choice === false}">Disagree</button>
    </div>
    ${choice === undefined ? "" : `<div id="prediction-result" tabindex="-1"><strong>${verdict}</strong><p>${esc(test.explanation)}</p></div>`}
  </fieldset>`;
}
function renderGuide() {
  const stages = guidedStages(brief);
  const state = guideState();
  const index = state.index;
  const stage = stages[index];
  const complete = !!state.finished;
  const previous = index > 0 ? `<button class="btn" data-step="${index - 1}">Previous</button>` : "";
  const next = index < stages.length - 1
    ? `<button class="btn" data-step="${index + 1}">Next step</button>`
    : '<button class="btn" id="finish-guide">Finish interview</button>';
  const recap = `<section class="panel guide-card"><h2 id="stage-title" tabindex="-1">Interview summary</h2>
    <ul class="guide-recap">${stages.map((step, i) =>
      `<li><button class="linkbtn" data-step="${i}">${esc(step.title)}</button><p>${esc(guideAnswer(i) || (i === 3 && draft.nodes.length ? "Diagram saved" : "No written answer"))}</p></li>`).join("")}</ul>
    ${index === 5 && brief.worked_design?.length && (draft.nodes.length || Object.values(draft.notes).some(note => note.trim())) ? '<details><summary>Worked design</summary>' + brief.worked_design.map(p => '<p>' + esc(p) + '</p>').join('') + '</details>' : ''}
    </section>`;
  const question = `<section class="panel guide-card">
    <p class="meta">Step ${index + 1} of ${stages.length}</p>
    <h2 id="stage-title" tabindex="-1">${esc(stage.title)}</h2>
    <p class="guide-prompt" id="stage-prompt">${esc(stage.prompt)}</p>
    ${stage.context && stage.context !== brief.brief_md.split(/\n\s*\n/)[0] ? `<p class="guide-context">${esc(stage.context)}</p>` : ""}
    ${index === 4 ? `<div class="guide-followups">${brief.scenarios.map((scenario, i) => `<details><summary>Follow-up ${i + 1}</summary><p>${esc(scenario)}</p></details>`).join("")}</div>` : ""}
    ${index === 4 && draft.notes.failure_modes ? `<details><summary>Saved failure notes</summary><p>${esc(draft.notes.failure_modes)}</p></details>` : ""}
    ${index === 3 ? `<section id="architecture">${architecture()}</section>` : ""}
    <form id="guide-check" class="guide-answer">
      <label for="stage-answer">Your answer</label>
      <textarea id="stage-answer" aria-describedby="stage-prompt" data-note="${stageNotes[index]}" rows="5">${esc(guideAnswer(index))}</textarea>
      <div class="guide-controls"><button class="btn primary" type="submit">Compare answer</button>
        <span class="meta" id="storage-note">${storageFailed ? "Draft held in this tab" : "Saved in this browser"}</span></div>
    </form>
    <div id="stage-feedback">${guideFeedback(stage, index)}</div>
    ${predictionControls(stage)}
    <div class="guide-page">${previous}${next}</div>
  </section>`;
  const paragraphs = brief.brief_md.split(/\n\s*\n/);
  const visible = index === 0 && !complete
    ? (matchMedia("(max-width: 700px)").matches ? 1 : paragraphs.length)
    : 0;
  const renderParagraphs = items => items.map(p => `<p>${esc(p)}</p>`).join("");
  return `<section class="practice guide">
    <p class="trail"><a href="#library">System design questions</a> / ${esc(brief.title)}</p>
    <header class="guide-header"><div><span class="time">${esc(brief.difficulty)} · ${brief.time_budget_minutes} minutes</span>
    <h1>${esc(brief.title)}</h1></div><button id="freeform-view" class="btn">Open studio</button></header>
    <div class="guide-layout"><aside class="panel guide-outline">
    <label class="guide-mobile-step">Interview step<select id="guide-step">
    ${stages.map((step, i) => `<option value="${i}" ${i === index ? "selected" : ""}>${i + 1}. ${esc(step.title)}</option>`).join("")}
    </select></label><nav aria-label="Interview steps">
    ${stages.map((step, i) => `<button data-step="${i}" ${i === index && !complete ? 'aria-current="step"' : ''}><span>${i + 1}.</span> ${esc(step.title)}${reviewed(step, i) ? ' <small>Compared</small>' : ''}</button>`).join("")}
    </nav></aside><div class="studio">
    <section class="panel guide-situation">${renderParagraphs(paragraphs.slice(0, visible))}<details><summary>Question details</summary>
    ${renderParagraphs(paragraphs.slice(visible))}
    <h3>Requirements</h3>${list(brief.requirements)}<h3>Constraints</h3>${list(brief.constraints)}</details></section>
    ${complete ? recap : question}
    <div id="provider-chat"></div></div></div></section>`;
}
function drawWorkspace(focus) {
  main.innerHTML = draft.workspace === "studio" ? freeformWorkspace() : renderGuide();
  mountWordingReport(main.querySelector(".brief, .guide-situation > details"), brief.id, "design");
  mountProviderChat(document.querySelector("#provider-chat"), () => ({
    title: brief.title, description: brief.brief_md, draftLabel: "Design notes",
    draftToggle: "Include my design notes",
    draft: [...brief.rubric, {key: "request_path", title: "Request path"}]
      .filter(r => draft.notes[r.key]).map(r => r.title + ": " + draft.notes[r.key]).join("\n"),
  }));
  if (focus) document.querySelector(focus)?.focus();
}
let navigation = 0;
async function route() {
  const version = ++navigation;
  const listing = briefs.find(p => p.id === location.hash.slice(1));
  brief = undefined;
  if (listing?.tier === "pro") {
    main.innerHTML = '<p class="loading" role="status">Checking Pro access…</p>';
    try {
      const question = await loadProQuestion(new URL("../", import.meta.url), "design", listing.id);
      if (version !== navigation) return;
      brief = question;
    } catch (error) {
      if (version === navigation) showSavedWork(main, listing, "design", error.message);
      return;
    }
  } else brief = listing;
  if (brief) {
    draft = structuredClone(records.get(keyPrefix + brief.id) || fresh());
    rememberDesign();
    drawWorkspace();
    notePilot("open", brief.id);
    if (records.has(keyPrefix + brief.id)) notePilot("reopen", brief.id);
  } else {
    main.innerHTML = library();
    showPilot(main);
  }
  document.title = (brief?.title || "System design") + " · Interview Workbench";
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
main.addEventListener("input", (event) => {
  if (event.target.id === "design-search") {
    librarySearch = event.target.value;
    const matches = matchingQuestions();
    main.querySelector(".briefs").innerHTML = cards(matches);
    main.querySelector("#design-count").textContent = matchCount(matches);
  }
  if (event.target.dataset.note) {
    draft.notes[event.target.dataset.note] = event.target.value;
    save(Boolean(event.target.value.trim()));
    if (event.target.id === "stage-answer") {
      syncGuideFeedback();
    }
  }
});
function selectGuideStep(index) {
  const state = guideState();
  state.index = index;
  state.finished = false;
  save();
  drawWorkspace("#stage-title");
}
main.addEventListener("change", (event) => {
  if (event.target.id === "guide-step") selectGuideStep(Number(event.target.value));
});
function refresh(id, html, focus) {
  document.getElementById(id).innerHTML = html;
  if (id === "architecture") syncGuideFeedback();
  document.querySelector(focus)?.focus({ preventScroll: true });
}
main.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target,
    data = new FormData(form);
  if (form.id === "guide-check") {
    const state = guideState();
    const stage = guidedStages(brief)[state.index];
    const answer = guideAnswer(state.index);
    if (!answer.trim() && !(state.index === 3 && draft.nodes.length)) {
      announce(state.index === 3 ? "Write an answer or add a component first." : "Write an answer before you compare it.");
      document.querySelector("#stage-answer").focus();
      return;
    }
    clearTimeout(timer);
    notice.textContent = "";
    const graph = state.index === 3 ? graphRevision() : null;
    const step = designStep(brief, stage, answer);
    let feedback = step.feedback;
    try {
      const { runCoachTurn } = await import(new URL("../coach-turn.mjs", import.meta.url).href);
      const receipt = await runCoachTurn({ step, signal: new AbortController().signal });
      feedback = receipt.feedback;
    } catch {
      // A missing browser bundle still leaves the authored check available.
    }
    if (draft?.guide !== state || !form.isConnected || guideAnswer(state.index) !== answer ||
        (graph !== null && graph !== graphRevision())) return;
    state.checks[stage.key] = { answer, revision: brief.revision, graph, feedback };
    save();
    drawWorkspace("#feedback-title");
    return;
  }
  if (form.id === "component") {
    const name = data.get("name").trim();
    if (!name) {
      announce("Enter a component name.");
      return;
    }
    const existing = draft.nodes.find((n) => n.id === form.dataset.editing);
    if (existing) Object.assign(existing, { name, kind: data.get("kind") });
    else
      draft.nodes.push({
        id: crypto.randomUUID(),
        name,
        kind: data.get("kind"),
      });
    save(true);
    refresh("architecture", architecture(), "#component input");
    announce((existing ? "Updated " : "Added ") + name + ".");
  } else if (form.id === "connection") {
    const from = data.get("from"),
      to = data.get("to"),
      label = data.get("label").trim();
    if (from === to) {
      announce("Choose two different components.");
      return;
    }
    if (
      draft.edges.some(
        (e) => e.from === from && e.to === to && e.label === label,
      )
    ) {
      announce("This connection already exists.");
      return;
    }
    draft.edges.push({ id: crypto.randomUUID(), from, to, label });
    save(true);
    refresh("architecture", architecture(), "#connection select");
    announce("Connection added.");
  } else if (form.id === "checkpoint") {
    checkpoint(
      data.get("label").trim() || "Checkpoint " + (history().length + 1),
    );
    save();
    refresh("history", saved(), "#checkpoint input");
    if (!storageFailed) announce("Checkpoint saved.");
  }
});
main.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.id === "transfer-work") {
    void import(new URL("../work-transfer.mjs", import.meta.url).href).then(module => module.transferWork());
    return;
  }
  if (button.id === "freeform-view" || button.id === "guided-view") {
    draft.workspace = button.id === "freeform-view" ? "studio" : "guided";
    save();
    drawWorkspace(draft.workspace === "studio" ? "#guided-view" : "#stage-title");
    return;
  }
  if (button.hasAttribute("data-step")) {
    selectGuideStep(Number(button.dataset.step));
    return;
  }
  if (button.hasAttribute("data-prediction")) {
    const state = guideState();
    const stage = guidedStages(brief)[state.index];
    if (!stage.prediction) return;
    state.prediction = {
      choice: button.dataset.prediction === "agree",
      statement: stage.prediction.statement,
      revision: brief.revision,
    };
    save();
    drawWorkspace("#prediction-result");
    return;
  }
  if (button.id === "finish-guide") {
    guideState().finished = true;
    checkpoint("Interview summary");
    save();
    drawWorkspace("#stage-title");
    return;
  }
  if (button.id === "revise-answer") {
    document.querySelector("#stage-answer").focus();
    return;
  }
  const { editNode, removeNode, removeEdge, open } = button.dataset;
  if (editNode) {
    const node = draft.nodes.find((n) => n.id === editNode);
    const form = document.querySelector("#component");
    form.dataset.editing = editNode;
    form.elements.namedItem("name").value = node.name;
    form.elements.namedItem("kind").value = node.kind;
    form.querySelector("[type=submit]").textContent = "Save component";
    form.querySelector("#cancel-edit").hidden = false;
    form.elements.namedItem("name").focus();
    return;
  }
  if (button.id === "starter" && brief.starter_diagram && !draft.nodes.length) {
    const starter = brief.starter_diagram;
    const links = [starter, ...(starter.connections ?? [])];
    const names = [...new Set(links.flatMap(link => [link.source, link.target]))];
    const ids = new Map(names.map(name => [name, crypto.randomUUID()]));
    draft.nodes = names.map(name => ({
      id: ids.get(name), name, kind: name === starter.target ? "Service" : "External system"
    }));
    draft.edges = links.map(link => ({
      id: crypto.randomUUID(), from: ids.get(link.source), to: ids.get(link.target), label: link.label
    }));
    save();
    refresh("architecture", architecture(), "#component input");
    announce("Starter diagram added.");
    return;
  }
  if (button.id === "cancel-edit") {
    refresh("architecture", architecture(), "#component input");
    return;
  }
  if (removeNode || removeEdge) {
    if (removeNode)
      draft.nodes = draft.nodes.filter((n) => n.id !== removeNode);
    draft.edges = draft.edges.filter(
      (e) =>
        e.id !== removeEdge && e.from !== removeNode && e.to !== removeNode,
    );
    save(true);
    refresh("architecture", architecture(), "#component input");
    announce(
      removeNode
        ? "Component and its connections removed."
        : "Connection removed.",
    );
  } else if (button.id === "hint" && draft.hints < brief.hints.length) {
    draft.hints++;
    save();
    refresh("prompts", prompts(), "#hint");
    announce("Prompt " + draft.hints + ". " + brief.hints[draft.hints - 1]);
  } else if (button.id === "restart" || open) {
    const snapshot = open ? history().find((s) => s.id === open) : null;
    preserveCurrent(open ? "Before opening a checkpoint" : "Before restart");
    draft = snapshot ? structuredClone(snapshot.draft) : fresh();
    draft.workspace = "studio";
    save();
    drawWorkspace("#component input");
    announce(
      snapshot ? "Checkpoint opened as a new draft." : "Started a new draft.",
    );
  }
});
try {
  const response = await fetch("./briefs.json");
  if (!response.ok) throw new Error();
  briefs = await response.json();
  await offerPreviewImport();
  loadRecords();
  route();
  addEventListener("hashchange", route);
} catch {
  main.innerHTML =
    '<p class="loading">Could not load the system design questions. Reload the page to try again.</p>';
}

const onlineBase = new URL('../', import.meta.url);
if (document.querySelector('#online-interview:not([hidden])')) {
  void import(new URL('online-entry.mjs', onlineBase).href).then(module => module.enableOnlineInterview(
  onlineBase, () => brief && draft && location.hash === '#'+brief.id ? { kind:'design', questionId:brief.id, questionRevision:brief.revision, title:brief.title,
    answerStage:guidedStages(brief)[guideState().index]?.key,answer:document.querySelector('#stage-answer')?.value, diagram:{nodes:draft.nodes.map(n=>n.name),
    connections:draft.edges.map(e=>[draft.nodes.find(n=>n.id===e.from)?.name,e.label,draft.nodes.find(n=>n.id===e.to)?.name].filter(Boolean).join(' → '))} } : null)).catch(() => {});
}
