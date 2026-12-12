import { parseExactJSON, exactJSONString } from "./runner/exact-json.mjs";
import { notePilot } from "./pilot.mjs";
import { runSamples } from "./runner/index.mjs";

// Custom runs never advance a score, prediction, or coaching turn.
export function mountCustomCase(host, { problem, language, draft, persist, editor }) {
  const form = host.querySelector("form");
  const input = form.querySelector("textarea");
  const status = host.querySelector('[role="status"]');
  const result = host.querySelector(".custom-result");
  const run = form.querySelector("button");
  const rerun = document.createElement("button");
  rerun.type = "button";
  rerun.disabled = true;
  rerun.className = "btn";
  rerun.textContent = "Rerun saved input";
  rerun.setAttribute("aria-describedby", "runner-note");
  let ready = false;
  const sample = exactJSONString(problem.cases[0].input);
  let controller;
  let dialog;
  input.placeholder = sample;
  input.value = draft.customInput ?? sample;
  input.oninput = () => {
    draft.customInput = input.value;
    persist();
  };
  form.querySelector("label").textContent = "Arguments as a JSON array · " +
    problem.params.map(p => p.name).join(", ");
  function display() {
    const saved = draft.customRun;
    if (!saved) return;
    result.replaceChildren();
    renderResult(result, saved);
    if (draft.previousCustomRun) {
      const previous = document.createElement("details");
      const title = document.createElement("summary");
      title.textContent = "Previous custom result";
      previous.append(title);
      renderResult(previous, draft.previousCustomRun);
      result.append(previous);
    }
  }
  function renderResult(container, saved) {
    const previous = container !== result;
    function row(title, text) {
      const label = document.createElement("strong");
      label.textContent = title;
      const pre = document.createElement("pre");
      pre.textContent = text;
      container.append(label, pre);
    }
    const current = saved.revision === draft.revision && saved.code === draft.code;
    if (!previous) editor.setDiagnostics?.("Custom input", current ? [saved] : []);
    if (!previous && !current) {
      const stale = document.createElement("p");
      stale.className = "notice";
      stale.textContent = "This result belongs to an earlier draft.";
      result.append(stale);
    }
    row("Input", saved.input);
    if (!previous) {
      rerun.onclick = () => confirmRun(saved.input);
      result.append(rerun);
    }
    if (saved.expected !== undefined) row("Expected", saved.expected);
    row(saved.error ? "Error" : "Your output", saved.error || saved.output);
    if (saved.stdout) row("Standard output", saved.stdout);
    if (saved.stderr) row("Standard error", saved.stderr);
    if (!previous && saved.line && current && editor.reveal) {
      const jump = document.createElement("button");
      jump.className = "linkbtn";
      jump.textContent = "Go to line " + saved.line;
      jump.onclick = () => editor.reveal(saved.line);
      result.append(jump);
    }
    const source = document.createElement("details");
    const title = document.createElement("summary");
    title.textContent = "Code used for this run";
    const code = document.createElement("pre");
    code.textContent = saved.code;
    source.append(title, code);
    container.append(source);
  }
  async function execute(customInput, code, revision) {
    const pending = new AbortController();
    controller = pending;
    rerun.disabled = true;
    run.textContent = "Cancel custom run";
    status.textContent = "Running custom input…";
    const inputText = exactJSONString(customInput);
    const example = problem.cases.find(item => exactJSONString(item.input) === inputText);
    try {
      const report = await runSamples({
        problem, language, code, customInput, allowRemote: true, signal: pending.signal,
      });
      pending.signal.throwIfAborted();
      if (!host.isConnected) return;
      if (report?.length !== 1) throw new Error("The runner did not return one result.");
      const [row] = report;
      draft.previousCustomRun = row.error ? draft.customRun : undefined;
      draft.customRun = {
        code, revision, input: inputText, expected: example && exactJSONString(example.expected),
        output: row.actualText ?? exactJSONString(row.actual), error: row.error,
        stdout: row.user_stdout, stderr: row.user_stderr,
        line: Number.isSafeInteger(row.line) && row.line > 0 ? row.line : undefined,
      };
      if (persist()) notePilot("run", problem.id, language);
      display();
      status.textContent = row.error ? "The custom run failed." : "Custom run complete.";
    } catch (error) {
      status.textContent = pending.signal.aborted ? "Custom run canceled." : error.message;
    } finally {
      controller = undefined;
      run.disabled = rerun.disabled = !ready;
      run.textContent = "Run custom input";
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    if (controller) return controller.abort();
    confirmRun(input.value);
  };
  function confirmRun(argumentsText) {
    if (!ready || dialog || controller) return;
    if (!navigator.onLine) {
      status.textContent = "Reconnect to run custom input. Your draft is still in the editor.";
      return;
    }
    let args;
    try {
      args = parseExactJSON(argumentsText);
    } catch {
      status.textContent = "Enter a valid JSON array. Example " + sample;
      return;
    }
    if (!Array.isArray(args) || args.length !== problem.params.length) {
      status.textContent = "Enter an array with " + problem.params.length + " arguments. Example " + sample;
      return;
    }
    const {code, revision} = draft;
    const prompt = document.createElement("dialog");
    dialog = prompt;
    prompt.className = "consent run-consent";
    prompt.setAttribute("aria-labelledby", "custom-consent");
    prompt.innerHTML = '<form method="dialog"><h2 id="custom-consent">Run custom input?</h2>' +
      '<p>Interview Workbench runs the selected code and inputs in a temporary microVM on its server.</p>' +
      '<pre></pre><details><summary>Review code</summary><pre></pre></details>' +
      '<div class="actions"><button class="btn" value="cancel">Cancel</button>' +
      '<button class="btn primary" value="run">Run in isolated VM</button></div></form>';
    prompt.querySelector("pre").textContent = exactJSONString(args);
    prompt.querySelector("details pre").textContent = code;
    document.body.append(prompt);
    prompt.onclose = () => {
      dialog = undefined;
      prompt.remove();
      if (prompt.returnValue === "run" && ready && host.isConnected) void execute(args, code, revision);
    };
    prompt.showModal();
  }
  display();
  return {
    display,
    setEnabled(enabled) {
      ready = enabled;
      run.disabled = !controller && !enabled;
      rerun.disabled = !!controller || !enabled;
    },
    retry(row) {
      host.open = true;
      if (controller || dialog) {
        run.focus();
        return;
      }
      input.value = row.inputText ?? exactJSONString(row.input);
      input.oninput();
      input.focus();
      if (ready) form.requestSubmit();
    },
    dispose() {
      controller?.abort();
      dialog?.close("cancel");
    },
  };
}
