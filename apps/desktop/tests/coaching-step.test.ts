import { expect, it } from 'vitest';
import { desktopCoachStep } from '../src/shared/coach';
import type { PracticeSession } from '../src/shared/types';
import { testReport } from './test-report-fixture';

const result = testReport('attempt', 'question');
const session: PracticeSession = {
  problem: { id: 'question', title: 'Question', difficulty: 'easy', tags: [], pattern_tags: [] },
  attemptId: 'attempt',
  code: '',
  description: '',
  chat: [],
  result,
  resultStale: false,
  submitted: false,
  hintDepth: 0,
  updatedAt: 1,
  runId: 'run',
  draftRevision: 'rev',
  testedRevision: 'rev',
};

function decide(expected: unknown, actual: unknown, error: string | null = null) {
  return desktopCoachStep({
    ...session,
    result: { ...result, tests: [{ ...result.tests[0], expected, actual, error }] },
  });
}

it.each([
  [true, false, 'boolean-condition', 'expected answer is true'],
  [[], [42], 'empty-array', 'empty result'],
  [[12, 13], [12], 'array-length', 'has 2 entries'],
  [[[1, 2], [4]], [[1, 2], [9]], 'first-array-difference', 'index 1'],
  [2, 3, 'one-unit-difference', 'one above'],
  [-10, -20, 'numeric-result', 'less than'],
  [Number.MAX_SAFE_INTEGER + 1, 1, 'intermediate-value', 'intermediate value'],
  [null, false, 'intermediate-value', 'intermediate value'],
])('chooses a question from the graded values %j and %j', (expected, actual, id, phrase) => {
  const step = decide(expected, actual);
  expect(step).toMatchObject({ kind: 'offer', promptId: id });
  if (step.kind === 'offer') expect(step.question).toContain(phrase);
});

it('keeps a runtime failure ahead of a value comparison', () => {
  expect(decide([1], [], 'Exception')).toMatchObject({ promptId: 'first-failing-operation' });
});
