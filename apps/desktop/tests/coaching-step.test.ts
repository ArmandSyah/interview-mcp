import { existsSync, readFileSync } from 'node:fs';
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

it('asks for a rerun when the draft differs from the tested code at the same revision', () => {
  const code = 'return 2';
  const current = {
    ...session,
    code,
    testedCode: code,
    result: testReport(session.attemptId, session.problem.id, true),
  };
  expect(desktopCoachStep(current).kind).toBe('passed');
  expect(desktopCoachStep({ ...current, testedCode: undefined }).kind).toBe('passed');
  const edited = { ...current, code: 'return 0' };
  expect(desktopCoachStep(edited)).toEqual({ kind: 'run', reason: 'stale' });
  expect(desktopCoachStep({ ...edited, result })).toEqual({ kind: 'run', reason: 'stale' });
});

it('keeps a runtime failure ahead of a value comparison', () => {
  expect(decide([1], [], 'Exception')).toMatchObject({ promptId: 'first-failing-operation' });
});

it('asks different questions after two passing runs for every coding problem', () => {
  const catalog: { id: string }[] = JSON.parse(
    readFileSync('../../site/practice/catalog.json', 'utf8'),
  );
  for (const { id } of catalog) {
    const catalogFile = `../../problems/catalog/${id}.json`;
    const source = existsSync(catalogFile) ? catalogFile : `../../problems/examples/${id}.json`;
    const {
      test_cases: { python: cases },
      follow_up_questions: followups,
    }: {
      test_cases: { python: { input: unknown[]; expected: unknown }[] };
      follow_up_questions: string[];
    } = JSON.parse(readFileSync(source, 'utf8'));
    const tests = cases.map((row, index) => ({
      ...result.tests[0],
      ...row,
      index,
      passed: true,
      actual: row.expected,
    }));
    const current = {
      ...session,
      problem: { ...session.problem, id },
      followups,
      result: {
        ...result,
        problem_id: id,
        tests,
        tests_total: tests.length,
        tests_passed: tests.length,
        all_passed: true,
      },
    };
    const original = structuredClone(current);
    const questions = tests.map(({ index }) => {
      const step = desktopCoachStep({ ...current, passingRuns: index + 1 });
      expect(step, id).toMatchObject({ kind: 'passed', index });
      if (step.kind === 'passed') return step.question;
    });
    expect(questions[0], id).not.toEqual(questions[1]);
    expect(desktopCoachStep(current), id).toMatchObject({ kind: 'passed', question: questions[0] });
    expect(desktopCoachStep({ ...current, passingRuns: tests.length + 1 }), id).toMatchObject({
      kind: 'passed',
      question: followups[0],
    });
    expect(current, id).toEqual(original);
  }
});
