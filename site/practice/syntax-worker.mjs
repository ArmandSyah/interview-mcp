import hljs from "highlight.js/lib/core";
import python from "highlight.js/lib/languages/python";
import cpp from "highlight.js/lib/languages/cpp";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import csharp from "highlight.js/lib/languages/csharp";
import rust from "highlight.js/lib/languages/rust";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";

for (const [name, grammar] of Object.entries({ python, cpp, go, java, csharp, rust, javascript, typescript })) {
  hljs.registerLanguage(name, grammar);
}

self.onmessage = ({ data: { language, code } }) => {
  self.postMessage(hljs.highlight(code, { language, ignoreIllegals: true }).value);
};
