import { useEffect, useState } from 'react';
import type { DebugRecording } from '../shared/types';

export function DebugSteps({
  recording,
  input,
  highlight,
  close,
}: {
  recording: DebugRecording;
  input: string;
  highlight: (line?: number) => void;
  close: () => void;
}) {
  const [index, move] = useState(0);
  const [breakpoint, setBreakpoint] = useState('');
  const { steps, truncated, output, error, stderr } = recording;
  const step = steps[index];
  const next = steps.findIndex((entry, i) => i > index && entry.line === Number(breakpoint));
  useEffect(() => {
    highlight(step?.line);
    return () => highlight(undefined);
  }, [step, highlight]);
  return (
    <section className="debug-steps" aria-label="Recorded execution">
      <div className="debug-controls">
        {step && (
          <>
            <strong role="status">
              Step {index + 1} of {steps.length} · Line {step.line}
            </strong>
            <button className="secondary small" disabled={!index} onClick={() => move(index - 1)}>
              Step back
            </button>
            <button
              className="secondary small"
              disabled={index + 1 === steps.length}
              onClick={() => move(index + 1)}
            >
              Step forward
            </button>
          </>
        )}
        <button className="secondary small" onClick={close}>
          Close debugger
        </button>
      </div>
      {step ? (
        <>
          <div className="debug-controls">
            <label>
              Breakpoint line{' '}
              <input
                type="number"
                min="1"
                value={breakpoint}
                onChange={(event) => setBreakpoint(event.target.value)}
              />
            </label>
            <button className="secondary small" disabled={next < 0} onClick={() => move(next)}>
              Continue to breakpoint
            </button>
            {breakpoint && next < 0 && <span role="status">No later step on this line.</span>}
          </div>
          <p>Values before the highlighted statement ran. Some variables may be unavailable.</p>
          {truncated && (
            <p role="status">
              The recording omits some values or steps because it reached a limit.
            </p>
          )}
          <table aria-label="Local variables">
            <thead>
              <tr>
                <th scope="col">Variable</th>
                <th scope="col">Value</th>
              </tr>
            </thead>
            <tbody>
              {step.locals.map(({ name, value }, i) => (
                <tr key={i}>
                  <th scope="row">
                    <code>{name}</code>
                  </th>
                  <td>
                    <code>{value}</code>
                  </td>
                </tr>
              ))}
              {!step.locals.length && (
                <tr>
                  <td colSpan={2}>No local variables yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      ) : (
        <p role="status">The runner recorded no steps. Check the function and its arguments.</p>
      )}
      <p>
        Input <code>{input}</code>
      </p>
      {error ? (
        <pre className="test-error">{stderr || error}</pre>
      ) : (
        <p>
          Return value <code>{output}</code>
        </p>
      )}
    </section>
  );
}
