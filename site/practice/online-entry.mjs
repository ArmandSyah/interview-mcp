export function enableOnlineInterview(base, getContext) {
  const button = document.getElementById("online-interview");
  if (!button || button.hidden) return;
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const [{ hostedAccount }, { openInterview }] = await Promise.all([
        import(new URL("hosted-coach.js", base).href),
        import(new URL("online-panel.mjs", base).href),
      ]);
      const account = await hostedAccount;
      if (!account?.interviewEnabled) throw new Error();
      openInterview(account, getContext);
    } catch {
      window.alert("Online interviews are unavailable. Reload the page to try again.");
    } finally {
      button.disabled = false;
    }
  });
}
