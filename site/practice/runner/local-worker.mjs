// This function is serialized into a dedicated worker owned by an opaque origin.
// Keep dependencies inside the function.
export function startWorker(stringify) {
  self.onmessage = async ({
    ports: [resultPort],
    data: { language, code, entrypoint, inputs, assets, bigintParameters },
  }) => {
    self.onmessage = null;
    const send = resultPort.postMessage.bind(resultPort);
    const errorText = (value) => String(value?.message ?? value).slice(0, 2500);
    function loadScript(name) {
      const url = URL.createObjectURL(
        new Blob([assets[name]], { type: "text/javascript" }),
      );
      try {
        importScripts(url);
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    try {
      let run;
      if (language === "python") {
        // Supply the runtime from the parent build. The worker's CSP blocks network access.
        const prefix = "https://runtime.invalid/";
        self.fetch = async (resource) => {
          const url = String(resource?.url ?? resource);
          const name = url.startsWith(prefix) ? url.slice(prefix.length) : "";
          if (!Object.hasOwn(assets, name))
            throw new Error("Runtime package is unavailable offline.");
          return new Response(assets[name], {
            headers: {
              "Content-Type": name.endsWith(".wasm")
                ? "application/wasm"
                : "application/octet-stream",
            },
          });
        };
        loadScript("pyodide.js");
        loadScript("pyodide.asm.js");
        const py = await self.loadPyodide({
          indexURL: prefix,
          stdout() {},
          stderr() {},
        });
        py.globals.set("_draft_source", code);
        py.globals.set("_entrypoint", entrypoint);
        run = (input) => {
          py.globals.set("_input_json", input);
          const result = py.runPython(
            [
              "import json as _json",
              '_namespace = {"__name__": "__practice__"}',
              'exec(compile(_draft_source, "solution.py", "exec"), _namespace)',
              "_json.dumps(_namespace[_entrypoint](*_json.loads(_input_json)), allow_nan=False)",
            ].join("\n"),
          );
          return result;
        };
      } else {
        if (language === "typescript") {
          loadScript("typescript.js");
          const output = self.ts.transpileModule(code, {
            compilerOptions: {
              target: self.ts.ScriptTarget.ES2022,
              module: self.ts.ModuleKind.None,
            },
            reportDiagnostics: true,
          });
          const issue = output.diagnostics?.find(
            (d) => d.category === self.ts.DiagnosticCategory.Error,
          );
          if (issue)
            throw new SyntaxError(
              self.ts.flattenDiagnosticMessageText(issue.messageText, "\n"),
            );
          code = output.outputText;
        }
        const createFunction = new Function(
          '"use strict";\n' + code + "\nreturn " + entrypoint + ";",
        );
        function bigints(value) {
          if (Array.isArray(value)) return value.map(bigints);
          return typeof value === "number" ? BigInt(value) : value;
        }
        run = async (input) => {
          const args = input.map((v, i) => bigintParameters.includes(i) ? bigints(v) : v);
          return stringify(await createFunction()(...args));
        };
      }
      for (const [index, input] of inputs.entries()) {
        send({ type: "start", index });
        try {
          const output = await run(input);
          if (output === undefined) throw new TypeError("The function returned undefined.");
          if (typeof output !== "string" || output.length > 100000)
            throw new RangeError("The result exceeds the sample output limit.");
          send({ type: "result", index, output });
        } catch (error) {
          send({ type: "result", index, error: errorText(error) });
        }
      }
      send({ type: "done" });
    } catch (error) {
      send({ type: "fatal", error: errorText(error) });
    }
  };
}
