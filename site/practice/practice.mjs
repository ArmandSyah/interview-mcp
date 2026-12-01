import { mountProviderChat } from "./provider-chat.mjs";
import { parseExactJSON } from "./runner/exact-json.mjs";
import {
  languages,
  lastSession,
  remember,
  loadSession,
  saveSession,
  libraryProgress,
  durable,
  displayText,
  escapeHTML as esc,
} from "./state.mjs";
import { runSamples, runnerCapability } from "./runner/index.mjs";

import { renderConversation, stopCoach } from "./conversation.mjs";

const main = document.querySelector("#main");
const resume = document.querySelector("#resume-link");
const library = document.querySelector("#library-link");
const filters = { search: "", topic: "", status: "" };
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
  const topics = [...new Set(catalog.flatMap((p) => p.topics))].sort();
  const progress = new Map(catalog.map(p => [p.id, libraryProgress(p)]));
  const passed = [...progress.values()].filter(p => p.status === "Examples passed").length;
  const last = lastSession().split("/");
  main.innerHTML = `<div class="library"><div class="library-head">
    <div><h1 tabindex="-1">Question library</h1><p>Choose a question, write your solution, and run the examples.</p></div>
    <div class="meter">Examples passed on ${passed} of ${catalog.length} questions<progress value="${passed}" max="${catalog.length}" aria-label="Questions with passing examples"></progress></div></div>
    <div class="filters"><label>Search questions<input id="search" type="search" placeholder="Title, topic, or question ID" value="${esc(filters.search)}"></label>
    <label><span id="topic-label">Topic</span><select id="topic" aria-labelledby="topic-label">${option("", "All topics")}${topics.map((t) => option(t, displayText(t), filters.topic)).join("")}</select></label>
    <label><span id="status-label">Practice status</span><select id="status" aria-labelledby="status-label">${option("", "Any status")}${["Not started", "In progress", "Examples passed"].map((t) => option(t, t, filters.status)).join("")}</select></label></div>
    <div class="count"><span id="count" role="status"></span><button class="linkbtn" id="clear" hidden>Clear filters</button></div>
    <div class="table-wrap" id="matches"></div></div>`;
  const update = () => {
    const term = displayText(filters.search.trim().toLowerCase()).replace(
      /\s+/g,
      " ",
    );
    const rows = catalog.filter(
      (p) =>
        (!filters.topic || p.topics.includes(filters.topic)) &&
        (!filters.status || progress.get(p.id).status === filters.status) &&
        displayText(
          [p.id, p.title, ...p.topics].join(" ").toLowerCase(),
        ).includes(term),
    );
    main.querySelector("#count").textContent =
      rows.length + (rows.length === 1 ? " question" : " questions");
    main.querySelector("#clear").hidden = !Object.values(filters).some(Boolean);
    main.querySelector("#matches").innerHTML = rows.length
      ? `<table class="catalog"><thead><tr><th>Question</th><th>Difficulty</th><th>Practice status</th></tr></thead><tbody>${rows
          .map((p) => {
            const {status, language} = progress.get(p.id);
            const lang = last[0] === p.id && Object.hasOwn(languages, last[1]) ? last[1] : language;
            return `<tr><td><a class="question-name" href="${routeFor(p.id, lang)}">${esc(p.title)}</a><span class="topics">${esc(p.topics.map(displayText).join(" · "))}</span></td><td class="difficulty">${esc(p.difficulty)}</td><td class="status ${status === "Examples passed" ? "pass" : ""}">${status}</td></tr>`;
          })
          .join("")}</tbody></table>`
      : '<p class="empty">No questions match these filters.</p>';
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
  saveSession(active.id, language, draft);
  const status = main.querySelector("#storage");
  if (status) status.textContent = currentStorageMessage();
}

function practiceView() {
  const p = active;
  main.innerHTML = `<div class="practice"><p class="trail"><a href="#library">Question library</a><span aria-hidden="true">/</span>${esc(p.title)}</p>
  <div class="split"><article class="panel brief" aria-label="Question">
  <span class="topics"><span class="difficulty">${esc(p.difficulty)}</span> · ${esc(p.topics.slice(0, 2).map(displayText).join(" · "))}</span>
  <h1 tabindex="-1">${esc(p.title)}</h1><a href="#editor" class="mobile-jump" id="jump">Go to editor</a>
  ${p.description
    .split(/\n\s*\n/)
    .map((t) => `<p>${inline(t)}</p>`)
    .join("")}
  ${p.diagram ? `<figure class="question-figure"><img src="./figures/${encodeURIComponent(p.id)}.svg" alt="${esc(p.diagram.alt)}"><figcaption>${esc(p.diagram.caption)}</figcaption></figure>` : ""}
  <h2>Worked examples</h2>${p.examples.map((example, i) => `<details ${i === 0 ? "open" : ""}><summary>Example ${i + 1}</summary><pre>${esc(example.input)}</pre><p>Expected <code>${esc(example.output)}</code></p><p>${inline(example.explanation)}</p></details>`).join("")}
  <h2>Constraints</h2><ul>${p.constraints.map((c) => `<li>${inline(c)}</li>`).join("")}</ul></article>
  <section aria-label="Solution workspace"><div class="panel"><div class="toolbar"><strong class="filename">solution.${languages[language][1]}</strong>
  <label class="lang"><span id="lang-label">Language</span> <select id="language" aria-labelledby="lang-label">${Object.entries(
    languages,
  )
    .map(([id, [label]]) => option(id, label, language))
    .join("")}</select></label></div>
  <label class="sr" for="editor">Solution code</label><textarea id="editor" class="editor" wrap="off" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
  <div class="editor-foot"><span id="storage" class="storage"></span><div class="actions"><button id="download" class="btn">Save file</button><button class="btn primary" id="run">Run examples</button></div></div></div>
  <section class="panel lower" aria-label="Practice feedback"><div class="lower-head"><button class="tab" id="results-tab">Test results</button><button class="tab" id="coach-tab">Practice coach</button></div>
  <div class="body" id="feedback"></div></section></section></div></div>`;
  const editor = main.querySelector("#editor");
  editor.value = draft.code;
  main.querySelector("#storage").textContent = currentStorageMessage();
  editor.oninput = () => {
    draft.code = editor.value;
    if (draft.report) draft.stale = true;
    runError = "";
    persist();
    feedback();
  };
  editor.onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      if (!request) main.querySelector("#run").click();
    }
  };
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
      new Blob([editor.value], { type: "text/plain" }),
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

function feedback() {
  const area = main.querySelector("#feedback");
  if (!area) return;
  main
    .querySelector("#results-tab")
    .setAttribute("aria-pressed", String(tab === "results"));
  main
    .querySelector("#coach-tab")
    .setAttribute("aria-pressed", String(tab === "coach"));
  const runLabel = active.cases.length === 1 ? "Run example" : "Run examples";
  main.querySelector("#run").textContent = request
    ? "Cancel run"
    : runLabel;
  if (tab === "coach") {
    const first = draft.report?.find((item) => !item.passed);
    const diagnosis =
      first && !draft.stale
        ? first.error
          ? "The example stopped before it returned a value. Which operation runs first on this input?"
          : `The example expected <code>${esc(first.expectedText ?? print(first.expected))}</code> and returned <code>${esc(first.actualText ?? print(first.actual))}</code>. Which intermediate value would you check first?`
        : "";
    const question =
      draft.report?.length && !draft.stale && !first
        ? active.followups[0]
        : "Before coding, walk through the first example. Which inputs affect the return value?";
    area.innerHTML = `<p>${diagnosis || esc(question)}</p>
      ${
        draft.hints
          ? `<ol class="coach-list">${active.hints
              .slice(0, draft.hints)
              .map((x) => `<li>${inline(x)}</li>`)
              .join("")}</ol>`
          : ""
      }
      ${draft.hints < active.hints.length ? `<button class="btn" id="hint">Show hint ${draft.hints + 1} of ${active.hints.length}</button>` : "<small>All authored hints are visible.</small>"}`;
    area.querySelector("#hint")?.addEventListener("click", () => {
      draft.hints++;
      persist();
      feedback();
      const next = area.querySelector("#hint");
      if (next) next.focus();
    });
    const current = draft;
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
  if (runError) {
    area.innerHTML = `<p class="error" role="alert">${esc(runError)}</p>`;
    return;
  }
  if (!draft.report) {
    const mode = runnerCapability(language);
    const instruction = active.cases.length === 1
      ? "Run the example to compare your output with the expected value."
      : `Run the ${active.cases.length} worked examples to compare your output with the expected values.`;
    area.innerHTML = `<p>${instruction}</p><small>${mode.requiresConsent ? "You will choose whether to send this solution to the external compiler." : "This language runs on your device."}</small>`;
    return;
  }
  if (draft.report.length !== active.cases.length) {
    area.innerHTML = '<p class="notice">This question now has different worked examples. Run the examples again.</p>';
    return;
  }
  const pass = draft.report.filter((x) => x.passed).length;
  const result = draft.report.length === 1
    ? (pass ? "Example passed" : "Example failed")
    : `${pass} of ${draft.report.length} examples passed`;
  area.innerHTML = `<p role="status" class="${pass === draft.report.length ? "pass" : "fail"}"><strong>${result}</strong></p>
  ${draft.stale ? '<p class="notice">These results belong to an earlier draft. Run the examples again.</p>' : ""}
  ${draft.report
    .map(
      (
        r,
        i,
      ) => `<details class="case" ${i === draft.report.findIndex((x) => !x.passed) ? "open" : ""}><summary>Example ${i + 1} · ${r.passed ? "Passed" : r.error ? "Execution error" : "Wrong answer"}</summary>
  <p>Input</p><pre>${esc(r.inputText ?? print(r.input))}</pre><p>Expected</p><pre>${esc(r.expectedText ?? print(r.expected))}</pre><p>${r.error ? "Error" : "Your output"}</p><pre>${esc(r.error || (r.actualText ?? print(r.actual)))}</pre></details>`,
    )
    .join("")}
  ${!draft.stale && pass !== draft.report.length ? '<button class="btn" id="discuss">Discuss failed example</button>' : ""}`;
  area.querySelector("#discuss")?.addEventListener("click", () => {
    tab = "coach";
    feedback();
    main.querySelector("#coach-tab").focus();
  });
}

async function startRun() {
  const capability = runnerCapability(language);
  if (capability.requiresConsent) {
    const dialog = document.createElement("dialog");
    dialog.className = "consent";
    dialog.innerHTML = `<h2>Run with ${esc(capability.label)}?</h2><p>This sends the current solution and public example inputs to <strong>${esc(capability.destination)}</strong> for compilation and execution.</p><div class="actions"><button class="btn" value="cancel">Cancel</button><button class="btn primary" value="run">Send code and run</button></div>`;
    document.body.append(dialog);
    for (const btn of dialog.querySelectorAll("button"))
      btn.onclick = () => dialog.close(btn.value);
    dialog.addEventListener(
      "close",
      () => {
        const accepted = dialog.returnValue === "run";
        dialog.remove();
        if (accepted && active && !request) void execute(true);
      },
      { once: true },
    );
    dialog.showModal();
  } else await execute(false);
}

async function execute(allowRemote) {
  const controller = new AbortController();
  const code = draft.code;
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
      allowRemote,
    });
    if (request !== controller) return;
    if (!Array.isArray(result) || result.length !== active.cases.length)
      throw new Error(
        "The runner returned an incomplete report. Run the examples again.",
      );
    draft.report = result;
    draft.stale = draft.code !== code;
    persist();
  } catch (e) {
    if (request === controller)
      runError = controller.signal.aborted
        ? "Run canceled. Your draft is saved."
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
  stopCoach();
  request?.abort();
  request = null;
  runError = "";
  tab = "results";
  document.querySelector("dialog.consent")?.close("cancel");
  const [id, lang] = location.hash.slice(1).split("/");
  active = undefined;
  if (catalog.some(p => p.id === id)) {
    if (!briefs.has(id)) {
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
    active = briefs.get(id);
    language = Object.hasOwn(languages, lang) ? lang : "python";
    draft = loadSession(active, language);
    persist();
    remember(active.id, language);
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
  if (active) practiceView();
  else libraryView();
  focusTitle();
  window.scrollTo(0, 0);
}

try {
  const response = await fetch("./catalog.json");
  if (!response.ok) throw new Error();
  catalog = await response.json();
  navigate();
  window.addEventListener("hashchange", navigate);
} catch {
  main.innerHTML =
    '<div class="library"><h1>Questions could not load</h1><button class="btn" id="retry">Try again</button></div>';
  main.querySelector("#retry").onclick = () => location.reload();
}
