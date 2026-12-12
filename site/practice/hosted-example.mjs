import { exactJSONString } from "./runner/exact-json.mjs";

const prompts = {
  "last-adjacent-pair": "Which adjacent pair did your loop inspect last?",
  "intermediate-value": "Which intermediate value would you check first?",
  "first-failing-operation":
    "Which operation do you expect to fail first on this input?",
  "boundary-check":
    "Which boundary in this example would you check before the next step?",
};
let dispose;
export function stopHostedExample() {
  dispose?.();
  dispose = undefined;
}

export async function versionOf(problem) {
  const fields = problem.examples.map(({ input, output }) => [input, output]);
  const cases = problem.cases.map(({ input, expected }) => [input, expected]);
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(exactJSONString([fields, cases])),
  );
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function renderHostedExample(
  container,
  { problem, language, session, step, save },
) {
  stopHostedExample();
  const failed = ["offer", "predict", "review"].includes(step.kind);
  if (!failed && !session.hostedTurns?.length) return;
  const mounted = new AbortController();
  let pending, unsubscribe;
  dispose = () => {
    mounted.abort();
    pending?.abort();
    unsubscribe?.();
  };
  const account = await import("./hosted-coach.js")
    .then((m) => m.hostedAccount("exampleEnabled"))
    .catch(() => null);
  if (
    mounted.signal.aborted ||
    !container.isConnected ||
    !account?.exampleEnabled
  )
    return;
  const revision = session.revision;
  const runId = session.run?.id;
  unsubscribe = account.observeIdentity((userId) => {
    pending?.abort();
    const token = Symbol();
    container.hostedIdentity = token;
    let controller;
    let preview;
    let message = "";
    const current = () =>
      !mounted.signal.aborted &&
      container.isConnected &&
      revision === session.revision &&
      session.run?.id === runId;
    container.replaceChildren();
    if (!userId || !current()) return;
    const records = (session.hostedTurns ??= []);
    let turn = records.find((t) => t?.owner === userId);
    function element(tag, text, parent = container) {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    }
    function button(text, action) {
      const node = element("button", text);
      node.type = "button";
      node.className = "btn";
      node.onclick = action;
      return node;
    }
    function draw() {
      if (!current()) return;
      container.replaceChildren();
      if (!turn && !failed) return;
      element("h3", "Hosted example coaching");
      if (turn?.state === "ready" && Object.hasOwn(prompts, turn.promptId)) {
        element("p", prompts[turn.promptId]);
        if (turn.answer) element("p", "Your prediction: " + turn.answer);
        if (turn.revision !== revision || turn.runId !== runId)
          element("p", "This question belongs to an earlier run.");
        else if (!turn.answer) {
          const label = element(
            "label",
            "Your prediction for the hosted question",
          );
          const field = element("textarea", "", label);
          field.maxLength = 1500;
          button("Save prediction on this device", () => {
            if (!field.value.trim()) return;
            turn.answer = field.value.trim();
            save();
            draw();
          });
        }
      }
      if (turn?.state === "running") {
        element(
          "p",
          "This shared turn is pending. You can reopen it after you leave.",
        );
        if (!controller)
          button("Check shared turn", () =>
            request({ operation: "read", turnId: turn.id }),
          );
        button("Cancel shared turn", () =>
          request({ operation: "cancel", turnId: turn.id }),
        );
      } else if (
        failed &&
        (!turn || turn.runId !== runId || turn.state !== "ready")
      ) {
        if (!preview)
          button("Ask the hosted coach", async () => {
            const actualText =
              step.row.actualText ?? exactJSONString(step.row.actual) ?? "null";
            if (!step.row.error && actualText.length > 256) {
              message =
                "This output exceeds the sharing limit. Use the local coach for this example.";
              draw();
              return;
            }
            const catalogVersion = await versionOf(problem);
            if (!current() || !container.isConnected || !activeIdentity())
              return;
            preview = {
              operation: "start",
              turnId: crypto.randomUUID(),
              localAttemptId: session.attemptId,
              draftRevision: revision,
              testedRevision: session.run.revision,
              problemId: problem.id,
              language,
              catalogVersion,
              exampleIndex: step.index,
              shareExample: true,
              ...(step.row.error
                ? { outcome: "execution_error" }
                : { outcome: "wrong_answer", actualText }),
            };
            draw();
          });
        else {
          element(
            "p",
            "Your account service will send this public example reference and its reported result to AWS. One shared turn uses one coaching request.",
          );
          const allowance = element("p", "Checking your review allowance…");
          account.allowance(userId, "reviews", AbortSignal.timeout(5000)).then(
            text => { allowance.textContent = text; },
            () => { allowance.textContent = "Review allowance unavailable."; },
          );
          element("pre", JSON.stringify(preview, null, 2));
          button("Share this example", () => {
            turn = {
              owner: userId,
              id: preview.turnId,
              revision,
              runId,
              state: "running",
            };
            const old = records.findIndex((t) => t?.owner === userId);
            if (old < 0) records.push(turn);
            else records[old] = turn;
            save();
            const payload = preview;
            preview = null;
            void request(payload);
          });
          button("Keep this example on my device", () => {
            preview = null;
            draw();
          });
        }
      }
      if (message) element("p", message).setAttribute("role", "status");
    }
    function activeIdentity() {
      return container.hostedIdentity === token;
    }
    async function request(payload) {
      controller?.abort();
      const call = new AbortController();
      pending = controller = call;
      message = "";
      draw();
      try {
        const result = await account.turn(userId, payload, call.signal);
        if (
          call.signal.aborted ||
          !activeIdentity() ||
          !current() ||
          turn.id !== payload.turnId
        )
          return;
        if (
          !["missing", "failed"].includes(result.state) &&
          (result.turnId !== turn.id || result.draftRevision !== turn.revision)
        )
          throw new Error("Invalid hosted turn.");
        if (
          !["ready", "running", "canceled", "missing", "failed"].includes(
            result.state,
          )
        )
          throw new Error("Unknown hosted turn.");
        if (
          result.state === "ready" &&
          (result.promptVersion !== 1 ||
            !Object.hasOwn(prompts, result.promptId))
        )
          throw new Error("Unknown hosted question.");
        turn.state = result.state;
        turn.promptId = result.promptId;
        if (turn.state === "failed")
          message =
            "The hosted coach could not finish. The local coach is available.";
        if (turn.state === "missing")
          message = "The account service has no receipt for this turn.";
        if (turn.state === "canceled") message = "Shared turn canceled.";
        save();
      } catch (error) {
        if (!call.signal.aborted && activeIdentity() && current())
          message = error.message;
      } finally {
        if (controller === call && activeIdentity() && !call.signal.aborted) {
          controller = undefined;
          draw();
        }
      }
    }
    draw();
  });
}
