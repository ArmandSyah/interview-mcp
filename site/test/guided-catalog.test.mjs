import assert from 'node:assert/strict';
import test from 'node:test';
import questions from '../practice/design/briefs.json' with { type: 'json' };
import checks from '../../shared/design/interview-checks.json' with { type: 'json' };
import examples from '../../shared/design/stage-examples.json' with { type: 'json' };
import predictions from '../../shared/design/predictions.json' with { type: 'json' };
import { guidedStages } from '../../shared/design/guided.mjs';

test('every published system design revision has six usable stages and a reviewed prediction', () => {
  const ids = questions.map(q => q.id).sort();
  for (const source of [checks, examples, predictions]) {
    assert.deepEqual(Object.keys(source).sort(), ids, 'Published question IDs must match the guided content');
  }
  for (const question of questions) {
    const id = question.id;
    assert.match(question.revision, /^[a-f0-9]{64}$/, id);
    assert.equal(question.revision, checks[id].revision, id);
    assert.ok(question.scenarios.includes(checks[id].scenario), id);
    const stages = guidedStages(question);
    assert.deepEqual(stages.map(s => s.key), ['scope', 'data', 'interfaces', 'path', 'capacity', 'review'], id);
    for (const s of stages) {
      for (const field of ['title', 'prompt', 'context', 'check', 'reference']) {
        assert.ok(s[field]?.trim(), id + ': ' + s.key + '.' + field);
      }
    }
    assert.equal(stages[1].reference, examples[id].data, id);
    assert.equal(stages[2].reference, examples[id].interfaces, id);
    assert.deepEqual(stages[5].prediction, predictions[id], id);
    assert.equal(typeof stages[5].prediction.expected, 'boolean', id);
    assert.ok(stages[5].prediction.explanation.trim() && stages[5].prediction.statement.trim(), id);
  }
});

test('a different saved revision keeps its own six prompts without a newer prediction', () => {
  const saved = { ...questions[0], revision: 'old-version', constraints: ['Use the earlier limit.'] };
  const stages = guidedStages(saved);
  assert.equal(stages.length, 6);
  assert.equal(stages[4].context, 'Use the earlier limit.');
  assert.equal(stages[5].prediction, undefined);
});
