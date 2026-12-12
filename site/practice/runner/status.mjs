// The public gateway can report its routes. Only the signed-in grading panel
// checks the queue worker. Direct examples use a different private service.
export function watchRunner(online, language, pro, show) {
  let controller, unsubscribe;
  function stop() {
    controller?.abort();
    unsubscribe?.();
    unsubscribe = undefined;
  }
  async function check() {
    stop();
    if (!online || online.hidden) {
      show({
        message:
          "Online runs are disabled on this site. Save your file to run it elsewhere.",
      });
      return;
    }
    if (!navigator.onLine) {
      show({
        message: "Offline. Reconnect to run code. You can still edit and save.",
      });
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    show({ message: "Checking online runs…" });
    try {
      const res = await fetch(
        new URL("../../api/code-runs?status", import.meta.url),
        {
          mode: "same-origin",
          redirect: "error",
          credentials: "omit",
          cache: "no-store",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
        },
      );
      if (
        !res.ok ||
        !res.headers.get("Content-Type")?.includes("application/json")
      )
        throw Error();
      const routes = await res.json();
      const examples = routes.examples === true && !pro;
      const submissions = routes.submissions === true;
      if (!examples && !submissions) throw Error();
      const { hostedAccount } = await import("../hosted-coach.js");
      const account = await hostedAccount("interviewEnabled");
      if (signal.aborted) return;
      if (!account) throw Error();
      const update = (owner) => {
        if (signal.aborted) return;
        const detail = examples
          ? "Hosted examples · Confirm before sharing."
          : pro
            ? "Use Online interview for Pro examples."
            : "Direct examples are unavailable.";
        if (!owner) {
          show({
            submissionRoute: submissions,
            message:
              "Sign in to run code online." + (examples ? "" : " " + detail),
            label: "Sign in to run",
            onClick: () => online.click(),
          });
          return;
        }
        show({
          message:
            language +
            " · " +
            detail +
            (submissions
              ? " Submit checks grading availability."
              : " Online grading is unavailable."),
          examples,
          submissions,
          ...(!examples && !pro && { label: "Check again", onClick: check }),
        });
      };
      if (account.observeIdentity)
        unsubscribe = account.observeIdentity(update);
      else update(await account.identity());
    } catch {
      if (!signal.aborted)
        show({
          message: "Online runs are unavailable. You can still edit and save.",
          label: "Check again",
          onClick: check,
        });
    }
  }
  window.addEventListener("offline", check);
  window.addEventListener("online", check);
  void check();
  return () => {
    stop();
    window.removeEventListener("offline", check);
    window.removeEventListener("online", check);
  };
}
