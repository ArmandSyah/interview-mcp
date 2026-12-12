import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogProgress, exampleValues, libraryProgress, loadSession, saveSession } from '../practice/state.mjs';

const prefix = 'interview-workbench:practice:v1:';
const cases = [{input: [1], expected: 4}, {input: [2], expected: 7}];
const catalog = ['first', 'second', 'third'].map(id => ({id, caseCount: 2, exampleValues: cases.map(exampleValues)}));
const example = {code: 'draft', report: cases.map(row => ({...row, passed: true}))};

test('the library reads only saved drafts and keeps progress across languages', () => {
  const items = new Map([
    [prefix + 'first/javascript', JSON.stringify(example)],
    [prefix + 'first/python', JSON.stringify({...example, stale: true})],
    [prefix + 'second/go', JSON.stringify({...example, report: [{passed: true}]})],
    [prefix + 'third/rust', 'broken record'],
    [prefix + 'deleted/python', '{}'],
    ['unrelated', 'unrelated'],
  ]);
  const reads = [];
  globalThis.localStorage = {
    length: items.size,
    key: i => [...items.keys()][i],
    getItem(key) { reads.push(key); return items.get(key); },
  };
  try {
    const progress = catalogProgress(catalog);
    assert.deepEqual(progress.get('first'), {language:'python', status:'Examples passed'});
    assert.deepEqual(progress.get('second'), {language:'go', status:'In progress'});
    assert.deepEqual(progress.get('third'), {language:'python', status:'Not started'});
    assert.deepEqual(reads, ['first/python','first/javascript','second/go','third/rust'].map(k => prefix + k));
    assert.deepEqual(libraryProgress(catalog[0]), progress.get('first'));
  } finally { delete globalThis.localStorage; }
});

test('an unavailable storage area still reports drafts saved in this tab', () => {
  globalThis.localStorage = {
    get length() { throw new Error('Storage unavailable'); },
    setItem() { throw new Error('Storage unavailable'); },
  };
  try {
    saveSession('second', 'typescript', {...example});
    assert.deepEqual(catalogProgress(catalog).get('second'), {language:'typescript', status:'Examples passed'});
  } finally { delete globalThis.localStorage; }
});

test('the complete catalog is discoverable through familiar topics and raw tag aliases', async () => {
  const { questionIndex, searchTerm } = await import('../practice/topics.mjs');
  const { default: catalog } = await import('../practice/catalog.json', { with: {type: 'json'} });
  const labels = new Set();
  for (const question of catalog) {
    const indexed = questionIndex(question);
    assert.ok(indexed.labels.size, question.id + ' must be reachable through a filter');
    for (const label of indexed.labels) labels.add(label);
    for (const tag of question.topics) assert.ok(indexed.searchText.includes(searchTerm(tag)), question.id + ' ' + tag);
    if (question.topics.some(tag => ['1d dp','1d dynamic programming','1 d dynamic programming'].includes(searchTerm(tag)))) {
      assert.ok(indexed.labels.has('1D dynamic programming'), question.id);
      assert.ok(indexed.searchText.includes('one dimensional dynamic programming'), question.id);
    }
  }
  assert.ok(labels.size < 30);
});

import { hasVariants, mixedPractice, patternOf, relatedQuestion, taskId, variants } from '../../shared/coaching/catalog.ts';
import bank from '../practice/catalog.json' with { type: 'json' };

test('both clients show one entry per reviewed task and preserve each variant', () => {
  const all = bank.map(p => p.id);
  assert.equal(variants.size, 12);
  assert.equal(taskId('0097-suffix-rule-firewall'), '0057-prefix-rule-router');
  assert.equal(taskId('0149-schema-edit-cost'), '0070-milestone-sync-deletions');
  for (const [id, {primary, difference}] of variants) {
    assert.ok(all.includes(id) && all.includes(primary), id + ' → ' + primary);
    assert.ok(!variants.has(primary) && difference.trim(), id);
    const alone = bank.filter(p => p.id === id);
    assert.equal(hasVariants(alone), false);
    assert.deepEqual(mixedPractice(alone, p => p), alone, id);
  }
  const main = mixedPractice(bank, p => p);
  assert.equal(main.length, all.length - variants.size);
  assert.equal(hasVariants(main), false);
  assert.equal(new Set(main.map(p => taskId(p.id))).size, main.length);
  assert.deepEqual(mixedPractice(bank, p => p, true).map(p => p.id).sort(), all);
  const desktop = bank.map(({id, pattern}) => ({id, pattern_tags: [pattern]}));
  assert.deepEqual(mixedPractice(desktop, p => p).map(p => p.id), main.map(p => p.id));
  for (const rows of [main, ...['Easy','Medium','Hard'].map(level =>
    mixedPractice(bank.filter(p => p.difficulty === level), p => p))]) {
    for (let i = 1; i < rows.length; i++) {
      assert.notEqual(patternOf(rows[i-1]), patternOf(rows[i]), rows[i-1].id + ' → ' + rows[i].id);
    }
  }
});

test('every coding question has a related recommendation with a new pattern and task', () => {
  for (const p of bank) {
    const next = relatedQuestion(p, bank, item => item.topics);
    assert.ok(next && !variants.has(next.id), p.id);
    assert.notEqual(taskId(next.id), taskId(p.id), p.id);
    assert.notEqual(patternOf(next), patternOf(p), p.id + ' → ' + next.id);
    const third = relatedQuestion(next, bank, item => item.topics, [p.id, next.id]);
    assert.ok(third && !variants.has(third.id), next.id);
    const path = [p.id, next.id, third.id];
    assert.equal(new Set(path.map(taskId)).size, 3, path.join(' → '));
    assert.notEqual(patternOf(third), patternOf(next), path.join(' → '));
  }
});

test('a saved variant counts as an attempt on its main task without removing the last recommendation', () => {
  for (const [id, {primary}] of variants) {
    const current = {id:'current', pattern:'current', tags:['a','b']};
    const main = {id:primary, pattern:'other', tags:['a','b']};
    const fresh = {id:'fresh', pattern:'other', tags:['a']};
    const list = [current, main, fresh];
    const recommend = seen => relatedQuestion(current, list, item => item.tags, seen);
    assert.equal(recommend([]), main, id);
    assert.equal(recommend([id]), fresh, id);
    assert.equal(recommend([primary]), fresh, id);
    assert.equal(recommend([id, fresh.id]), main, id);
  }
});

test('due reviews keep their original identity and schedule even if a pattern must move first', () => {
  const rows = ['b', 'a', 'a', 'a', 'c'].map((pattern, i) =>
    ({problem: {id: String(i), pattern}, due_at: i}));
  const before = structuredClone(rows);
  const mixed = mixedPractice(rows, row => row.problem);
  assert.deepEqual(mixed.map(row => row.due_at), [1, 0, 2, 4, 3]);
  assert.deepEqual(rows, before);
  for (const [id, {primary}] of variants) {
    const due = [{problem:{id}, due_at:1}, {problem:{id:primary}, due_at:2}];
    assert.deepEqual(mixedPractice(due, row => row.problem), [due[1]], id);
    assert.deepEqual(mixedPractice(due.slice(0, 1), row => row.problem), [due[0]], id);
    assert.deepEqual(mixedPractice(due, row => row.problem, true), due, id);
  }
});

test('the library and editor agree when the last passing run used different code', () => {
  const problem = {id: 'edited', hints: [], cases, caseCount: 2};
  const saved = {...example, attemptId: 'a', revision: 'b'};
  for (const [run, stale] of [
    [{revision: 'b', code: 'earlier'}, true],
    [{revision: 'a'}, true],
    [{revision: 'b'}, false],
    [{revision: 'b', code: 'draft'}, false],
  ]) {
    saveSession(problem.id, 'go', {...saved, run});
    const session = loadSession(problem, 'go');
    assert.equal(session.stale, stale, JSON.stringify(run));
    assert.equal(session.code, saved.code);
    assert.deepEqual(session.report, saved.report);
    assert.equal(libraryProgress(problem).status, stale ? 'In progress' : 'Examples passed');
  }
});

test('changed or reordered examples require another run without losing saved work', () => {
  const saved = {
    ...example, attemptId: 'a', revision: 'b', run: {revision: 'b', code: 'draft'},
    prediction: {text: 'four'}, history: [{text: 'previous prediction'}],
  };
  saveSession('changed', 'go', saved);
  assert.equal(libraryProgress({id: 'changed', caseCount: 2}).status, 'In progress', 'count alone cannot confirm a pass');
  for (const [label, current, stale] of [
    ['unchanged', cases, false],
    ['new input', [{input: [3], expected: 4}, cases[1]], true],
    ['new expected value', [{input: [1], expected: 5}, cases[1]], true],
    ['new order', cases.toReversed(), true],
  ]) {
    const problem = {id: 'changed', hints: [], cases: current};
    const index = {id: problem.id, caseCount: current.length, exampleValues: current.map(exampleValues)};
    const session = loadSession(problem, 'go');
    assert.equal(session.stale, stale, label);
    assert.equal(catalogProgress([index]).get(problem.id).status, stale ? 'In progress' : 'Examples passed', label);
    for (const key of ['code', 'report', 'prediction', 'history']) {
      assert.deepEqual(session[key], saved[key], label + ' ' + key);
    }
  }
});

test('the library and editor distinguish large integers in saved results', () => {
  const id = 'large';
  const value = 9007199254740993n;
  const report = [{input: [String(value)], inputText: '[' + value + ']', expected: String(value), expectedText: String(value), passed: true}];
  saveSession(id, 'python', {code: 'draft', report});
  for (const [input, expected, stale] of [[value, value, false], [value - 1n, value, true], [value, value - 1n, true]]) {
    const cases = [{input: [input], expected}];
    const index = {id, caseCount: 1, exampleValues: cases.map(exampleValues)};
    assert.equal(loadSession({id, cases, hints: []}, 'python').stale, stale);
    assert.equal(libraryProgress(index).status, stale ? 'In progress' : 'Examples passed');
  }
});
