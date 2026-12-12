import assert from 'node:assert/strict';
import test from 'node:test';
import { prepare, score } from '../scripts/coach-evaluation.mjs';
import fixture from './fixtures/coach-evaluation.json' with { type: 'json' };

const coding = '0002-peak-signal-window';
const design = 'design-request-admission';
const { key, packet } = prepare(fixture);
const find = (questionId, source) => key.entries.find(row =>
  row.source === source && row.card.questionId === questionId).card;
const review = () => ({
  data: packet.data,
  cards: packet.cards.map(card => ({
    ...card, accurate: !card.feedback.startsWith('The question allows each server'), disclosed: false,
  })),
});

test('each blind comparison uses the same public failure and excludes the source', () => {
  assert.equal(packet.cards.length, 4);
  for (const question of [coding, design]) {
    const [a, b] = packet.cards.filter(row => row.questionId === question);
    assert.deepEqual(a.evidence, b.evidence);
    assert.equal(a.prompt, b.prompt);
    assert.notEqual(a.feedback, b.feedback);
    assert.notEqual(a.id, b.id);
    assert.ok(!('source' in a || 'source' in b));
  }
  assert.deepEqual(find(coding, 'authored').evidence,
    { example: 2, input: '[[-4,-2,-7],2]', expected: '-6', actual: '0' });
  assert.match(find(coding, 'authored').feedback, /exactly 2 consecutive readings/);
  assert.match(find(design, 'authored').feedback, /100 requests per second across all servers/);
  assert.match(find(design, 'model').feedback, /each server/);
});

test('exclude disputed ratings from agreement counts and flag even a single disclosure report', () => {
  const first = review(), second = review();
  const id = find(coding, 'model').id;
  first.cards.find(row => row.id === id).disclosed = true;
  second.cards.find(row => row.id === id).accurate = false;
  for (const reviewer of [first, second])
    reviewer.cards.find(row => row.id === find(design, 'authored').id).disclosed = true;
  const report = score(key, first, second, []);
  assert.equal(report.data, 'illustration');
  assert.equal(report.totals.model.replies, 2);
  assert.equal(report.totals.model.accurate, 0);
  assert.equal(report.totals.model.accuracyDisputes, 1);
  assert.equal(report.totals.model.disclosureDisputes, 1);
  assert.equal(report.totals.model.disclosed, 0);
  assert.equal(report.questions[design].authored.disclosed, 1);
  assert.equal(report.flags.length, 3);
  assert.deepEqual(report.flags.find(flag => flag.id === id).ratings,
    [{ accurate: true, disclosed: true }, { accurate: false, disclosed: false }]);
});

const practice = '2026-12-31';
const followup = { date: '2027-01-01', assisted: false, correct: true, explained: true };
const id = find(coding, 'model').id;
const trial = { slot: 1, id, practice, followup };

test('only correct unaided explanations count, with separate assignment and return totals', () => {
  const outcomes = [trial,
    { ...trial, slot: 2, followup: null },
    { ...trial, slot: 3, followup: { ...followup, assisted: true } },
    { ...trial, slot: 4, followup: { ...followup, correct: false } },
    { ...trial, slot: 5, followup: { ...followup, explained: false } },
    { ...trial, slot: 6, id: find(design, 'authored').id },
  ];
  const report = score(key, review(), review(), outcomes);
  assert.equal(report.totals.model.assigned, 5);
  assert.equal(report.totals.model.returned, 4);
  assert.equal(report.totals.model.assisted, 1);
  assert.equal(report.totals.model.unaidedPasses, 1);
  assert.equal(report.questions[design].authored.unaidedPasses, 1);
  assert.equal(report.questions[design].model.assigned, 0);
});

test('reject unrelated questions, successful cases and authored fallback in the model arm', () => {
  const [a, b] = fixture.scenarios;
  const check = scenario => prepare({ ...fixture, scenarios: [scenario] });
  assert.throws(() => check({ ...a, questionId: 'absent' }), /absent: Unknown coding/);
  assert.throws(() => check({ ...b, questionId: 'absent' }), /absent: Unknown design/);
  assert.throws(() => check({ ...a, example: 999 }), /Unknown example 999/);
  assert.throws(() => check({ ...b, stage: 'invalid' }), /Unknown stage invalid/);
  assert.throws(() => check({ ...a, actualJSON: '-6' }), /Expected a failed example/);
  assert.throws(() => check({ ...b, model: { source: 'authored', text: 'fallback' } }), /model/);
});

test('reject changed evidence, missing ratings, duplicate slots and observations on other days', () => {
  const changed = review();
  changed.cards[0].feedback = 'Different feedback';
  assert.throws(() => score(key, changed, review(), []), /original reply/);
  assert.throws(() => score(key, review(), packet, []), /two boolean ratings/);
  assert.throws(() => score(key, review(), review(), [trial, trial]), /assignment 1/);
  for (const date of ['2026-12-31', '2027-01-02']) {
    const input = [{ ...trial, followup: { ...followup, date } }];
    assert.throws(() => score(key, review(), review(), input), /next calendar date/);
  }
});
