# Browser sample runner

`runnerCapability(language)` reports the execution mode, service label, destination, and consent requirement. The practice page uses these fields before each run.

`runSamples({ problem, language, code, signal, allowRemote })` runs the public examples for one draft. Each case has positional `input` arguments and an `expected` JSON value. Each result includes `input`, `expected`, `actual`, and `passed`. A failed execution adds `error`. Canceling or losing the service rejects the promise. The caller can cancel with an `AbortSignal`.

## In the browser

JavaScript, TypeScript, and Python execute in a dedicated worker inside a temporary frame with an opaque origin. The page supplies the draft and inputs through a private message channel. The worker cannot access the page's storage. Its content security policy blocks network connections.

The build bundles TypeScript and Pyodide at the versions in the site lockfile. TypeScript reports transpilation errors. Python includes the bundled standard library. The parent enforces a four-second limit per case and a 60-second limit for the entire local run, including runtime loading. The browser manages memory. The page checks returned JSON values against the public examples. [Pyodide documentation](https://pyodide.org/en/stable/)

For the first Python or TypeScript run, connect to the internet so the browser can download the language files. Later runs can work offline while the browser keeps those files in its cache. JavaScript uses the worker included with the page.

## On Wandbox

C++, C#, Go, Java, and Rust require `allowRemote: true`. Each run sends one source file with all public inputs to Wandbox over HTTPS. The generated program calls the entry point once per example in the same process. The client omits credentials and referrer data. It sends `save: false` and skips the permalink API. A canceled request can still finish on the provider. The browser waits up to 95 seconds. Provider availability and limits can change. [Wandbox](https://github.com/melpon/wandbox) · [Wandbox API specification](https://github.com/melpon/wandbox/blob/a35482ab21d74dc48d00dd6e735dfdf94a2fa063/kennel/API.md)

## Tests

Run these commands from the site directory. Supply a URL that serves the built practice page and its adjacent `runner/` directory. The live Wandbox check sends a public exercise and an intentionally incomplete test draft. Append language IDs to check individual compilers.

```sh
node practice/runner/index.test.mjs
node practice/runner/browser.test.mjs http://localhost:8000/practice/
node practice/runner/wandbox.test.mjs http://localhost:8000/practice/
```
