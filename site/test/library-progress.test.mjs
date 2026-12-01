import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogProgress, libraryProgress, saveSession } from '../practice/state.mjs';

const prefix = 'interview-workbench:practice:v1:';
const catalog = ['first', 'second', 'third'].map(id => ({id, caseCount: 2}));
const example = {code: 'draft', report: [{passed: true}, {passed: true}]};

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
