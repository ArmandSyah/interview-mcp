import { currentTheme, subscribeAppearance } from './appearance';
import { languages, solutionFile, type Language } from '../shared/languages';
import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor/editor/editor.api.js';
import 'monaco-editor/languages/definitions/python/register.js';
import 'monaco-editor/languages/definitions/cpp/register.js';
import 'monaco-editor/languages/definitions/go/register.js';
import 'monaco-editor/languages/definitions/java/register.js';
import 'monaco-editor/languages/definitions/csharp/register.js';
import 'monaco-editor/languages/definitions/rust/register.js';
import 'monaco-editor/languages/definitions/javascript/register.js';
import 'monaco-editor/languages/definitions/typescript/register.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
// Monaco's Python grammar groups built-in types with keywords and function names with variables.
monaco.languages.registerTokensProviderFactory('python', {
  async create() {
    const { language } = await import('monaco-editor/languages/definitions/python/python.js');
    return {
      ...language,
      tokenizer: {
        ...language.tokenizer,
        root: [
          [/(def)([ \t]+)([a-zA-Z_]\w*)/, ['keyword', 'white', 'function']],
          [/\b(bool|bytes|complex|dict|float|frozenset|int|list|set|str|tuple)\b/, 'type'],
          ...language.tokenizer.root,
        ],
      },
    } satisfies monaco.languages.IMonarchLanguage;
  },
});

const baseThemes: Record<string, monaco.editor.BuiltinTheme> = {
  light: 'vs',
  dark: 'vs-dark',
  'hc-dark': 'hc-black',
  'hc-light': 'hc-light',
};
const definedThemes = new Set<string>();

function editorAppearance() {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  const theme = currentTheme();
  const name = `workbench-${theme}-${root.dataset.syntaxPalette ?? 'classic'}`;
  if (!definedThemes.has(name)) {
    // CSS minification can shorten hex colors. Monaco's token map requires six digits.
    const color = (variable: string) =>
      style
        .getPropertyValue(variable)
        .trim()
        .replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, '#$1$1$2$2$3$3');
    monaco.editor.defineTheme(name, {
      base: baseThemes[theme],
      inherit: true,
      rules: [
        { token: 'keyword', foreground: color('--syntax-keyword') },
        { token: 'keyword.flow', foreground: color('--syntax-keyword') },
        { token: 'string', foreground: color('--syntax-string') },
        { token: 'number', foreground: color('--syntax-number') },
        { token: 'number.hex', foreground: color('--syntax-number') },
        { token: 'comment', foreground: color('--syntax-comment') },
        { token: 'function', foreground: color('--syntax-function') },
        { token: 'type', foreground: color('--syntax-type') },
      ],
      colors: {
        'editor.background': color('--canvas'),
        'editor.foreground': color('--text'),
        'editorLineNumber.foreground': color('--secondary'),
      },
    });
    definedThemes.add(name);
  }
  return {
    theme: name,
    fontFamily: style.getPropertyValue('--editor-font').trim(),
    fontSize: Number.parseFloat(style.getPropertyValue('--editor-size')),
    lineHeight: 0,
  };
}

export function CodeEditor({
  id,
  language,
  code,
  onChange,
  onRun,
  onSave,
}: {
  id: string;
  language: Language;
  code: string;
  onChange: (code: string) => void;
  onRun: () => void;
  onSave: () => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const callbacks = useRef({ onChange, onRun, onSave });
  callbacks.current = { onChange, onRun, onSave };
  useEffect(() => {
    if (!element.current) return;
    const instance = monaco.editor.create(element.current, {
      value: '',
      language: 'python',
      ...editorAppearance(),
      automaticLayout: true,
      minimap: { enabled: false },
      padding: { top: 20, bottom: 16 },
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      tabSize: 4,
      insertSpaces: true,
      renderWhitespace: 'selection',
      bracketPairColorization: { enabled: true },
      wordWrap: 'off',
      accessibilitySupport: 'on',
      // Use Monaco's established textarea input path across Electron versions.
      editContext: false,
      ariaLabel: 'Solution editor',
    });
    editor.current = instance;
    const unsubscribe = subscribeAppearance(() => instance.updateOptions(editorAppearance()));
    const listener = instance.onDidChangeModelContent(() =>
      callbacks.current.onChange(instance.getValue()),
    );
    instance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () =>
      callbacks.current.onRun(),
    );
    instance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () =>
      callbacks.current.onSave(),
    );
    return () => {
      unsubscribe();
      listener.dispose();
      instance.dispose();
      editor.current = null;
    };
  }, []);
  useEffect(() => {
    const instance = editor.current;
    if (!instance) return;
    const uri = monaco.Uri.parse(`file:///practice/${id}/${solutionFile(language)}`);
    const model = monaco.editor.getModel(uri) ?? monaco.editor.createModel(code, language, uri);
    instance.updateOptions({ ariaLabel: languages[language][0] + ' solution editor' });
    instance.setModel(model);
    return () => {
      instance.setModel(null);
      model.dispose();
    };
  }, [id, language]);
  useEffect(() => {
    const instance = editor.current;
    if (instance && instance.getValue() !== code) {
      const selection = instance.getSelection();
      instance
        .getModel()
        ?.pushEditOperations(
          [],
          [{ range: instance.getModel()!.getFullModelRange(), text: code }],
          () => (selection ? [selection] : []),
        );
    }
  }, [code]);
  return <div className="monaco-host" ref={element} data-testid="code-editor" />;
}
