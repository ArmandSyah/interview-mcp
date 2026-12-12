import type { DesignSummary } from '../shared/design';
import type { Problem, Snapshot } from '../shared/types';

// An older installation may have saved the attempt before this question moved to Pro.
export function questionAccess(snapshot: Snapshot, problem: Problem | DesignSummary) {
  const pro = problem.tier === 'pro';
  const offlinePro = pro && snapshot.settings.offlineMode;
  const designId =
    offlinePro && 'time_budget_minutes' in problem
      ? [...snapshot.designSessions].reverse().find((s) => s.problem_id === problem.id)?.id
      : undefined;
  const saved =
    offlinePro &&
    ('pattern_tags' in problem
      ? snapshot.sessions.some((s) => s.problem.id === problem.id)
      : !!designId);
  return {
    label: problem.title + (pro ? ' · Pro' : '') + (saved ? ' · Saved copy' : ''),
    locked: offlinePro && !saved,
    browser: pro && !offlinePro && snapshot.settings.connection === 'local',
    designId,
  };
}
