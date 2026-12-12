import { previousTitles } from '../../../../shared/coaching/previous-titles';
import type { Problem } from '../shared/types';

function searchText(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[\s_-]+/g, ' ');
}

export function matchesQuestionSearch(
  problem: Pick<Problem, 'id' | 'title' | 'tags'> & Partial<Pick<Problem, 'pattern_tags'>>,
  query: string,
) {
  const fields = [
    problem.title,
    previousTitles.get(problem.id),
    ...problem.tags,
    ...(problem.pattern_tags ?? []),
    problem.id,
  ];
  return searchText(fields.join(' ')).includes(searchText(query));
}
