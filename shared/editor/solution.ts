import * as monaco from "monaco-editor/editor/editor.api.js";
import "monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching.js";
import "monaco-editor/editor/contrib/comment/browser/comment.js";
import "monaco-editor/editor/contrib/clipboard/browser/clipboard.js";
import "monaco-editor/editor/contrib/contextmenu/browser/contextmenu.js";
import "monaco-editor/features/find/register.js";
import "monaco-editor/editor/contrib/find/browser/findController.js";
import "monaco-editor/editor/contrib/gotoError/browser/gotoError.js";
import "monaco-editor/editor/standalone/browser/quickAccess/standaloneGotoLineQuickAccess.js";
import "monaco-editor/editor/standalone/browser/quickAccess/standaloneCommandsQuickAccess.js";
import "monaco-editor/editor/contrib/hover/browser/hoverContribution.js";
import "monaco-editor/editor/contrib/indentation/browser/indentation.js";
import "monaco-editor/editor/contrib/linesOperations/browser/linesOperations.js";
import "monaco-editor/editor/contrib/suggest/browser/suggestController.js";
import "monaco-editor/editor/contrib/snippet/browser/snippetController2.js";
import "monaco-editor/editor/contrib/wordOperations/browser/wordOperations.js";
import * as python from "monaco-editor/languages/definitions/python/python.js";
import * as cpp from "monaco-editor/languages/definitions/cpp/cpp.js";
import * as go from "monaco-editor/languages/definitions/go/go.js";
import * as java from "monaco-editor/languages/definitions/java/java.js";
import * as csharp from "monaco-editor/languages/definitions/csharp/csharp.js";
import * as rust from "monaco-editor/languages/definitions/rust/rust.js";
import * as javascript from "monaco-editor/languages/definitions/javascript/javascript.js";
import * as typescript from "monaco-editor/languages/definitions/typescript/typescript.js";

const grammars = {
  python,
  cpp,
  go,
  java,
  csharp,
  rust,
  javascript,
  typescript,
};
for (const [id, { language, conf }] of Object.entries(grammars)) {
  monaco.languages.register({ id });
  // Monaco excludes brackets in strings and comments from the text these rules see.
  const commentedOpener =
    id === "python"
      ? /^\s*(?:async\s+)?(?:def|class|for|if|elif|else|while|try|with|finally|except|match|case)\b.*:\s*#|[([{]\s*#/
      : /[([{]\s*\/\//;
  monaco.languages.setLanguageConfiguration(id, {
    ...conf,
    onEnterRules: [
      ...(conf.onEnterRules ?? []),
      {
        beforeText: commentedOpener,
        action: { indentAction: monaco.languages.IndentAction.Indent },
      },
    ],
  });
  const functionRule: monaco.languages.IMonarchLanguageRule = [
    /[a-zA-Z_]\w*(?=\s*\()/,
    { cases: { "@keywords": "keyword", "@default": "function" } },
  ];
  const pythonTypes: monaco.languages.IMonarchLanguageRule[] =
    id === "python"
      ? [
          [
            /\b(bool|bytes|complex|dict|float|frozenset|int|list|set|str|tuple)\b/,
            "type",
          ],
        ]
      : [];
  monaco.languages.setMonarchTokensProvider(id, {
    ...language,
    tokenizer: {
      ...language.tokenizer,
      root: [...pythonTypes, functionRule, ...language.tokenizer.root],
    },
  });
}

// Bound synchronous scans on the editor thread. Monaco scans larger drafts in its worker.
const scanLimit = 100_000;

// Monaco stops at the first group of providers with matches. Register keywords
// alongside its wildcard provider so it also offers words from this draft.
monaco.languages.registerCompletionItemProvider("*", {
  provideCompletionItems(model, position) {
    const id = model.getLanguageId() as keyof typeof grammars;
    if (!Object.hasOwn(grammars, id)) return;
    // The worker supplies keywords that already appear in the current draft.
    const words = new Set(
      model.getValueLength() <= scanLimit
        ? model.getValue().match(/[$\p{ID_Continue}]+/gu)
        : [],
    );
    const word = model.getWordAtPosition(position);
    const replace = new monaco.Range(
      position.lineNumber,
      word?.startColumn ?? position.column,
      position.lineNumber,
      word?.endColumn ?? position.column,
    );
    const range = {
      insert: replace.setEndPosition(position.lineNumber, position.column),
      replace,
    };
    return {
      suggestions: grammars[id].language.keywords
        .filter((label: string) => !words.has(label))
        .map((label: string) => ({
          label,
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: label,
          range,
        })),
    };
  },
});

// Leave Tab and Shift+Tab to Monaco's indent commands even during completion.
monaco.editor.addKeybindingRules([
  { keybinding: monaco.KeyCode.Tab, command: "-acceptSelectedSuggestion" },
  {
    keybinding: monaco.KeyMod.Shift | monaco.KeyCode.Tab,
    command: "-acceptAlternativeSelectedSuggestion",
  },
]);

const baseThemes: Record<string, monaco.editor.BuiltinTheme> = {
  light: "vs",
  dark: "vs-dark",
  "hc-dark": "hc-black",
  "hc-light": "hc-light",
};
const definedThemes = new Set<string>();

function editorAppearance() {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  const theme = root.dataset.colorTheme ?? "light";
  const name = `workbench-${theme}-${root.dataset.syntaxPalette ?? "classic"}`;
  if (!definedThemes.has(name)) {
    // CSS minification can shorten hex colors. Monaco's token map requires six digits.
    const color = (variable: string) =>
      style
        .getPropertyValue(variable)
        .trim()
        .replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, "#$1$1$2$2$3$3");
    monaco.editor.defineTheme(name, {
      base: baseThemes[theme],
      inherit: true,
      rules: [
        { token: "keyword", foreground: color("--syntax-keyword") },
        { token: "keyword.flow", foreground: color("--syntax-keyword") },
        { token: "string", foreground: color("--syntax-string") },
        { token: "number", foreground: color("--syntax-number") },
        { token: "number.hex", foreground: color("--syntax-number") },
        { token: "comment", foreground: color("--syntax-comment") },
        { token: "function", foreground: color("--syntax-function") },
        { token: "type", foreground: color("--syntax-type") },
      ],
      colors: {
        "editor.background": color("--canvas"),
        "editor.foreground": color("--text"),
        "editorLineNumber.foreground": color("--secondary"),
      },
    });
    definedThemes.add(name);
  }
  return {
    theme: name,
    fontFamily: style.getPropertyValue("--editor-font").trim(),
    fontSize: Number.parseFloat(style.getPropertyValue("--editor-size")),
    lineHeight: 0,
  };
}

const views = new Map<string, monaco.editor.ICodeEditorViewState>();

// Use the active grammar to ignore delimiters inside strings and comments.
function checkBrackets(model: monaco.editor.ITextModel) {
  const markers: monaco.editor.IMarkerData[] = [];
  const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  const open: { char: string; line: number; column: number }[] = [];
  function mark(line: number, column: number, message: string) {
    markers.push({
      severity: monaco.MarkerSeverity.Error,
      message,
      startLineNumber: line,
      endLineNumber: line,
      startColumn: column,
      endColumn: column + 1,
    });
  }
  if (model.getValueLength() <= scanLimit) {
    const lines = monaco.editor.tokenize(
      model.getValue(),
      model.getLanguageId(),
    );
    for (const [i, tokens] of lines.entries()) {
      const text = model.getLineContent(i + 1);
      for (const [j, token] of tokens.entries()) {
        if (/comment|string|regexp|character/.test(token.type)) continue;
        const end = tokens[j + 1]?.offset ?? text.length;
        for (let k = token.offset; k < end && markers.length < 30; k++) {
          const char = text[k];
          if (pairs[char]) open.push({ char, line: i + 1, column: k + 1 });
          else if (")]}".includes(char)) {
            if (open.length && pairs[open.at(-1)!.char] === char) open.pop();
            else mark(i + 1, k + 1, "Unexpected " + char);
          }
        }
      }
    }
    for (const { line, column, char } of open.slice(0, 30))
      mark(line, column, "Missing " + pairs[char]);
  }
  monaco.editor.setModelMarkers(model, "brackets", markers);
}

export function openSolution(
  host: HTMLElement,
  options: {
    path: string;
    language: keyof typeof grammars;
    code: string;
    label: string;
    onChange: (value: string) => void;
    onRun: () => void;
    onSave: () => void;
  },
) {
  const { path, language, code, label } = options;
  const uri = monaco.Uri.from({ scheme: "file", path: "/practice/" + path });
  const model = monaco.editor.createModel(code, language, uri);
  model.updateOptions({ insertSpaces: language !== "go", tabSize: 4 });
  const editor = monaco.editor.create(host, {
    model,
    ...editorAppearance(),
    ariaLabel: label,
    automaticLayout: true,
    minimap: { enabled: false },
    padding: { top: 16, bottom: 12 },
    scrollBeyondLastLine: false,
    lineNumbersMinChars: 3,
    detectIndentation: false,
    autoIndent: "advanced",
    formatOnPaste: false,
    renderWhitespace: "selection",
    bracketPairColorization: { enabled: true },
    wordWrap: "off",
    accessibilitySupport: "on",
    editContext: false,
    wordBasedSuggestions: "currentDocument",
    // Completing a word from the middle must also replace its remaining letters.
    suggest: { insertMode: "replace" },
    // Tab always indents. Enter accepts an explicit completion.
    quickSuggestions: false,
  });
  const view = views.get(path);
  if (view) editor.restoreViewState(view);
  let exit = false;
  function keydown(event: KeyboardEvent) {
    if (event.key === "Shift") return;
    if (exit && event.key === "Tab") event.stopPropagation();
    exit = event.key === "Escape" && editor.hasTextFocus();
  }
  function reset() {
    exit = false;
  }
  host.addEventListener("keydown", keydown, true);
  host.addEventListener("focusout", reset);
  host.addEventListener("pointerdown", reset);
  editor.addCommand(
    monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
    options.onRun,
  );
  editor.addCommand(
    monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS,
    options.onSave,
  );
  const refresh = () => editor.updateOptions(editorAppearance());
  window.addEventListener("workbench-appearance", refresh);
  let timer = window.setTimeout(() => checkBrackets(model), 100);
  const listener = model.onDidChangeContent(() => {
    clearTimeout(timer);
    timer = window.setTimeout(() => checkBrackets(model), 250);
    options.onChange(model.getValue());
  });
  const step = editor.createDecorationsCollection();
  return {
    focus: () => editor.focus(),
    showStep(line?: number) {
      step.clear();
      if (!line || line > model.getLineCount()) return;
      step.set([{
        range: new monaco.Range(line, 1, line, 1),
        options: { isWholeLine: true, className: "debug-current-line" },
      }]);
      editor.revealLineInCenterIfOutsideViewport(line);
    },
    // Keep runner errors separate from local bracket checks. Several tests can
    // fail at the same source line with the same compiler message.
    setDiagnostics(
      source: "Tests" | "Custom input",
      rows: readonly {
        line?: number | null;
        error?: string | null;
        stderr?: string;
        user_stderr?: string;
      }[],
    ) {
      const markers: monaco.editor.IMarkerData[] = [];
      const seen = new Set<string>();
      for (const row of rows) {
        const line = row?.line;
        const error = row?.error;
        if (
          !line ||
          !Number.isSafeInteger(line) ||
          line < 1 ||
          line > model.getLineCount() ||
          typeof error !== "string" ||
          !error.trim()
        )
          continue;
        const details = row.stderr ?? row.user_stderr;
        const message = (
          (typeof details === "string" && details.trim()) ||
          error.trim()
        ).slice(0, 2500);
        const key = line + ":" + message;
        if (seen.has(key)) continue;
        seen.add(key);
        markers.push({
          severity: monaco.MarkerSeverity.Error,
          source,
          message,
          startLineNumber: line,
          endLineNumber: line,
          startColumn: model.getLineFirstNonWhitespaceColumn(line) || 1,
          endColumn: model.getLineMaxColumn(line),
        });
      }
      monaco.editor.setModelMarkers(model, source, markers);
    },
    reveal(line: number) {
      editor.setPosition({ lineNumber: line, column: 1 });
      editor.revealLineInCenter(line);
      editor.focus();
    },
    replace(text: string) {
      if (model.getValue() === text) return;
      const selections = editor.getSelections();
      editor.pushUndoStop();
      model.pushEditOperations(
        selections,
        [{ range: model.getFullModelRange(), text }],
        () => selections,
      );
      editor.pushUndoStop();
    },
    dispose() {
      clearTimeout(timer);
      host.removeEventListener("keydown", keydown, true);
      host.removeEventListener("focusout", reset);
      host.removeEventListener("pointerdown", reset);
      window.removeEventListener("workbench-appearance", refresh);
      const view = editor.saveViewState();
      if (view) views.set(path, view);
      listener.dispose();
      // Monaco retains file markers after disposal. A later draft can reuse the same path.
      for (const owner of ["brackets", "Tests", "Custom input"])
        monaco.editor.setModelMarkers(model, owner, []);
      editor.dispose();
      model.dispose();
    },
  };
}
