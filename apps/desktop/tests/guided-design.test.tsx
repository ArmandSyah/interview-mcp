import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { GuidedDesign } from '../src/renderer/GuidedDesign';
import { designDigest, validateDraft } from '../src/main/design-storage';
import { emptyDesignDraft, guidedKeys, type DesignBrief } from '../src/shared/design';
import { guidedStages } from '../../../shared/design/guided.mjs';

const catalog: DesignBrief[] = JSON.parse(
  readFileSync(new URL('../../../site/practice/design/briefs.json', import.meta.url), 'utf8'),
);

it('renders every stage for every published question in the desktop interview', () => {
  expect(catalog.length).toBeGreaterThanOrEqual(136);
  for (const brief of catalog) {
    for (const step of guidedStages(brief)) {
      const draft = emptyDesignDraft();
      draft.guided = { stage: step.key, compared: [step.key], path: '', review: '' };
      const html = renderToStaticMarkup(
        <GuidedDesign
          brief={brief}
          draft={draft}
          locked={false}
          onChange={() => {}}
          onReview={() => {}}
        />,
      );
      expect(html, brief.id + '/' + step.key).toContain('Compare your reasoning');
      expect(html).toContain('aria-label="' + step.title + ' answer"');
      expect(html).toContain('aria-current="step"');
      expect(html, brief.id + '/' + step.key).toContain(
        renderToStaticMarkup(<p>{step.reference}</p>),
      );
      expect(html, brief.id + '/' + step.key).toContain(renderToStaticMarkup(<p>{step.check}</p>));
      expect(step.reference.trim()).not.toBe('');
    }
  }
});
it('gives different, explained feedback for both predictions on every published question', () => {
  for (const brief of catalog) {
    const step = guidedStages(brief).find((item) => item.key === 'review')!;
    expect(step.prediction, brief.id).toBeDefined();
    for (const choice of [true, false]) {
      const draft = emptyDesignDraft();
      draft.guided = { stage: 'review', compared: [], path: '', review: '', prediction: choice };
      const html = renderToStaticMarkup(
        <GuidedDesign
          brief={brief}
          draft={draft}
          locked={false}
          onChange={() => {}}
          onReview={() => {}}
        />,
      );
      const prediction = step.prediction!;
      expect(html, brief.id).toContain(renderToStaticMarkup(<p>{prediction.statement}</p>));
      expect(html, brief.id).toContain(
        choice === prediction.expected
          ? 'That follows from this scenario.'
          : 'Reconsider this prediction.',
      );
      expect(html, brief.id).toContain(
        renderToStaticMarkup(<span>{prediction.explanation}</span>).slice(6, -7),
      );
    }
  }
});

it('preserves old notes and their digest when only navigation changes', () => {
  const oldDraft = emptyDesignDraft();
  oldDraft.notes.tradeoffs = 'Limit may lag by 100 ms.';
  const changed = validateDraft({
    ...oldDraft,
    guided: { stage: 'path', compared: ['scope'], path: '', review: '' },
  });
  expect(changed.notes).toEqual(oldDraft.notes);
  expect(designDigest(changed)).toEqual(designDigest(oldDraft));
  changed.guided!.path = 'Gateway forwards the request to its quota owner.';
  expect(designDigest(changed)).not.toEqual(designDigest(oldDraft));
  expect(guidedStages(catalog[0]).map((s) => s.key)).toEqual(guidedKeys);
});

it('keeps a saved quota answer and compares it with the pinned limit offline', () => {
  const brief = catalog.find((item) => item.id === 'design-request-admission')!;
  const draft = emptyDesignDraft();
  draft.notes.requirements =
    'Allow 60 requests per account per minute. Both regions share that limit.';
  draft.guided = { stage: 'scope', compared: ['scope'], path: '', review: '' };
  const html = renderToStaticMarkup(
    <GuidedDesign
      brief={brief}
      draft={draft}
      locked={false}
      onChange={() => {}}
      onReview={() => {}}
    />,
  );
  expect(html).toContain(draft.notes.requirements);
  expect(html).toContain('100 requests per second across all servers');
  expect(html).toContain('How would your design work with');
});
