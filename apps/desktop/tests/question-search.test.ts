import { expect, it } from 'vitest';
import { matchesQuestionSearch } from '../src/renderer/question-search';

it('finds renamed questions by their current and previous titles without matching unrelated IDs', () => {
  const question = { id: '0008-alert-leaderboard', title: 'Top K IDs by Score', tags: [] };
  expect(matchesQuestionSearch(question, 'Top Alerts by Score')).toBe(true);
  expect(matchesQuestionSearch(question, 'top k ids')).toBe(true);
  expect(matchesQuestionSearch({ ...question, id: 'other' }, 'Top Alerts by Score')).toBe(false);
});
