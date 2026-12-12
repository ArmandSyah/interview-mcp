import { nextCoachStep, type CoachStep } from '../../../../shared/coaching/harness';
import { parseTestReport } from './test-report';
import type { PracticeSession, TestCase } from './types';

// The service creates a run ID only after it accepts the grader's completed report.
export function desktopCoachStep(session: PracticeSession): CoachStep<TestCase> {
  if (!session.result) return { kind: 'run', reason: 'missing' };
  if (
    session.resultStale !== false ||
    session.examplesUpdated ||
    !session.runId ||
    !session.draftRevision ||
    session.testedRevision !== session.draftRevision
  )
    return { kind: 'run', reason: 'stale' };
  try {
    const run = parseTestReport(session.result, session.attemptId, session.problem.id);
    return nextCoachStep(session.problem.id, session.runId, run.tests, session.prediction, {
      count: session.passingRuns,
      followups: session.followups,
    });
  } catch {
    return { kind: 'run', reason: 'stale' };
  }
}

export const DISCUSS_FAILED_CASE =
  'Help me trace the first failed case. If expected and actual values are shown for a wrong answer, name one concrete difference between them. Then ask me to trace one intermediate step in my draft.';
