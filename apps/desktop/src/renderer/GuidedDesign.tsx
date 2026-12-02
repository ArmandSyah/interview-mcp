import { designRequirementFeedback, guidedStages } from '../../../../shared/design/guided.mjs';
import {
  guidedNoteKeys,
  type DesignBrief,
  type DesignDraft,
  type GuidedKey,
} from '../shared/design';

type Props = {
  brief: DesignBrief;
  draft: DesignDraft;
  locked: boolean;
  onChange: (value: DesignDraft) => void;
  onReview: () => void;
  readOnlyStage?: GuidedKey;
  onReadOnlyStage?: (key: GuidedKey) => void;
};

export function GuidedDesign({
  brief,
  draft,
  locked,
  onChange,
  onReview,
  readOnlyStage,
  onReadOnlyStage,
}: Props) {
  const progress: NonNullable<DesignDraft['guided']> = draft.guided ?? {
    stage: 'scope',
    compared: [],
    path: '',
    review: '',
  };
  const stages = guidedStages(brief);
  const key = locked ? (readOnlyStage ?? progress.stage) : progress.stage;
  const index = stages.findIndex((step) => step.key === key);
  const stage = stages[index];
  const separate = key === 'path' || key === 'review';
  const answer = separate ? progress[key] : draft.notes[guidedNoteKeys[key]];
  const compared = progress.compared.includes(key);
  const feedback = compared ? designRequirementFeedback(brief, answer) : null;
  const move = (key: GuidedKey) => {
    if (locked) onReadOnlyStage?.(key);
    else onChange({ ...draft, guided: { ...progress, stage: key } });
  };
  function edit(text: string) {
    const guided = { ...progress, compared: progress.compared.filter((item) => item !== key) };
    if (separate) onChange({ ...draft, guided: { ...guided, [key]: text } });
    else onChange({ ...draft, guided, notes: { ...draft.notes, [guidedNoteKeys[key]]: text } });
  }
  return (
    <section className="guided-design" aria-label="Guided interview">
      <nav aria-label="Interview stages">
        {stages.map((step) => (
          <button
            className="secondary small"
            aria-current={step.key === key ? 'step' : undefined}
            key={step.key}
            onClick={() => move(step.key)}
          >
            {step.title}
          </button>
        ))}
      </nav>
      <p className="muted">
        Step {index + 1} of {stages.length}
      </p>
      <h1>{stage.title}</h1>
      <p>{stage.context}</p>
      <label>
        <strong>{stage.prompt}</strong>
        <textarea
          aria-label={stage.title + ' answer'}
          maxLength={5000}
          value={answer}
          disabled={locked}
          onChange={(event) => edit(event.target.value)}
        />
      </label>
      <div className="guided-actions">
        <button
          className="secondary small"
          disabled={
            locked ||
            (!answer.trim() &&
              !(key === 'path' && draft.scene.elements.some((element) => !element.isDeleted))) ||
            compared
          }
          onClick={() =>
            onChange({ ...draft, guided: { ...progress, compared: [...progress.compared, key] } })
          }
        >
          Compare answer
        </button>
        {index < stages.length - 1 ? (
          <button className="primary small" onClick={() => move(stages[index + 1].key)}>
            Next step
          </button>
        ) : (
          <button className="primary small" disabled={locked} onClick={onReview}>
            Review checkpoint
          </button>
        )}
      </div>
      {stage.prediction && (
        <fieldset className="guided-prediction">
          <legend>Check a prediction</legend>
          <p>{stage.prediction.statement}</p>
          <div className="guided-actions">
            {([true, false] as const).map((choice) => (
              <button
                key={String(choice)}
                className="secondary small"
                disabled={locked}
                aria-pressed={progress.prediction === choice}
                onClick={() => onChange({ ...draft, guided: { ...progress, prediction: choice } })}
              >
                {choice ? 'Agree' : 'Disagree'}
              </button>
            ))}
          </div>
          <div aria-live="polite">
            {progress.prediction !== undefined && (
              <p>
                <strong>
                  {progress.prediction === stage.prediction.expected
                    ? 'That follows from this scenario.'
                    : 'Reconsider this prediction.'}
                </strong>{' '}
                {stage.prediction.explanation}
              </p>
            )}
          </div>
        </fieldset>
      )}
      <div aria-live="polite">
        {compared && (
          <section className="guided-feedback">
            <h2>Compare your reasoning</h2>
            <p>{feedback?.observation ?? stage.check}</p>
            <p>{feedback?.question ?? stage.reference}</p>
          </section>
        )}
      </div>
    </section>
  );
}
