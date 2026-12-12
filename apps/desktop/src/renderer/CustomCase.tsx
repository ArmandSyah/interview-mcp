import { useEffect, useState } from 'react';
import type { DebugRecording, PracticeSession, Snapshot } from '../shared/types';
import { DebugSteps } from './DebugSteps';

export function CustomCase({
  reveal,
  session,
  input,
  edit,
  runner,
  run,
  debug,
  highlight,
  running,
  disabled,
}: {
  session: PracticeSession;
  reveal: (line: number) => void;
  input: string;
  edit: (input: string) => void;
  runner: Snapshot['customRunner'];
  run: (args: string) => void;
  debug: (args: string, show: (result: DebugRecording) => void) => void;
  highlight: (line?: number) => void;
  running: boolean;
  disabled: boolean;
}) {
  const [warning, setWarning] = useState('');
  const [recording, setRecording] = useState<{
    result: DebugRecording;
    input: string;
    code: string;
  }>();
  useEffect(() => setRecording(undefined), [session.code, input, runner]);
  function start(trace: boolean) {
    try {
      if (!Array.isArray(JSON.parse(input))) throw new Error();
    } catch {
      setWarning('Enter the function arguments as a JSON array.');
      return;
    }
    setWarning('');
    if (trace) debug(input, (result) => setRecording({ result, input, code: session.code }));
    else run(input);
  }
  if (recording && recording.input === input && recording.code === session.code)
    return (
      <DebugSteps
        recording={recording.result}
        input={input}
        highlight={highlight}
        close={() => setRecording(undefined)}
      />
    );
  function renderResult(result: NonNullable<PracticeSession['customRun']>, previous = false) {
    const matching = session.result?.tests.find(
      (test) => JSON.stringify(test.input) === result.input,
    );
    return (
      <div className="test-detail">
        {!previous &&
          (result.revision !== session.draftRevision || result.code !== session.code) && (
            <p className="stale-badge">This result belongs to an earlier draft.</p>
          )}
        <div>
          <span>Input</span>
          <code>{result.input}</code>
        </div>
        {!previous && (
          <button
            className="secondary small"
            disabled={disabled || !runner || running}
            onClick={() => run(result.input)}
          >
            Rerun saved input
          </button>
        )}
        {matching && (
          <div>
            <span>Expected</span>
            <code>{JSON.stringify(matching.expected)}</code>
          </div>
        )}
        {result.error ? (
          <div>
            <span>Error</span>
            <pre className="test-error">{result.error}</pre>
          </div>
        ) : (
          <div>
            <span>Actual</span>
            <code>{result.output}</code>
          </div>
        )}
        {result.stdout && (
          <div>
            <span>Output</span>
            <pre>{result.stdout}</pre>
          </div>
        )}
        {result.stderr && (
          <div>
            <span>Standard error</span>
            <pre>{result.stderr}</pre>
          </div>
        )}
        {!previous &&
          result.line &&
          result.code === session.code &&
          result.revision === session.draftRevision && (
            <button className="secondary small" onClick={() => reveal(result.line!)}>
              Go to line {result.line}
            </button>
          )}
        <details>
          <summary>Code used for this run</summary>
          <pre>{result.code}</pre>
        </details>
      </div>
    );
  }
  return (
    <div className="custom-case">
      <label htmlFor="custom-input">Function arguments as a JSON array</label>
      <textarea
        id="custom-input"
        rows={2}
        maxLength={100000}
        value={input}
        placeholder="Example for two arguments: [[2, -1, 4, 3], 2]"
        spellCheck={false}
        onChange={(event) => {
          edit(event.target.value);
          setWarning('');
        }}
      />
      <div>
        {running ? (
          <button
            className="secondary small"
            onClick={() => void window.interview.cancelCustomCase()}
          >
            Cancel custom run
          </button>
        ) : (
          <>
            <button
              className="secondary small"
              disabled={disabled || !runner}
              onClick={() => start(false)}
            >
              Run custom input
            </button>
            {runner && (session.language ?? 'python') === 'python' && (
              <button className="secondary small" disabled={disabled} onClick={() => start(true)}>
                Debug custom input
              </button>
            )}
          </>
        )}
        <small>
          {runner === 'bundled'
            ? 'Bundled Python · Offline · No grade'
            : runner === 'piston'
              ? 'Local Piston · No grade'
              : 'Open a local workspace with a supported runner to run custom inputs.'}
        </small>
      </div>
      {warning && <p role="alert">{warning}</p>}
      {session.customRun && renderResult(session.customRun)}
      {session.previousCustomRun && (
        <details>
          <summary>Previous custom result</summary>
          {renderResult(session.previousCustomRun, true)}
        </details>
      )}
    </div>
  );
}
