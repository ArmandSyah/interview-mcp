import { notePilot, showPilot } from "./pilot.mjs";
import { mountWordingReport } from "./wording-report.mjs";
import { loadProQuestion, showSavedWork } from "./question-access.mjs";
import { hasPreviewDraft, offerPreviewImport } from "./preview-import.mjs";
import { mountCustomCase } from "./custom-case.mjs";
import { questionIndex, searchTerm } from "./topics.mjs";
import { renderHostedExample, stopHostedExample } from "./hosted-example.mjs";
import { passingRuns, relatedQuestion, savePredictionOutcome, savePredictionRecord, coachingStep, interviewResult, predictionLimit } from "./coaching-flow.mjs";
import { mixedPractice, previousTitles, variants } from "./coaching-flow.mjs";
import { mountProviderChat } from "./provider-chat.mjs";
import { parseExactJSON } from "./runner/exact-json.mjs";
import {
  languages,
  lastSession,
  lastPractice, rememberPractice,
  remember,
  loadSession,
  matchesExamples,
  saveSession,
  catalogProgress,
  durable,
  displayText,
  escapeHTML as esc,
} from "./state.mjs?catalog=2";
self.MonacoEnvironment = {
  getWorker: () => new Worker(new URL("./editor-worker.js", import.meta.url), { type: "module" }),
};
import { watchRunner } from "./runner/status.mjs";
import { confirmRun } from "./runner/consent.mjs";
import { runSamples } from "./runner/index.mjs";

import { renderConversation, stopCoach } from "./conversation.mjs";

const main = document.querySelector("#main");
const resume = document.querySelector("#resume-link");
const library = document.querySelector("#library-link");
const filters = { search: "", topic: "", status: "" };
let editor, customCase, hasPreviewWork, stopRunner;
let examplesEnabled = false;
let hasSubmissionRoute = false;
let includeVariants = false;
let catalog = [],
  active,
  language,
  draft,
  tab,
  request,
  runError;
const print = (value) => JSON.stringify(value) ?? "No value";
const inline = (value) => esc(value).replace(/`([^`]+)`/g, "<code>$1</code>");
const option = (value, label, selected = "") =>
  `<option value="${esc(value)}" ${selected === value ? "selected" : ""}>${esc(label)}</option>`;
const routeFor = (id, lang) =>
  "#" + encodeURIComponent(id) + "/" + encodeURIComponent(lang);
const focusTitle = () =>
  main.querySelector("h1")?.focus({ preventScroll: true });

function libraryView() {
  const index = new Map(catalog.map(problem => [problem.id, questionIndex(problem, previousTitles.get(problem.id))]));
  const topics = [...new Set([...index.values()].flatMap(item => [...item.labels]))].sort();
  const progress = catalogProgress(catalog);
  const passed = [...progress.values()].filter(p => p.status === "Examples passed").length;
  const last = lastSession().split("/");
  const previous = lastPractice();
  const lastProblem = catalog.find(p => p.id === last[0]);
  const isDesign = previous?.kind === "design" && /^design-[a-z0-9-]+$/.test(previous.id);
  const resumeLocal = isDesign || (lastProblem && Object.hasOwn(languages, last[1]));
  const entry = resumeLocal
    ? `<a class="btn" href="${isDesign ? "./design/#" + encodeURIComponent(previous.id) : routeFor(lastProblem.id, last[1])}">Resume ${esc(isDesign ? previous.title : lastProblem.title)}</a>
      <span class="storage">${esc(isDesign ? previous.action : languages[last[1]][0] + " · " + (previous?.id === lastProblem.id ? previous.action : "Continue draft"))} · ${esc(currentStorageMessage())}</span>`
    : "";
  main.innerHTML = `<div class="library"><div class="library-head">
    <div><h1 tabindex="-1">Question library</h1><p>Browse coding questions below or <a href="./design/">browse system design questions</a>.</p></div>
    <div class="meter">Examples passed on ${passed} of ${catalog.length} questions<progress value="${passed}" max="${catalog.length}" aria-label="Questions with passing examples"></progress></div></div>
    <div class="practice-entry">${entry}<button id="preview-work" class="linkbtn" hidden>Preview work</button><button id="transfer-work" class="linkbtn">Transfer saved work</button></div>
    <div class="filters"><label>Search questions<input id="search" type="search" placeholder="Title, topic, or question ID" value="${esc(filters.search)}"></label>
    <label><span id="topic-label">Topic</span><select id="topic" aria-labelledby="topic-label">${option("", "All topics")}${topics.map((t) => option(t, displayText(t), filters.topic)).join("")}</select></label>
    <label><span id="status-label">Practice status</span><select id="status" aria-labelledby="status-label">${option("", "Any status")}${["Not started", "In progress", "Examples passed"].map((t) => option(t, t, filters.status)).join("")}</select></label></div>
    <div class="count"><span id="count" role="status"></span><button class="linkbtn" id="variants" hidden></button><button class="linkbtn" id="clear" hidden>Clear filters</button></div>
    <div class="table-wrap" id="matches"></div></div>`;
  showPilot(main);
  main.querySelector("#transfer-work").onclick = async () => (await import("./work-transfer.mjs")).transferWork();
  const preview = main.querySelector("#preview-work");
  preview.hidden = !hasPreviewWork;
  preview.onclick = async () => {
    await offerPreviewImport(true);
    libraryView();
  };
  const toggle = main.querySelector("#variants");
  const update = () => {
    const term = searchTerm(filters.search);
    const matches = catalog.filter(p =>
      (!filters.topic || index.get(p.id).labels.has(filters.topic)) &&
      (!filters.status || progress.get(p.id).status === filters.status) &&
      index.get(p.id).searchText.includes(term));
    const focused = Boolean(term || filters.topic || filters.status);
    const rows = focused ? matches : mixedPractice(matches, p => p, includeVariants);
    toggle.hidden = focused || !catalog.some(p => variants.has(p.id));
    toggle.textContent = includeVariants ? "Hide variants" : "Show variants";
    main.querySelector("#count").textContent =
      rows.length + (rows.length === 1 ? " question" : " questions");
    main.querySelector("#clear").hidden = !Object.values(filters).some(Boolean);
    main.querySelector("#matches").innerHTML = rows.length
      ? `<table class="catalog" role="table"><thead role="rowgroup"><tr role="row"><th scope="col">Question</th><th scope="col">Difficulty</th><th scope="col">Practice status</th></tr></thead><tbody role="rowgroup">${rows
          .map((p) => {
            const {status, language} = progress.get(p.id);
            const variant = variants.get(p.id);
            const primary = variant && catalog.find(item => item.id === variant.primary);
            const note = primary ? `<span class="topics">Variant of <a aria-label="Open main question ${esc(primary.title)}" href="${routeFor(primary.id, progress.get(primary.id).language)}">${esc(primary.title)}${primary.tier === "pro" ? " · Pro" : ""}</a>. ${esc(variant.difference)}</span>` : "";
            const lang = last[0] === p.id && Object.hasOwn(languages, last[1]) ? last[1] : language;
            return `<tr role="row"><td><a class="question-name" href="${routeFor(p.id, lang)}">${esc(p.title)}${p.tier === "pro" ? " · Pro" : ""}</a>${note}<span class="topics">${esc(p.topics.map(displayText).join(" · "))}</span></td><td class="difficulty">${esc(p.difficulty)}</td><td class="status ${status === "Examples passed" ? "pass" : ""}">${status}</td></tr>`;
          })
          .join("")}</tbody></table>`
      : '<p class="empty">No questions match these filters.</p>';
  };
  toggle.onclick = () => {
    includeVariants = !includeVariants;
    update();
  };
  for (const key of Object.keys(filters))
    main
      .querySelector("#" + key)
      .addEventListener(key === "search" ? "input" : "change", (e) => {
        filters[key] = e.target.value;
        update();
      });
  main.querySelector("#clear").onclick = () => {
    Object.keys(filters).forEach((k) => {
      filters[k] = "";
      main.querySelector("#" + k).value = "";
    });
    update();
    main.querySelector("#search").focus();
  };
  update();
}

function currentStorageMessage() {
  return durable
    ? "Saved in this browser"
    : "Session only · browser storage unavailable";
}
function persist() {
  const saved = saveSession(active.id, language, draft);
  if (lastSession() !== active.id + "/" + language) remember(active.id, language);
  const action = draft.stale ? "Review updated draft" : draft.prediction && !draft.prediction.answered
    ? "Finish prediction" : draft.report ? "Review example results" : "Continue draft";
  rememberPractice({kind: "coding", id: active.id, title: active.title, language, action});
  const status = main.querySelector("#storage");
  if (status) status.textContent = currentStorageMessage();
  return saved;
}

function practiceView(openSolution) {
  const p = active;
  const figure = p.diagram?.svgBase64
    ? "data:image/svg+xml;base64," + p.diagram.svgBase64
    : "./figures/" + encodeURIComponent(p.id) + ".svg";
  main.innerHTML = `<div class="practice"><p class="trail"><a href="#library">Question library</a><span aria-hidden="true">/</span>${esc(p.title)}</p>
  <div class="split"><article class="panel brief" aria-label="Question">
  <span class="topics"><span class="difficulty">${esc(p.difficulty)}</span> · ${esc(p.topics.slice(0, 2).map(displayText).join(" · "))}</span>
  <h1 tabindex="-1">${esc(p.title)}</h1><a href="#editor" class="mobile-jump" id="jump">Go to editor</a>
  ${p.description
    .split(/\n\s*\n/)
    .map((t) => `<p>${inline(t)}</p>`)
    .join("")}
  ${p.diagram ? `<figure class="question-figure"><img src="${esc(figure)}" alt="${esc(p.diagram.alt)}"><figcaption>${esc(p.diagram.caption)}</figcaption></figure>` : ""}
  <h2>Worked examples</h2>${p.examples.map((example, i) => `<details ${i === 0 ? "open" : ""}><summary>Example ${i + 1}</summary><dl class="example-values">
    <dt>Input</dt><dd><code>${esc(example.input)}</code></dd>
    <dt>Output</dt><dd><code>${esc(example.output)}</code></dd>
    <dt>Explanation</dt><dd>${inline(example.explanation)}</dd>
  </dl></details>`).join("")}
  <h2>Constraints</h2><ul>${p.constraints.map((c) => `<li>${inline(c)}</li>`).join("")}</ul></article>
  <section aria-label="Solution workspace"><div class="panel"><div class="toolbar"><strong class="filename">solution.${languages[language][1]}</strong>
  <label class="lang"><span id="lang-label">Language</span> <select id="language" aria-labelledby="lang-label">${Object.entries(
    languages,
  )
    .map(([id, [label]]) => option(id, label, language))
    .join("")}</select></label>
  <button id="reset" class="linkbtn">Reset code</button></div>
  ${openSolution ? '<div id="editor" class="editor"></div>' : '<textarea id="editor" aria-label="Solution code" class="editor" wrap="off" spellcheck="false"></textarea>'}
  <div class="editor-foot"><span class="storage"><span id="storage"></span><br>${openSolution ? "Ctrl+Space for suggestions · Esc then Tab to leave" : "Plain text mode · Reload to retry the code editor"}</span><div class="actions"><button id="download" class="btn">Save file</button><button class="btn primary" id="run" aria-describedby="runner-note" disabled>Run examples</button><button class="btn" id="submit-code" aria-describedby="runner-note" disabled>Submit</button></div></div>
  <div class="runner-status"><span id="runner-note" role="status"></span> <button id="runner-action" class="linkbtn" hidden></button></div>
  <details id="custom-case" class="case custom-case"><summary>Custom input</summary>
  <form><label for="custom-arguments"></label><textarea id="custom-arguments" rows="2" maxlength="100000" spellcheck="false"></textarea><button class="btn" aria-describedby="runner-note" disabled>Run custom input</button></form>
  <p role="status"></p><div class="custom-result"></div></details></div>
  <section class="panel lower" aria-label="Practice feedback"><div class="lower-head"><button class="tab" id="results-tab">Test results</button><button class="tab" id="coach-tab">Practice coach</button></div>
  <div class="body" id="feedback"></div></section></section></div></div>`;
  mountWordingReport(main.querySelector(".brief"), p.id, "coding");
  const host = main.querySelector("#editor");
  main.querySelector("#storage").textContent = draft.opened
    ? currentStorageMessage()
    : "Your preview draft is available in the question library.";
  function onChange(text) {
    if (draft.code === text) return;
    draft.code = text;
    draft.revision = crypto.randomUUID();
    customCase?.display();
    if (draft.report) draft.stale = true;
    runError = "";
    if (persist() && text.trim() && text !== p.starters[language]) notePilot("edit", p.id, language);
    feedback();
  }
  function onRun() {
    if (!request) main.querySelector("#run").click();
  }
  if (openSolution) {
    editor = openSolution(host, {
      path: p.id + "/solution." + languages[language][1],
      language, label: "Solution code", code: draft.code,
      onChange, onRun, onSave: persist,
    });
  } else {
    host.value = draft.code;
    host.oninput = () => onChange(host.value);
    host.onkeydown = event => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        onRun();
      }
    };
    editor = { focus: () => host.focus(), replace: text => { host.value = text; onChange(text); } };
  }
  main.querySelector("#reset").onclick = () => {
    if (confirm("Replace this draft with the starter code?")) editor.replace(p.starters[language]);
    editor.focus();
  };
  customCase = mountCustomCase(main.querySelector("#custom-case"), { problem: p, language, draft, persist, editor });
  const submit = main.querySelector("#submit-code");
  const online = document.getElementById("online-interview");
  submit.onclick = () => online.dispatchEvent(new CustomEvent("submit-code"));
  const note = main.querySelector("#runner-note");
  const action = main.querySelector("#runner-action");
  stopRunner = watchRunner(online, languages[language][0],
    catalog.find(item => item.id === p.id)?.tier === "pro",
    ({ message, examples = false, submissions = false, submissionRoute = submissions, label, onClick }) => {
      note.textContent = message;
      action.hidden = !label;
      action.textContent = label ?? "";
      action.onclick = onClick ?? null;
      examplesEnabled = examples;
      hasSubmissionRoute = submissionRoute;
      submit.disabled = !submissions;
      main.querySelector("#run").disabled = !request && !examples;
      syncRunActions();
      customCase.setEnabled(examples);
      document.querySelector("dialog.run-consent")?.close("cancel");
    });
  main.querySelector("#jump").onclick = (e) => {
    e.preventDefault();
    editor.focus();
  };
  main.querySelector("#language").onchange = (e) => {
    location.hash = routeFor(p.id, e.target.value);
  };
  main.querySelector("#results-tab").onclick = () => {
    tab = "results";
    feedback();
  };
  main.querySelector("#coach-tab").onclick = () => {
    tab = "coach";
    feedback();
  };
  main.querySelector("#download").onclick = () => {
    const url = URL.createObjectURL(
      new Blob([draft.code], { type: "text/plain" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "solution." + languages[language][1];
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  main.querySelector("#run").onclick = () =>
    request ? request.abort() : startRun();
  feedback();
}

async function updatePrediction(step, answer) {
  const session = draft;
  const runId = session.run.id;
  const previous = session.prediction;
  let prediction;
  try {
    const { runCoachTurn } = await import("./coach-turn.mjs");
    const result = await runCoachTurn({
      step, prediction: {runId, previous, answer},
      signal: new AbortController().signal,
    });
    prediction = result.prediction;
  } catch {
    if (session !== draft || session.run?.id !== runId || session.stale) return false;
    // Keep authored practice usable if a connection drops before the graph loads.
    const { startPrediction, answerPrediction } = await import("./coaching-flow.mjs");
    prediction = answer === undefined ? startPrediction(step, runId) : answerPrediction(previous, answer);
  }
  if (!prediction || draft !== session || session.run?.id !== runId ||
      session.stale || coachingStep(active, language, session).kind !== step.kind ||
      (answer !== undefined && session.prediction?.text !== answer)) return false;
  session.prediction = prediction;
  return true;
}

async function openPrediction(step) {
  if (step.kind === "offer") {
    if (!await updatePrediction(step)) return;
    persist();
  }
  tab = "coach";
  feedback();
  (main.querySelector("#prediction") ?? main.querySelector("#coach-tab")).focus();
}

function comparisonPanel(step) {
  if (!step.comparison) return "";
  const { index, text, passed } = step.comparison;
  return `<section aria-label="Prediction result"><strong>Example ${index + 1} ${passed ? "now passes" : "still fails"}.</strong>
    <p>Your prediction: ${esc(text)}</p></section>`;
}

function recordPrediction() {
  const prediction = draft.prediction;
  const row = draft.report?.[prediction?.index];
  if (row) savePredictionRecord(draft.history, prediction, draft.run?.id, draft.run?.revision, {...row, index: prediction.index});
}
function historyPanel() {
  if (!draft.history.length) return "";
  const items = draft.history.map(item => `<li><strong>Example ${item.index + 1}</strong>
    <p>Input <code>${esc(item.input)}</code> · Expected <code>${esc(item.expected)}</code></p>
    <p>Original run <code>${esc(item.runId.slice(0, 8))}</code> returned <code>${esc(item.original)}</code></p>
    <p>Prediction: ${esc(item.text)}</p>
    ${item.outcomes.map(outcome => `<p>Rerun <code>${esc(outcome.runId.slice(0, 8))}</code> · ${outcome.passed ? "Passed" : "Failed"} · <code>${esc(outcome.actual)}</code></p>`).join("")}</li>`);
  return `<details class="prediction-history"><summary>Prediction history (${items.length})</summary><ol>${items.join("")}</ol></details>`;
}
function predictionPanel(step) {
  if (step.kind === "passed") return `<p>${esc(step.question)}</p>`;
  if (step.kind === "run") {
    const message = step.reason === "missing"
      ? "Before coding, walk through the first example. Which inputs affect the return value?"
      : '<span data-run-ready>Run the current draft to discuss its result.</span><span data-run-disabled>Compare your current draft with the first worked example.</span>';
    return `<p>${message}</p><button class="btn" id="coach-run">Run current draft</button>`;
  }
  const row = step.row;
  const outcome = row.error
    ? `Error <code>${esc(row.error)}</code>`
    : `Expected <code>${esc(row.expectedText ?? print(row.expected))}</code>. Your code returned <code>${esc(row.actualText ?? print(row.actual))}</code>.`;
  const evidence = `<p><strong>Example ${step.index + 1}</strong></p><p>Input <code>${esc(row.inputText ?? print(row.input))}</code></p><p>${outcome}</p>`;
  if (step.kind === "offer") return evidence + '<button class="btn" id="discuss">Discuss failed example</button>';
  if (step.kind === "review") return evidence + `<p>${esc(step.question)}</p>
    <p><strong>Your prediction</strong></p><p class="prediction-text">${esc(draft.prediction.text)}</p><p>${esc(step.followup)}</p>
    <button class="btn" id="coach-run">Run current draft</button>`;
  return evidence + `<form id="prediction-form"><label for="prediction">${esc(step.question)}</label>
    <textarea id="prediction" rows="2" maxlength="${predictionLimit}" required></textarea><button class="btn" type="submit">Save prediction</button></form>`;
}

function reportDetails({ run, report }, currentRun, previous = false) {
  const firstFailure = report.findIndex(row => !row.passed);
  return `${typeof run?.code === "string" ? `<details class="case"><summary>Code used for this run</summary><pre>${esc(run.code)}</pre></details>` : ""}
  ${report
    .map((r, i) => `<details class="case" ${i === firstFailure ? "open" : ""}><summary>Example ${i + 1} · ${r.passed ? "Passed" : r.error ? "Execution error" : "Wrong answer"}</summary>
  <p>Input</p><pre>${esc(r.inputText ?? print(r.input))}</pre><p>Expected</p><pre>${esc(r.expectedText ?? print(r.expected))}</pre><p>${r.error ? "Error" : "Your output"}</p><pre>${esc(r.error || (r.actualText ?? print(r.actual)))}</pre>
  ${r.user_stdout ? `<p>Standard output</p><pre>${esc(r.user_stdout)}</pre>` : ""}
  ${r.user_stderr ? `<p>Standard error</p><pre>${esc(r.user_stderr)}</pre>` : ""}
  ${editor.reveal && Number.isSafeInteger(r.line) && r.line > 0 && currentRun ? `<button class="btn" data-line="${r.line}">Go to line ${r.line}</button>` : ""}
  ${previous ? "" : `<button class="btn" data-retry="${i}">Rerun this input</button>`}</details>`,
    )
    .join("")}`;
}

// An account or connection change must not replace a prediction or question being typed.
function syncRunActions() {
  for (const item of main.querySelectorAll("#feedback [data-run-ready], #coach-run, #feedback [data-retry]"))
    item.hidden = !examplesEnabled;
  for (const item of main.querySelectorAll("#feedback [data-run-disabled]"))
    item.hidden = examplesEnabled;
  const notice = main.querySelector("#feedback [data-report-notice]");
  if (!notice) return;
  if (notice.dataset.reportNotice === "changed") {
    notice.textContent = "This question now has different worked examples. " + (examplesEnabled
      ? "Run the examples again."
      : "Check your saved solution against the new examples. Rerun them when grading is available.");
  } else if (draft.stale) {
    notice.textContent = "These results belong to an earlier draft." + (examplesEnabled ? " Run the examples again." : "");
  } else {
    notice.textContent = examplesEnabled ? "Run the current draft to discuss this saved result."
      : "These saved results do not identify the current draft.";
  }
}

function feedback() {
  renderFeedback();
  syncRunActions();
}

function renderFeedback() {
  stopHostedExample();
  const area = main.querySelector("#feedback");
  if (!area) return;
  const currentRun = !draft.stale && draft.run?.revision === draft.revision &&
    draft.run?.code === draft.code && draft.report?.length === active.cases.length;
  editor.setDiagnostics?.("Tests", currentRun ? draft.report : []);
  main
    .querySelector("#results-tab")
    .setAttribute("aria-pressed", String(tab === "results"));
  main
    .querySelector("#coach-tab")
    .setAttribute("aria-pressed", String(tab === "coach"));
  const runLabel = active.cases.length === 1 ? "Run example" : "Run examples";
  main.querySelector("#run").disabled = !request && !examplesEnabled;
  main.querySelector("#run").textContent = request
    ? "Cancel run"
    : runLabel;
  if (tab === "coach") {
    const step = coachingStep(active, language, draft);
    area.innerHTML = `${comparisonPanel(step)}${predictionPanel(step)}
      ${
        draft.hints
          ? `<ol class="coach-list">${active.hints
              .slice(0, draft.hints)
              .map((x) => `<li>${inline(x)}</li>`)
              .join("")}</ol>`
          : ""
      }
      ${draft.hints < active.hints.length ? `<button class="btn" id="hint">Show hint ${draft.hints + 1} of ${active.hints.length}</button>` : "<small>All authored hints are visible.</small>"}`;
    area.querySelector("#discuss")?.addEventListener("click", () => openPrediction(step));
    const rerun = area.querySelector("#coach-run");
    if (rerun) {
      rerun.disabled = Boolean(request);
      rerun.onclick = startRun;
    }
    const prediction = area.querySelector("#prediction");
    if (prediction) {
      prediction.value = draft.prediction.text;
      prediction.oninput = () => {
        draft.prediction.text = prediction.value;
        persist();
      };
      area.querySelector("#prediction-form").onsubmit = async event => {
        event.preventDefault();
        if (!prediction.value.trim()) return prediction.focus();
        if (!await updatePrediction(step, prediction.value)) return;
        recordPrediction();
        persist();
        feedback();
        area.querySelector("#coach-run")?.focus();
      };
    }
    area.querySelector("#hint")?.addEventListener("click", () => {
      draft.hints++;
      persist();
      feedback();
      const next = area.querySelector("#hint");
      if (next) next.focus();
    });
    area.insertAdjacentHTML("beforeend", historyPanel());
    const current = draft;
    const hostedArea = document.createElement("div");
    area.append(hostedArea);
    renderHostedExample(hostedArea, { problem: active, language, session: current, step,
      save: () => { if (draft === current) persist(); },
    });
    renderConversation(area, {
      problem: active,
      language,
      session: current,
      save: () => {
        if (draft === current) persist();
      },
      refresh: () => {
        if (draft === current) feedback();
      },
    });
    mountProviderChat(area, () => ({
      title: active.title, description: active.description, language: languages[language][0],
      draftLabel: "Code draft", draftToggle: "Include my current code", draft: current.code,
    }));
    return;
  }
  if (request) {
    area.innerHTML =
      '<p role="status">Running examples…</p><small>The first run can take longer while the compiler loads.</small>';
    return;
  }
  const failure = runError ? `<p class="error" role="alert">${esc(runError)}</p>` : "";
  if (failure && !draft.report) {
    area.innerHTML = failure;
    return;
  }
  if (!draft.report) {
    const instruction = active.cases.length === 1
      ? "Run the example to compare your output with the expected value."
      : `Run the ${active.cases.length} worked examples to compare your output with the expected values.`;
    const desktop = document.getElementById("online-interview")?.hidden
      ? `<small><a href="../#downloads">Desktop downloads</a> · ${language === "python"
        ? "The Windows and Linux previews include offline Python tests."
        : `To run ${esc(languages[language][0])} tests on desktop, connect a Piston server with that language installed.`}</small>`
      : "";
    area.innerHTML = `<div data-run-ready><p>${instruction}</p><small>Each new run counts toward your account limit.</small></div>
      <div data-run-disabled><p>Trace the first worked example with your code. Compare your result with the expected output or open Practice coach for a hint.</p>${desktop}</div>`;
    return;
  }
  if (!matchesExamples(active, draft.report)) {
    area.innerHTML = failure + '<p class="notice" data-report-notice="changed"></p>';
    return;
  }
  const step = coachingStep(active, language, draft);
  const pass = draft.report.filter((x) => x.passed).length;
  const result = draft.report.length === 1
    ? (pass ? "Example passed" : "Example failed")
    : `${pass} of ${draft.report.length} examples passed`;
  area.innerHTML = failure + `<p role="status" class="${pass === draft.report.length ? "pass" : "fail"}"><strong>${result}</strong></p>
  ${comparisonPanel(step)}
  ${step.kind === "run" ? '<p class="notice" data-report-notice="previous"></p>' : ""}
  ${reportDetails(draft, currentRun)}
  ${draft.previousRun ? `<details class="case"><summary>Previous results</summary>${reportDetails(draft.previousRun, false, true)}</details>` : ""}
  ${step.kind !== "run" && step.kind !== "passed" ? '<button class="btn" id="discuss">Discuss failed example</button>' : ""}`;
  for (const jump of area.querySelectorAll("[data-line]")) {
    jump.onclick = () => editor.reveal(Number(jump.dataset.line));
  }
  for (const retry of area.querySelectorAll("[data-retry]")) {
    retry.onclick = () => customCase.retry(draft.report[Number(retry.dataset.retry)]);
  }
  area.insertAdjacentHTML("beforeend", historyPanel());
  if (step.comparison) {
    const attempted = [...catalogProgress(catalog)]
      .filter(([, item]) => item.status !== "Not started")
      .map(([id]) => id);
    const related = relatedQuestion(active, catalog, p => p.topics, attempted);
    if (related) area.insertAdjacentHTML("beforeend", `<p>Related question · <a href="${routeFor(related.id, language)}">${esc(related.title)}${related.tier === "pro" ? " · Pro" : ""}</a></p>`);
  }
  area.querySelector("#discuss")?.addEventListener("click", () => {
    openPrediction(step);
  });
}

async function startRun() {
  if (!examplesEnabled) return;
  if (!navigator.onLine) {
    runError = "Reconnect to run examples. Your draft is still in the editor.";
    tab = "results";
    feedback();
    return;
  }
  const p = active;
  const revision = draft.revision;
  confirmRun({ code: draft.code }, consent => {
    if (consent && examplesEnabled && active === p && revision === draft.revision && !request)
      void execute(consent);
  });
}

async function execute(consent) {
  const controller = new AbortController();
  const code = draft.code;
  const run = { id: crypto.randomUUID(), code, questionId: active.id, language, attemptId: draft.attemptId, revision: draft.revision };
  request = controller;
  tab = "results";
  runError = "";
  feedback();
  try {
    const result = await runSamples({
      problem: active,
      language,
      code,
      signal: controller.signal,
      allowRemote: true, consent,
    });
    if (request !== controller) return;
    controller.signal.throwIfAborted();
    if (!Array.isArray(result) || result.length !== active.cases.length)
      throw new Error(
        "The runner returned an incomplete report. Run the examples again.",
      );
    recordPrediction();
    const previous = passingRuns(draft.passingRuns, coachingStep(active, language, draft).kind === "passed");
    draft.previousRun = draft.report && result.some(row => !row.passed)
      ? { run: draft.run, report: draft.report } : undefined;
    draft.report = result;
    draft.run = run;
    draft.stale = draft.revision !== run.revision;
    const { kind, comparison } = coachingStep(active, language, draft);
    if (kind === "passed") draft.passingRuns = previous + 1;
    if (comparison) {
      savePredictionOutcome(draft.history, draft.prediction, run.id, run.revision,
        {...result[comparison.index], index: comparison.index});
    }
    if (persist()) notePilot("run", active.id, language);
  } catch (e) {
    if (request === controller)
      runError = controller.signal.aborted
        ? "Run canceled. Your draft is still in the editor."
        : e.message || "The runner could not complete this request.";
  } finally {
    if (request === controller) {
      request = null;
      feedback();
    }
  }
}

const briefs = new Map();
let navigation = 0;
async function navigate() {
  const version = ++navigation;
  stopRunner?.();
  stopRunner = undefined;
  customCase?.dispose();
  customCase = undefined;
  editor?.dispose?.();
  editor = undefined;
  stopCoach();
  stopHostedExample();
  request?.abort();
  request = null;
  runError = "";
  tab = "results";
  document.querySelector("dialog.consent")?.close("cancel");
  const [id, lang] = location.hash.slice(1).split("/");
  active = undefined;
  const listing = catalog.find(p => p.id === id);
  let restored = false;
  if (listing) {
    if (listing.tier === "pro") {
      main.innerHTML = '<p class="loading" role="status">Checking Pro access…</p>';
      try {
        const question = await loadProQuestion(new URL("./", import.meta.url), "coding", id);
        if (version !== navigation) return;
        active = question;
      } catch (error) {
        if (version === navigation) showSavedWork(main, listing, "coding", error.message);
        return;
      }
    } else if (!briefs.has(id)) {
      main.innerHTML = '<p class="loading" role="status">Loading question…</p>';
      try {
        const response = await fetch("./questions/" + encodeURIComponent(id) + ".json");
        if (!response.ok) throw new Error();
        const brief = parseExactJSON(await response.text());
        if (brief.id !== id) throw new Error();
        briefs.set(id, brief);
      } catch {
        if (version !== navigation) return;
        main.innerHTML = '<div class="library"><h1>Question could not load</h1><button class="btn" id="retry">Try again</button> <a href="#library">Return to library</a></div>';
        main.querySelector("#retry").onclick = navigate;
        return;
      }
    }
    if (version !== navigation) return;
    active ??= briefs.get(id);
    language = Object.hasOwn(languages, lang) ? lang : "python";
    draft = loadSession(active, language);
    restored = draft.opened && draft.code.trim() && draft.code !== active.starters[language];
    // After "Not now", an untouched starter must not block a later preview import.
    if (draft.opened || !hasPreviewWork || !hasPreviewDraft(active.id, language)) persist();
  }
  const last = lastSession().split("/");
  const valid =
    catalog.some((p) => p.id === last[0]) && Object.hasOwn(languages, last[1]);
  resume.hidden = !valid;
  if (valid) resume.href = routeFor(last[0], last[1]);
  (active ? resume : library).setAttribute("aria-current", "page");
  (active ? library : resume).removeAttribute("aria-current");
  document.title =
    (active?.title || "Question library") + " · Interview Workbench";
  if (active) {
    const module = await import("./solution.js").catch(() => null);
    if (version !== navigation) return;
    practiceView(module?.openSolution);
    notePilot("open", id, language);
    if (restored) notePilot("reopen", id, language);
  } else libraryView();
  focusTitle();
  window.scrollTo(0, 0);
}

try {
  const response = await fetch("./catalog.json");
  if (!response.ok) throw new Error();
  catalog = await response.json();
  hasPreviewWork = await offerPreviewImport();
  navigate();
  window.addEventListener("hashchange", navigate);
} catch {
  main.innerHTML =
    '<div class="library"><h1>Questions could not load</h1><button class="btn" id="retry">Try again</button></div>';
  main.querySelector("#retry").onclick = () => location.reload();
}

const onlineBase = new URL('./', import.meta.url);
if (document.querySelector('#online-interview:not([hidden])')) {
  void import(new URL('online-entry.mjs', onlineBase).href).then(module => module.enableOnlineInterview(
  onlineBase, () => active && draft ? { kind:'coding', questionId:active.id, title:active.title, language,
    code:draft.code, revealLine:editor?.reveal, hasSubmissionRoute,
    rerunCase: examplesEnabled && customCase?.ready && !request
      ? { target:"server", start: input => customCase.retry({ input }) } : undefined,
    localResult: interviewResult(active, language, draft) } : null)).catch(() => {});
}
