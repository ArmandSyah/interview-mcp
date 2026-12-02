import assert from 'node:assert/strict';
import test from 'node:test';
import questions from '../practice/design/briefs.json' with { type: 'json' };
import checks from '../../shared/design/interview-checks.json' with { type: 'json' };
import examples from '../../shared/design/stage-examples.json' with { type: 'json' };
import predictions from '../../shared/design/predictions.json' with { type: 'json' };
import { designRequirementFeedback as compare, guidedStages } from '../../shared/design/guided.mjs';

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

test('the coach compares the answer to the question pinned to this interview', () => {
  const byId = new Map(questions.map(q => [q.id, q]));
  const limiter = byId.get('design-request-admission');
  const changedQuota = 'Allow 60 requests per account per minute. Both regions share that limit.';
  const changed = compare(limiter, changedQuota);
  assert.match(changed.observation, /100 requests per second across all servers/);
  assert.match(changed.question, /60 requests per account per minute/);
  for (const answer of ['100 requests per second per customer.', '6000 requests per minute per customer.',
    'Limit each account to 6,000 rpm.', 'Use 100 RPS per account.',
    'Allow 1 request per second per server.', 'For example, a customer sends 4 requests per minute.',
    'We can use two regions to hold the shared counter.']) {
    assert.equal(compare(limiter, answer), null, answer);
  }
  assert.match(compare(limiter, 'Use 60 requests per minute instead of 100 requests per second.').question, /60 requests per minute/);
  assert.equal(compare(limiter, 'Instead of 60 requests per minute, use 100 requests per second.'), null);
  assert.match(compare(limiter, 'Allow 100 requests per second per server.').question, /shared limit across the whole service/);
  assert.equal(compare(limiter, 'Use 100 requests per second per server with a shared quota.'), null);
  assert.equal(compare({constraints:['Keep at most 100 connections.']}, 'Keep 50 connections.'), null);
  assert.match(compare({constraints:['Keep at most 100 connections.']}, 'Keep 200 connections.').observation, /at most 100/);
  assert.equal(compare({constraints:['Keep at least 4 replicas.']}, 'Keep 8 replicas.'), null);
  const feed = byId.get('design-following-feed');
  assert.match(compare(feed, 'We will rank posts by relevance.').observation, /Ranking and advertising are outside/);
  assert.equal(compare(feed, 'We will not rank posts by relevance.'), null);
  const notifications = byId.get('design-notification-delivery');
  assert.match(compare(notifications, 'We will ignore customer preferences.').observation, /customer.s preferences/);
  const older = {...limiter, brief_md: 'Give each customer 60 requests per minute.', constraints: []};
  assert.equal(compare(older, changedQuota), null);
  assert.match(compare(older, 'Allow 100 requests per second.').observation, /60 requests per minute/);
  for (const [id, proposed, expected] of [
    ['design-link-aliases', 'Allow 40 million redirects per day.', /20 million redirects/],
    ['design-notification-delivery', 'Expect 40 million requests per day.', /five million requests/],
    ['design-following-feed', 'A typical reader follows 20 accounts.', /200 accounts/],
    ['design-object-vault', 'The maximum object size is 4 GB.', /maximum size is 5 GB/],
    ['design-proxy-auctions', 'Support 20,000 auctions concurrently.', /40,000 auctions/],
  ]) assert.match(compare(byId.get(id), proposed)?.observation ?? '', expected, id);
  assert.equal(compare(byId.get('design-object-vault'), 'The maximum object size is 5000 MB.'), null);

  for (const q of questions) {
    for (const statement of [q.brief_md.split('\n\n')[0], ...q.constraints, ...q.requirements]) {
      assert.equal(compare(q, statement), null, q.id + ': ' + statement);
    }
    // Every design question has its own requirements, including questions without comparable numbers.
    const checks = q.requirements.map(requirement => compare(q, 'We will not support this requirement: ' + requirement));
    assert.ok(checks.some(check => check?.observation && q.requirements.some(requirement => check.observation.includes(requirement))),
      q.id + ': no feedback referred to a stated requirement');
  }
});
