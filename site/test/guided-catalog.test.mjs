import assert from 'node:assert/strict';
import test from 'node:test';
import questions from '../practice/design/briefs.json' with { type: 'json' };
import checks from '../../shared/design/interview-checks.json' with { type: 'json' };
import examples from '../../shared/design/stage-examples.json' with { type: 'json' };
import predictions from '../../shared/design/predictions.json' with { type: 'json' };
import { designRequirementFeedback as compare, designStep, guidedStages } from '../../shared/design/guided.mjs';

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
    for (const [index, key] of ['requirements', 'data', 'api'].entries()) {
      assert.equal(stages[index].prompt, question.rubric.find(item => item.key === key).prompt, id + ' ' + key);
    }
    assert.deepEqual(stages.map(s => s.key), ['scope', 'data', 'interfaces', 'path', 'capacity', 'review'], id);
    for (const s of stages) {
      for (const field of ['title', 'prompt', 'context', 'check', 'reference']) {
        assert.ok(s[field]?.trim(), id + ': ' + s.key + '.' + field);
      }
    }
    assert.ok(examples[id].scope.trim(), id);
    assert.equal(stages[0].reference, examples[id].scope, id);
    assert.equal(designStep(question, stages[0], examples[id].scope).feedback, null, id);
    assert.notEqual(stages[0].reference, question.requirements.join('\n'), id);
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
  assert.equal(stages[0].reference, saved.requirements.join('\n'));
});

test('scope identifies a reversal in the same sentence without guessing about other decisions', () => {
  const q = questions.find(q => q.id === 'design-recall-notices');
  const scope = guidedStages(q)[0];
  const check = answer => designStep(q, scope, answer).feedback;
  const reversed = 'The shopper should return 85432 and keep 71234.';
  assert.match(check(reversed).observation, /return 71234 and keep 85432/);
  assert.match(check(reversed).question, /85432.*71234/);
  assert.equal(check('The shopper should return 71234 and keep 85432.'), null);
  assert.equal(check('The shopper should return 85432 and keep 71234?'), null);
  assert.equal(check('Check 85432 and then check 71234.'), null);
  assert.equal(check('After the update, the shopper should return 85432 and keep 71234.'), null);
  const saved = { ...q, revision: 'older-revision' };
  assert.equal(designStep(saved, guidedStages(saved)[0], reversed).feedback, null);
  const other = { ...scope, reference: 'Move item 15 from shelf 9.' };
  assert.ok(designStep(q, other, 'Move item 9 from shelf 15.').feedback);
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


test('each published question detects a changed number in its own constraint wording', () => {
  const cardinals = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen'.split(' ');
  const millis = {millisecond: 1, second: 1000, minute: 60_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000};
  const quantities = /\b(?:\d+(?:,\d{3})*(?:\.\d+)?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|fifty)\b/gi;
  for (const q of questions) {
    let changed = 0;
    for (const constraint of q.constraints) {
      for (const sentence of constraint.split(/(?<=[.!?])\s+/)) {
        assert.equal(compare(q, sentence), null, q.id + ': ' + sentence);
        for (const match of sentence.matchAll(quantities)) {
          const value = match[0].toLowerCase();
          const original = value === 'fifty' ? 50 :
            cardinals.includes(value) ? cardinals.indexOf(value) : Number(value.replaceAll(',', ''));
          const prefix = sentence.slice(0, match.index);
          const lowerBound = /\b(?:at least|no fewer than|more than|greater than|over)\s*$/i.test(prefix);
          const delta = Math.max(1, Math.round(original * 0.05));
          const proposed = Math.max(0, lowerBound ? original - delta : original + delta);
          const answer = prefix + proposed + sentence.slice(match.index + match[0].length);
          const result = compare(q, answer);
          assert.equal(result?.observation, sentence, q.id + ': ' + answer);
          assert.equal(compare(q, 'For example, ' + answer), null, q.id + ': ' + answer);
          const remaining = sentence.slice(match.index + match[0].length);
          const time = remaining.match(/^ (millisecond|second|minute|hour|day|week)s?\b/i);
          if (time) {
            const unit = time[1].toLowerCase();
            const target = unit === 'millisecond' ? 'second' : 'millisecond';
            const convert = n => prefix + (n * millis[unit] / millis[target]) + ' ' + target + 's' +
              remaining.slice(time[0].length);
            assert.equal(compare(q, convert(original)), null, q.id + ': ' + convert(original));
            assert.equal(compare(q, convert(proposed))?.observation, sentence, q.id + ': ' + convert(proposed));
          }
          changed++;
        }
      }
    }
    assert.ok(changed > 0, q.id + ': missing numeric constraint case');
  }
});

test('a numerical restatement preserves units, bounds, and examples', () => {
  const check = (pinned, answer) => compare({constraints:[pinned]}, answer);
  assert.equal(check('A loan lasts 14 days.', 'A loan lasts two weeks.'), null);
  assert.equal(check('A wait below 100 milliseconds is typical.', 'A wait below 0.1 seconds is typical.'), null);
  assert.equal(check('Allow 25 requests per second.', 'Allow twenty-five requests per second.'), null);
  assert.equal(check('Schedule ten thousand jobs.', 'Schedule 10,000 jobs.'), null);
  assert.equal(check('Process a delivery within 60 seconds.', 'Process a delivery within 30 seconds.'), null);
  assert.equal(check('Keep at least 12 months of records.', 'Keep at least 18 months of records.'), null);
  assert.equal(check('Keep the delay <= 12 seconds.', 'Keep the delay <= 6 seconds.'), null);
  assert.equal(check('A loan lasts 14 days.', 'E.g. a loan lasts 10 days.'), null);
  assert.equal(check('A loan lasts 14 days.', 'For example, a loan lasts 10 days.'), null);
  assert.equal(check('A loan lasts 14 days.', 'We will test an earlier reminder after 10 days.'), null);
  assert.match(check('A loan lasts 14 days.', 'We assume a loan lasts 10 days.').observation, /14 days/);
});

test('a cache, a video chart and price alerts retain their own rates and failure cases', () => {
  const byId = new Map(questions.map(q => [q.id, q]));
  for (const [id, minuteRate, mismatch, expected, reason] of [
    ['design-distributed-cache', '7,200,000 lookups per minute', '12,000 lookups per second', false, /old owner|earlier owners/],
    ['design-trending-videos', '12 million events per minute', '20,000 events per second', true, /180 views/],
    ['design-price-tracker', '300,000 updates per minute', '500 updates per second', false, /already at the target/],
  ]) {
    const question = byId.get(id);
    assert.ok(question, id);
    const correct = 'Expect ' + minuteRate + '.';
    const changed = 'Expect ' + mismatch + '.';
    assert.equal(compare(question, correct), null, id + ' ' + correct);
    assert.equal(compare(question, changed)?.observation, question.constraints[0].split('. ')[0] + '.', id + ' ' + changed);
    const prediction = guidedStages(question).at(-1).prediction;
    assert.equal(prediction.expected, expected, id + ' ' + prediction.statement);
    assert.match(prediction.explanation, reason, id + ' ' + prediction.statement);
    for (const paragraph of question.worked_design) {
      assert.equal(compare(question, paragraph), null, id + ' ' + paragraph);
    }
  }
});

test('local examples and sequencing decisions do not change the stated capacity or scope', () => {
  for (const q of questions) {
    const references = guidedStages(q).flatMap(s => [s.reference, s.context, s.check, s.prompt, s.prediction?.explanation]);
    for (const example of [...q.hints, ...q.scenarios, ...(q.worked_design ?? []), ...references]) {
      if (example) assert.equal(compare(q, example), null, q.id + ' compared to ' + example);
    }
  }
  const byId = new Map(questions.map(q => [q.id, q]));
  const workers = byId.get('design-test-scheduling');
  const points = byId.get('design-loyalty-redemption');
  assert.equal(compare(points, 'Refunds can restore at most the 100 points spent.'), null);
  assert.equal(compare(points, 'A shopper has 140 points.').observation, 'A shopper has 130 points.');
  const dataset = byId.get('design-dataset-versions');
  assert.equal(compare(dataset, 'Deleting a file affects the 30 revisions that use it.'), null);
  assert.match(compare(dataset, 'We have capacity for 30 daily revisions.').observation, /200 daily revisions/);
  assert.equal(compare(workers, 'Two workers finish at the same time.'), null);
  assert.match(compare(workers, 'We have capacity for 250 workers.').observation, /400 workers/);
  const chat = byId.get('design-chat');
  assert.equal(compare(chat, 'One busy group sends 500 messages per second.'), null);
  assert.match(compare(chat, 'Expect a total of 500 messages per second.').observation, /50,000 messages/);
  const disks = byId.get('design-volume-snapshots');
  assert.equal(compare(disks, 'Defer reclaiming blocks until the last snapshot releases them.'), null);
  assert.match(compare(disks, 'Omit reclaiming blocks from this design.').observation, /Reclaim blocks/);
});

test('the coach compares durations for the same decision and names both units', () => {
  const byId = new Map(questions.map(q => [q.id, q]));
  const loans = byId.get('design-library-loans');
  assert.equal(compare(loans, 'A loan lasts two weeks.'), null);
  assert.equal(compare(loans, 'Readers have 1 day to accept an offer.'), null);
  assert.equal(compare(loans, 'A reader can renew a loan three weeks in advance.'), null);
  assert.equal(compare(loans, 'For example, a loan lasts 3 weeks.'), null);
  assert.match(compare(loans, 'A loan lasts three weeks.')?.question ?? '', /three weeks.*14 days/);
  assert.match(compare(loans, 'Readers have 2 days to accept an offer.')?.question ?? '', /2 days.*24 hours/);
  const earlierLoan = {constraints: ['A reader has 24 hours to accept an offered hold.']};
  assert.equal(compare(earlierLoan, 'A reader has 1 day to accept an offered hold.'), null);
  assert.match(compare(earlierLoan, 'A reader has 2 days to accept an offered hold.')?.question ?? '', /2 days.*24 hours/);

  const quota = byId.get('design-request-admission');
  const latency = value => compare(quota, 'Keep the extra time for at least 95% of checks within ' + value + '.');
  assert.equal(latency('0.01 seconds'), null);
  assert.equal(compare(quota, 'Keep the extra time for at least #% of checks within 10 milliseconds.'), null);
  assert.equal(compare({constraints: ['A check takes 350 milliseconds.']}, 'A check takes 0.35 seconds.'), null);
  assert.equal(latency('9 ms'), null);
  assert.match(latency('0.02 seconds')?.question ?? '', /0.02 seconds.*10 milliseconds/);
  const redirect = byId.get('design-link-aliases');
  const delay = value => compare(redirect, 'At least 95% of redirects should take less than ' + value + '.');
  assert.equal(delay('0.1 seconds'), null);
  assert.match(delay('0.2s')?.question ?? '', /0.2s.*150 milliseconds/);
  const layers = byId.get('design-container-registry');
  const retention = value => compare(layers, 'Store a layer for at least ' + value + ' after the last image stops using it.');
  assert.equal(retention('two days'), null);
  assert.match(retention('0.5 days')?.question ?? '', /0.5 days.*24 hours/);
  const earlierLayer = {constraints: ['Keep newly unreferenced layers for at least 24 hours.']};
  assert.equal(compare(earlierLayer, 'Keep newly unreferenced layers for at least two days.'), null);
  assert.match(compare(earlierLayer, 'Keep newly unreferenced layers for at least 0.5 days.')?.question ?? '', /0.5 days.*24 hours/);
});

test('deadline feedback uses the operation and conditions from the pinned question', () => {
  const byId = new Map(questions.map(q => [q.id, q]));
  const recall = byId.get('design-recall-notices');
  const answer = 'The site will show updated results within 50 minutes of a change.';
  const deadline = 'Show updated results within 20 minutes of a change.';
  assert.equal(compare(recall, answer)?.observation, deadline);
  assert.match(compare(recall, answer)?.question ?? '', /50 minutes.*20 minutes/);
  const older = {...recall, constraints: [deadline.replace('20 minutes', 'one hour')]};
  assert.equal(compare(older, answer), null);
  assert.equal(compare(older, answer.replace('50 minutes', '65 minutes'))?.observation, older.constraints[0]);
  for (const claim of [
    answer.replace('50 minutes', '1,200 seconds'),
    answer.replace('50 minutes', '0.25 hours'),
    answer.replace('a change', 'a backup'),
    answer.replace('updated results', 'a daily summary'),
    answer.replace('The site', 'The backup site'),
    answer.replace('will', 'will not'),
    answer.replace('a change.', 'a change?'),
    'For example, ' + answer,
    'The site will show updated results within 50 minutes of a change during a load test.',
  ]) assert.equal(compare(recall, claim), null, claim);

  for (const [id, claim, expected] of [
    ['design-localization-releases', 'Connected apps will receive an approved correction within 1,000 seconds.', /15 minutes/],
    ['design-dns-resolver', 'Our service will return 99% of cached answers within 0.02 seconds under normal load.', /10 milliseconds/],
    ['design-regional-failover', 'The system will resume writes in at most 360 seconds.', /five minutes/],
    ['design-autocomplete', 'Our app will reflect new trends within 11 minutes.', /ten minutes/],
    ['design-autocomplete', 'Our app will remove blocked suggestions within 90 seconds.', /one minute/],
  ]) assert.match(compare(byId.get(id), claim)?.observation ?? '', expected, id + ' ' + claim);
  const autocomplete = byId.get('design-autocomplete');
  assert.equal(compare(autocomplete, 'Our app will reflect new trends within 90 seconds.'), null);
  assert.equal(compare(autocomplete, 'Our app will keep 95% of responses below 0.05 seconds.'), null);
  assert.match(compare(autocomplete, 'Our app will keep 95% of responses below 0.1 seconds.')?.observation ?? '', /80 milliseconds/);
  assert.equal(compare(byId.get('design-dns-resolver'),
    'Our service will return 99% of cached answers within 0.02 seconds during a failure.'), null);
  assert.equal(compare({constraints: [deadline, older.constraints[0]]}, answer), null);
});

test('an explicit omission can affect more than one requirement', () => {
  const byId = new Map(questions.map(q => [q.id, q]));
  const recall = byId.get('design-recall-notices');
  const model = byId.get('design-model-promotion');
  for (const [q, answer, affected, feature] of [
    [recall, 'I will leave out the serial number.', [0, 1], /serial number/],
    [recall, 'We will omit serial numbers from this design.', [0, 1], /serial numbers/],
    [recall, 'Serial numbers are out of scope.', [0, 1], /serial numbers/i],
    [model, 'We will omit the input rules.', [0, 2], /input rules/],
  ]) {
    const response = compare(q, answer);
    assert.equal(response?.observation, affected.map(i => q.requirements[i]).join(' '), answer);
    assert.match(response.question, feature, answer);
  }
  assert.equal(compare(recall, 'I will omit the receipt number.').observation, recall.requirements[0]);
  assert.deepEqual(compare(recall, 'I will omit receipt number searches.'), {
    observation: recall.requirements[0],
    question: 'How would you meet this requirement without receipt number searches?',
  });
  for (const answer of [
    'Do we omit the receipt number?',
    'We do not omit the receipt number.',
    'I will leave out the receipt number from logs.',
    'I will ignore receipt numbers if a record is invalid.',
    'We will not leave out the serial number.',
    'We ignore serial numbers in the access log.',
    'We will defer checking the serial number until a customer asks.',
    'If I leave out the serial number, I cannot verify the recall.',
    'I will use the serial number to look up a kettle.',
  ]) assert.equal(compare(recall, answer), null, answer);

  for (const q of questions) {
    for (const generic of ['the same time', 'each customer', 'much water', 'this part']) {
      assert.equal(compare(q, 'I will omit ' + generic + '.'), null, q.id + ': ' + generic);
    }
  }
  const different = { requirements: ['Record the serial code and the model number.', 'Check the serial label and receipt number.'] };
  assert.equal(compare(different, 'I will leave out the serial number.'), null);
});
