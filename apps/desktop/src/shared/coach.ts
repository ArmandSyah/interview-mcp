import { z } from 'zod';
import { nextCoachStep, type CoachStep } from '../../../../shared/coaching/harness';
import { parseTestReport } from './test-report';
import type { PracticeSession, TestCase } from './types';

// The service creates a run ID only after it accepts the grader's completed report.
function currentReport(session: PracticeSession) {
  if (
    !session.result ||
    session.resultStale !== false ||
    session.examplesUpdated ||
    !session.runId ||
    !session.draftRevision ||
    session.testedRevision !== session.draftRevision ||
    (session.testedCode !== undefined && session.testedCode !== session.code)
  )
    return;
  try {
    return {
      runId: session.runId,
      report: parseTestReport(session.result, session.attemptId, session.problem.id),
    };
  } catch {
    return;
  }
}

export function desktopCoachStep(session: PracticeSession): CoachStep<TestCase> {
  if (!session.result) return { kind: 'run', reason: 'missing' };
  const current = currentReport(session);
  if (!current) return { kind: 'run', reason: 'stale' };
  return nextCoachStep(
    session.problem.id,
    current.runId,
    current.report.tests,
    session.prediction,
    {
      count: session.passingRuns,
      followups: session.followups,
      history: session.predictionHistory,
    },
  );
}

const exampleReport = z.object({
  public_example: z.object({
    case_index: z.number().int().min(0).max(4095),
    input: z.string(),
    expected: z.string(),
    actual: z.string().min(1).max(2048),
    outcome: z.enum(['passed', 'wrong_answer', 'execution_error']),
  }),
});

// Older reports have no public example. Never substitute a private grading case.
export function latestPublicResult(session: PracticeSession, code: string) {
  if (code !== session.code || code !== session.testedCode) return;
  const result = exampleReport.safeParse(currentReport(session)?.report);
  if (!result.success) return;
  const { case_index, ...example } = result.data.public_example;
  return { caseIndex: case_index, ...example };
}

export const DISCUSS_FAILED_CASE =
  'Help me trace the first failed case. If expected and actual values are shown for a wrong answer, name one concrete difference between them. Then ask me to trace one intermediate step in my draft.';
