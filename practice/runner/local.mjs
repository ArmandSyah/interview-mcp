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
      worker.onmessage = (e) => port.postMessage(e.data);
      worker.onerror = (e) =>
        port.postMessage({
          type: "fatal",
          error: e.message || "The sample worker stopped.",
        });
      port.onmessage = () => {
        worker.terminate();
        URL.revokeObjectURL(url);
      };
      worker.postMessage(event.data.input);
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
      if (data?.type === "start" && data.index === results.length) {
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
        data?.type === "result" &&
        data.index === results.length &&
        results.length < cases.length
      ) {
        results.push(
          Object.hasOwn(data, "error")
            ? { error: String(data.error) || "The function raised an error." }
            : { actual: parseExactJSON(data.output) },
        );
      } else if (data?.type === "done" && results.length === cases.length) {
        finish();
      } else if (data?.type === "fatal") {
        finish(new Error(String(data.error)));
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
