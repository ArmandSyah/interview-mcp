import { useState } from 'react';
import { relatedQuestion } from '../../../../shared/coaching/catalog';
import { predictionLimit } from '../../../../shared/coaching/harness';
import { desktopCoachStep } from '../shared/coach';
import type { PracticeSession, Problem } from '../shared/types';

export function CasePrediction({
  session,
  busy,
  record,
  catalog,
  attemptedIds,
  openRelated,
}: {
  session: PracticeSession;
  busy: boolean;
  catalog: Problem[];
  attemptedIds: string[];
  openRelated: (id: string) => void;
  record: (runId: string, answer?: string) => void;
}) {
  const [text, setText] = useState('');
  const step = desktopCoachStep(session);
  const history = session.predictionHistory?.length ? (
    <details>
      <summary>Prediction history ({session.predictionHistory.length})</summary>
      {session.predictionHistory.map((item) => (
        <article key={item.runId}>
          <strong>Case {item.index + 1}</strong>
          <p>
            Input {item.input} · Expected {item.expected}
          </p>
          <p>
            Original run {item.runId.slice(0, 8)} returned {item.original}
          </p>
          <p>Prediction: {item.text}</p>
          {item.outcomes.map((result) => (
            <p key={result.runId}>
              Rerun {result.runId.slice(0, 8)} · {result.passed ? 'Passed' : 'Failed'} ·{' '}
              {result.actual}
            </p>
          ))}
        </article>
      ))}
    </details>
  ) : null;
  if (step.kind === 'run' || !session.runId) return history;
  const inChat =
    step.kind === 'passed' &&
    session.chat.some((item) => item.role === 'assistant' && item.text === step.question);
  if (inChat && !step.comparison) return history;
  const related =
    step.comparison &&
    relatedQuestion(session.problem, catalog, (p) => [...p.tags, ...p.pattern_tags], attemptedIds);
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
      {step.kind === 'passed' && !inChat && <p>{step.question}</p>}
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
      {history}
      {related && (
        <button className="secondary small" disabled={busy} onClick={() => openRelated(related.id)}>
          Practice {related.title}
          {related.tier === 'pro' && ' · Pro'}
        </button>
      )}
    </section>
  );
}
