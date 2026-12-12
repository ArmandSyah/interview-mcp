import { languages, solutionFile, type Language } from '../shared/languages';
import { useEffect, useRef } from 'react';
import { openSolution } from '../../../../shared/editor/solution';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

export function CodeEditor({
  id,
  language,
  code,
  diagnostic,
  clearDiagnostic,
  onChange,
  onRun,
  onSave,
}: {
  id: string;
  language: Language;
  code: string;
  diagnostic: { line: number } | null;
  clearDiagnostic: () => void;
  onChange: (code: string) => void;
  onRun: () => void;
  onSave: () => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const editor = useRef<ReturnType<typeof openSolution> | null>(null);
  const callbacks = useRef({ onChange, onRun, onSave });
  callbacks.current = { onChange, onRun, onSave };
  useEffect(() => {
    if (!element.current) return;
    const instance = openSolution(element.current, {
      path: id + '/' + solutionFile(language),
      language,
      code,
      label: languages[language][0] + ' solution editor',
      onChange: (text) => callbacks.current.onChange(text),
      onRun: () => callbacks.current.onRun(),
      onSave: () => callbacks.current.onSave(),
    });
    editor.current = instance;
    return () => {
      instance.dispose();
      editor.current = null;
    };
  }, [id, language]);
  useEffect(() => {
    editor.current?.replace(code);
  }, [code]);
  useEffect(() => {
    if (diagnostic) {
      editor.current?.reveal(diagnostic.line);
      clearDiagnostic();
    }
  }, [diagnostic]);
  return <div className="monaco-host" ref={element} data-testid="code-editor" />;
}
