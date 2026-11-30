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
const editorThemes: Record<string, string> = {
  light: 'workbench-light',
  dark: 'workbench-dark',
  'hc-dark': 'hc-black',
  'hc-light': 'hc-light',
};
for (const dark of [false, true]) {
  monaco.editor.defineTheme(dark ? 'workbench-dark' : 'workbench-light', {
    base: dark ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': dark ? '#1f1f1f' : '#ffffff',
      'editor.foreground': dark ? '#cccccc' : '#3b3b3b',
      'editorLineNumber.foreground': '#6e7681',
      'editorLineNumber.activeForeground': dark ? '#cccccc' : '#171184',
    },
  });
}

function editorAppearance() {
  const style = getComputedStyle(document.documentElement);
  return {
    theme: editorThemes[currentTheme()],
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
