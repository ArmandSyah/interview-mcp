import { parseExactJSON, exactJSONString } from "./exact-json.mjs";
import { startWorker } from "./local-worker.mjs";

const runtimeFiles = {
  javascript: [],
  typescript: ["typescript.js"],
  python: [
    "pyodide.js",
    "pyodide.asm.js",
    "pyodide.asm.wasm",
    "python_stdlib.zip",
    "pyodide-lock.json",
  ],
};

// The opaque frame owns the worker. It receives only the current draft and sample inputs.
function attachWorker() {
  addEventListener(
    "message",
    (event) => {
      if (event.source !== parent || event.ports.length !== 1) return;
      const port = event.ports[0];
      const url = URL.createObjectURL(
        new Blob([event.data.source], { type: "text/javascript" }),
      );
      const worker = new Worker(url);
      // Only the runtime holds the result port. Ignore ordinary worker messages.
      const results = new MessageChannel();
      results.port1.onmessage = (e) => port.postMessage(e.data);
      worker.onerror = (e) =>
        port.postMessage({
          type: "fatal",
          error: e.message || "The sample worker stopped.",
        });
      port.onmessage = () => {
        results.port1.close();
        worker.terminate();
        URL.revokeObjectURL(url);
      };
      worker.postMessage(event.data.input, [results.port2]);
    },
    { once: true },
  );
}

export async function runLocal(language, entrypoint, code, cases, signal, bigintParameters = []) {
  const bounded = AbortSignal.any([
    AbortSignal.timeout(60000),
    ...(signal ? [signal] : []),
  ]);
  const entries = await Promise.all(
    runtimeFiles[language].map(async (name) => {
      const response = await fetch(new URL("vendor/" + name, import.meta.url), {
        signal: bounded,
        credentials: "omit",
      });
      if (!response.ok)
        throw new Error("Cannot load " + name + ". Reload and try again.");
      return [name, await response.arrayBuffer()];
    }),
  ).catch((error) => {
    bounded.throwIfAborted();
    if (navigator.onLine || !(error instanceof TypeError)) throw error;
    const name = language === "python" ? "Python" : "TypeScript";
    throw new Error(name + " is unavailable offline. Reconnect and run the examples again.", { cause: error });
  });
  bounded.throwIfAborted();
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.referrerPolicy = "no-referrer";
    const nonce = crypto.randomUUID().replaceAll("-", "");
    const csp = `default-src 'none'; script-src 'nonce-${nonce}' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'`;
    frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="${csp}"><script nonce="${nonce}">(${attachWorker.toString()})();<\/script>`;
    const pipe = new MessageChannel();
    const results = [];
    let timer;
    let settled = false;
    let running = false;
    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      bounded.removeEventListener("abort", abort);
      pipe.port1.postMessage("stop");
      pipe.port1.close();
      frame.remove();
      if (error) reject(error);
      else resolve(results);
    }
    function abort() {
      finish(bounded.reason);
    }
    bounded.addEventListener("abort", abort, { once: true });
    pipe.port1.onmessage = ({ data }) => {
      if (settled) return;
      if (data?.type === "start" && !running && data.index === results.length && results.length < cases.length) {
        running = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          const remaining = cases.length - results.length;
          for (let i = 0; i < remaining; i++) {
            results.push({
              error:
                i === 0
                  ? "Time limit exceeded (4 seconds)."
                  : "Skipped after the time limit.",
            });
          }
          finish();
        }, 4000);
      } else if (
        running && data?.type === "result" &&
        data.index === results.length &&
        results.length < cases.length
      ) {
        clearTimeout(timer);
        running = false;
        try {
          if (typeof data.error === "string" && data.error.length <= 2500)
            results.push({ error: data.error || "The function raised an error." });
          else if (typeof data.output === "string" && data.output.length <= 100000)
            results.push({ actual: parseExactJSON(data.output) });
          else throw new Error();
        } catch {
          finish(new Error("The sample worker returned an invalid result."));
        }
      } else if (data?.type === "done" && results.length === cases.length) {
        finish();
      } else if (data?.type === "fatal" && typeof data.error === "string") {
        finish(new Error(data.error.slice(0, 2500)));
      } else {
        finish(new Error("The sample worker returned an unexpected message."));
      }
    };
    frame.onload = () => {
      const input = {
        language,
        entrypoint,
        code,
        inputs: cases.map((c) => language === "python" ? exactJSONString(c.input) : c.input),
        bigintParameters,
        assets: Object.fromEntries(entries),
      };
      frame.contentWindow.postMessage(
        { source: "(" + startWorker.toString() + ")(" + exactJSONString.toString() + ");", input },
        "*",
        [pipe.port2, ...entries.map((e) => e[1])],
      );
    };
    document.body.append(frame);
  });
}
