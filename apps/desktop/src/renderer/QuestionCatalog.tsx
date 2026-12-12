import { hasVariants, mixedPractice, variants } from '../../../../shared/coaching/catalog';
import { questionAccess } from './question-access';
import { matchesQuestionSearch } from './question-search';
import { useLayoutEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Snapshot } from '../shared/types';
import { Modal } from './Modal';
import './question-catalog.css';

type Props = {
  snapshot: Snapshot;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSelect: (id: string) => void;
};

export function VariantNote({
  snapshot,
  id,
  disabled,
  onSelect,
}: Pick<Props, 'snapshot' | 'onSelect'> & { id: string; disabled: boolean }) {
  const variant = variants.get(id);
  const primary = variant && snapshot.problems.find((p) => p.id === variant.primary);
  if (!primary) return null;
  const main = questionAccess(snapshot, primary);
  return (
    <small className="variant-note">
      Variant of{' '}
      <button
        disabled={disabled || main.locked}
        aria-label={`Open main question ${main.label}`}
        onClick={() => onSelect(primary.id)}
      >
        {main.label}
      </button>
      . {variant.difference}
    </small>
  );
}

function topicLabel(value: string) {
  return value.replace(/[-_]/g, ' ');
}

export function QuestionCatalog({ snapshot, busy, error, onClose, onSelect }: Props) {
  const unavailable = busy || snapshot.connection !== 'connected';
  const searchInput = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => searchInput.current?.focus(), []);
  const [includeVariants, setIncludeVariants] = useState(false);
  const [search, setSearch] = useState('');
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState('');
  const [progress, setProgress] = useState('');
  const rows = snapshot.problems.map((problem) => {
    const attempts = snapshot.sessions.filter((item) => item.problem.id === problem.id);
    return {
      problem,
      topics: [...new Set([...problem.tags, ...problem.pattern_tags])],
      status: attempts.some((item) => item.submitted)
        ? 'Submitted'
        : attempts.length
          ? 'In progress'
          : 'Not started',
    };
  });
  const topics = [...new Set(rows.flatMap((row) => row.topics))].sort();
  const topicRows = topic ? rows.filter((row) => row.topics.includes(topic)) : rows;
  const matches = topicRows.filter(
    ({ problem, status }) =>
      (!level || problem.difficulty === level) &&
      (!progress || status === progress) &&
      matchesQuestionSearch(problem, search),
  );
  const focused = Boolean(search.trim() || topic || progress);
  const visible = focused ? matches : mixedPractice(matches, (row) => row.problem, includeVariants);
  const reset = () => {
    setSearch('');
    setTopic('');
    setLevel('');
    setProgress('');
    searchInput.current?.focus();
  };
  return (
    <Modal
      className="question-catalog"
      aria-labelledby="question-library-title"
      onDismiss={onClose}
      canDismiss={!busy}
    >
      <header>
        <div>
          <h2 id="question-library-title">Question library</h2>
          <p>
            {topicRows.filter((row) => row.status === 'Submitted').length} of {topicRows.length}{' '}
            submitted{topic && ` in ${topicLabel(topic)}`}
          </p>
        </div>
        <button
          className="icon-button"
          aria-label="Close question library"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <div className="catalog-controls">
        <label className="catalog-search">
          <Search aria-hidden="true" size={16} />
          <input
            ref={searchInput}
            aria-label="Search the question library"
            placeholder="Search by title, topic, or ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label>
          <span id="catalog-topic-label">Topic</span>
          <select
            aria-labelledby="catalog-topic-label"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          >
            <option value="">All topics</option>
            {topics.map((item) => (
              <option key={item} value={item}>
                {topicLabel(item)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span id="catalog-level-label">Difficulty</span>
          <select
            aria-labelledby="catalog-level-label"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          >
            <option value="">Any difficulty</option>
            {['easy', 'medium', 'hard'].map((item) => {
              const count = rows.filter(({ problem }) => problem.difficulty === item).length;
              return (
                <option value={item} key={item} disabled={!count}>
                  {item[0].toUpperCase() + item.slice(1)} ({count})
                </option>
              );
            })}
          </select>
        </label>
        <label>
          <span id="catalog-progress-label">Practice status</span>
          <select
            aria-labelledby="catalog-progress-label"
            value={progress}
            onChange={(e) => setProgress(e.target.value)}
          >
            <option value="">Any status</option>
            {['Not started', 'In progress', 'Submitted'].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="catalog-count">
        <span role="status">
          {visible.length} {visible.length === 1 ? 'question' : 'questions'}
        </span>
        {!focused && hasVariants(matches.map((row) => row.problem)) && (
          <button className="catalog-clear" onClick={() => setIncludeVariants(!includeVariants)}>
            {includeVariants ? 'Hide variants' : 'Show variants'}
          </button>
        )}
        {(search || topic || level || progress) && (
          <button className="catalog-clear" onClick={reset}>
            Clear filters
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="catalog-scroll">
        {visible.length ? (
          <table>
            <thead>
              <tr>
                <th>Question</th>
                <th>Difficulty</th>
                <th>Practice status</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ problem, status, topics }) => {
                const access = questionAccess(snapshot, problem);
                return (
                  <tr key={problem.id}>
                    <td>
                      <button
                        disabled={unavailable || access.locked}
                        onClick={() => onSelect(problem.id)}
                      >
                        {access.label}
                      </button>
                      <VariantNote
                        snapshot={snapshot}
                        id={problem.id}
                        disabled={unavailable}
                        onSelect={onSelect}
                      />
                      <small>{topics.map(topicLabel).join(' · ')}</small>
                    </td>
                    <td>
                      <span className={`difficulty ${problem.difficulty}`}>
                        {problem.difficulty}
                      </span>
                    </td>
                    <td>{status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="catalog-empty">
            {rows.length
              ? 'No questions match these filters.'
              : snapshot.connection === 'connected'
                ? 'This catalog has no questions.'
                : 'Connect the practice engine to load your questions.'}
          </p>
        )}
      </div>
    </Modal>
  );
}
