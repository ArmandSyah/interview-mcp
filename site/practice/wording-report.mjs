// Only the public question ID and a fixed section name belong in a report.
export function mountWordingReport(container, id, kind, copy = text => navigator.clipboard.writeText(text)) {
  const panel = document.createElement("details");
  panel.className = "wording-report";
  panel.innerHTML = "<summary>Flag unclear wording</summary><div></div>";
  panel.ontoggle = () => {
    const body = panel.querySelector("div");
    if (!panel.open) {
      body.replaceChildren();
      return;
    }
    body.innerHTML = `<p>Copy a report to share with a reviewer. The app sends nothing.</p>
      <label>Unclear section <select></select></label>
      <p><textarea readonly aria-label="Report to copy" rows="3"></textarea></p>
      <button class="btn secondary small" type="button">Copy report</button>
      <p role="status"></p>`;
    const section = body.querySelector("select");
    const preview = body.querySelector("textarea");
    const status = body.querySelector("[role=status]");
    const sections = kind === "coding"
      ? ["Instructions", "Title", "Worked examples", "Constraints", "Hint", "Test result"]
      : ["Scenario", "Title", "Requirements", "Constraints", "Follow-up", "Hint", "Worked design"];
    for (const label of sections) section.add(new Option(label));
    function update() {
      preview.value = `${id} · Unclear wording · ${section.value}`;
      status.textContent = "";
    }
    update();
    section.onchange = update;
    body.querySelector("button").onclick = async () => {
      try {
        await copy(preview.value);
        status.textContent = "Report copied. Share it only if you choose.";
      } catch {
        preview.focus();
        preview.select();
        status.textContent = "Use your device’s copy command to copy the selected report.";
      }
    };
  };
  container.append(panel);
  return () => panel.remove();
}
