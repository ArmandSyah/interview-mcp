import { useState } from 'react';
import { predictionLimit } from '../../../../shared/coaching/harness';
import { desktopCoachStep } from '../shared/coach';
import type { PracticeSession } from '../shared/types';

export function CasePrediction({
  session,
  busy,
  record,
}: {
  session: PracticeSession;
  busy: boolean;
  record: (runId: string, answer?: string) => void;
}) {
  const [text, setText] = useState('');
  const step = desktopCoachStep(session);
  if (step.kind === 'run' || !session.runId) return null;
  const runId = session.runId;
  return (
    <section className="case-prediction" aria-label="Trace a test case">
      {step.comparison && (
        <div role="status">
          <strong>
            Case {step.comparison.index + 1} {step.comparison.passed ? 'now passes' : 'still fails'}
            .
          </strong>
          <p>Your prediction: {step.comparison.text}</p>
        </div>
      )}
      {step.kind === 'passed' && <p>{step.question}</p>}
      {step.kind === 'offer' && (
        <button className="secondary small" disabled={busy} onClick={() => record(runId)}>
          Trace case {step.index + 1}
        </button>
      )}
      {step.kind === 'predict' && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            record(runId, text);
          }}
        >
          <strong>Case {step.index + 1}</strong>
          <label htmlFor="case-prediction">{step.question}</label>
          <textarea
            id="case-prediction"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={predictionLimit}
            rows={2}
            required
          />
          <button className="secondary small" disabled={busy || !text.trim()}>
            Save prediction
          </button>
        </form>
      )}
      {step.kind === 'review' && (
        <div>
          <strong>Case {step.index + 1}</strong>
          <p>{step.question}</p>
          <p>Your prediction: {session.prediction?.text}</p>
          <p>{step.followup}</p>
          <p>Run tests after your edit to check this case again.</p>
        </div>
      )}
    </section>
  );
}
