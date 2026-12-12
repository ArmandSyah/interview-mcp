import { useState } from 'react';
import type { PracticeSession, Snapshot } from '../shared/types';

export function CustomCase({
  reveal,
  session,
  input,
  edit,
  runner,
  run,
  running,
  disabled,
}: {
  session: PracticeSession;
  reveal: (line: number) => void;
  input: string;
  edit: (input: string) => void;
  runner: Snapshot['customRunner'];
  run: (args: string) => void;
  running: boolean;
  disabled: boolean;
}) {
  const [warning, setWarning] = useState('');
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
          <button
            className="secondary small"
            disabled={disabled || !runner}
            onClick={() => {
              try {
                if (!Array.isArray(JSON.parse(input))) throw new Error();
              } catch {
                setWarning('Enter the function arguments as a JSON array.');
                return;
              }
              setWarning('');
              run(input);
            }}
          >
            Run custom input
          </button>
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
