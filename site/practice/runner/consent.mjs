// The account that shows its allowance must also authorize the run.
export function confirmRun({ code, input }, onClose) {
  const dialog = document.createElement("dialog");
  dialog.className = "consent run-consent";
  dialog.setAttribute("aria-labelledby", "run-title");
  dialog.innerHTML = '<form method="dialog"><h2 id="run-title"></h2>' +
    '<p>Interview Workbench sends your solution and question ID to its server. A temporary virtual machine runs the code. Each new run counts toward your limit.</p>' +
    '<details><summary>Review code</summary><pre></pre></details>' +
    '<p role="status">Checking your run allowance…</p>' +
    '<div class="actions"><button class="btn" value="cancel">Cancel</button>' +
    '<button class="btn primary" value="run" disabled>Run in isolated VM</button></div></form>';
  dialog.querySelector("h2").textContent = input === undefined
    ? "Run examples on the server?" : "Run custom input on the server?";
  dialog.querySelector("details pre").textContent = code;
  if (input !== undefined) {
    const args = document.createElement("pre");
    args.textContent = input;
    dialog.querySelector("details").before("Custom arguments to send", args);
  }
  const status = dialog.querySelector('[role="status"]');
  const controller = new AbortController();
  let consent;
  dialog.onclose = () => {
    controller.abort();
    dialog.remove();
    onClose(dialog.returnValue === "run" ? consent : undefined);
  };
  document.body.append(dialog);
  dialog.showModal();
  async function check() {
    try {
      const { hostedAccount } = await import("../hosted-coach.js");
      const account = await hostedAccount("interviewEnabled");
      const owner = await account?.identity();
      if (!dialog.open) return;
      if (!owner) {
        status.textContent = "Sign in from Online interview to run code.";
        return;
      }
      consent = { account, owner };
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
      status.textContent = await account.allowance(owner, "runs", signal);
    } catch {
      status.textContent = consent
        ? "Run allowance unavailable. The server checks your limit before execution."
        : "Could not verify your account. Close this window and try again.";
    }
    if (dialog.open && consent) dialog.querySelector('[value="run"]').disabled = false;
  }
  void check();
  return dialog;
}
