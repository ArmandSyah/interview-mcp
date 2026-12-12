export function enableOnlineInterview(base, getContext) {
  const button = document.getElementById("online-interview");
  if (!button || button.hidden) return;
  button.addEventListener("click", () => open("examples"));
  button.addEventListener("submit-code", () => open("submit"));
  async function open(mode) {
    if (button.disabled) return;
    const context = getContext();
    button.disabled = true;
    try {
      const [{ hostedAccount }, { openInterview }] = await Promise.all([
        import(new URL("hosted-coach.js", base).href),
        import(new URL("online-panel.mjs", base).href),
      ]);
      const account = await hostedAccount("interviewEnabled");
      if (!account?.interviewEnabled) throw new Error();
      const current = getContext();
      if (mode === "submit" && (!current || current.questionId !== context?.questionId ||
          current.language !== context.language || current.code !== context.code)) return;
      openInterview(account, getContext, (kind, id) => {
        const destination = new URL(kind === "design" ? "design/" : "./", base);
        destination.hash = encodeURIComponent(id) + (kind === "coding" ? "/" + (getContext()?.language || "python") : "");
        location.assign(destination);
      }, mode);
    } catch {
      window.alert("Online interviews are unavailable. Reload the page to try again.");
    } finally {
      button.disabled = false;
    }
  }
}
