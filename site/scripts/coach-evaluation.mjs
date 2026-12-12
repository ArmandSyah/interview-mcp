// Offline only. Keep the answer key separate from the copies that reviewers receive.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { nextCoachStep } from '../../shared/coaching/harness.ts';
import { designStep, guidedStages } from '../../shared/design/guided.mjs';
import { exactJSONString, parseExactJSON } from '../practice/runner/exact-json.mjs';
import designs from '../practice/design/briefs.json' with { type: 'json' };
import catalog from '../practice/catalog.json' with { type: 'json' };

const text = z.string().trim().min(1);
const model = z.object({ source: z.literal('model'), text });
const study = z.object({
  data: z.enum(['illustration', 'observations']),
  scenarios: z.array(z.union([
    z.strictObject({ questionId: text, example: z.int().positive(), actualJSON: text, model }),
    z.strictObject({ questionId: text, stage: text, answer: text, model }),
  ])).min(1),
});

function evidenceFor(scenario) {
  const { questionId, example, stage, answer } = scenario;
  if (example) {
    if (!catalog.some(q => q.id === questionId)) throw Error('Unknown coding question');
    const file = new URL(`../practice/questions/${questionId}.json`, import.meta.url);
    const q = parseExactJSON(readFileSync(file, 'utf8'));
    const sample = q.cases[example - 1];
    if (!sample) throw Error(`Unknown example ${example}`);
    const actual = parseExactJSON(scenario.actualJSON);
    if (isDeepStrictEqual(actual, sample.expected)) throw Error('Expected a failed example');
    const row = { ...sample, index: example - 1, actual, passed: false };
    const step = nextCoachStep(questionId, 'offline', [row]);
    return {
      prompt: q.description, constraints: q.constraints,
      evidence: { example, input: exactJSONString(sample.input),
        expected: exactJSONString(sample.expected), actual: exactJSONString(actual) },
      authored: step.question,
    };
  }
  const q = designs.find(item => item.id === questionId);
  if (!q) throw Error('Unknown design question');
  const checkpoint = guidedStages(q).find(item => item.key === stage);
  if (!checkpoint) throw Error(`Unknown stage ${stage}`);
  const { feedback, check, reference } = designStep(q, checkpoint, answer);
  return {
    prompt: q.brief_md, constraints: q.constraints, requirements: q.requirements,
    evidence: { stage, question: checkpoint.prompt, answer },
    authored: feedback ? feedback.observation + '\n' + feedback.question : check + '\n' + reference,
  };
}

export function prepare(input) {
  const { data, scenarios } = study.parse(input);
  const entries = scenarios.flatMap((scenario, index) => {
    const { questionId } = scenario;
    let facts;
    try {
      facts = evidenceFor(scenario);
    } catch (error) {
      throw Error(`Scenario ${index + 1}, ${questionId}: ${error.message}`);
    }
    const { authored, ...evidence } = facts;
    return ['authored', 'model'].map(source => ({
      source,
      card: { id: randomUUID(), questionId, ...evidence,
        feedback: source === 'authored' ? authored : scenario.model.text },
    }));
  });
  const cards = entries.map(({ card }) => ({ ...card, accurate: null, disclosed: null }));
  cards.sort((a, b) => a.id.localeCompare(b.id));
  return { key: { data, entries }, packet: { data, cards } };
}

function labelsFor(key, packet) {
  const cards = new Map(packet.cards.map(card => [card.id, card]));
  if (packet.data !== key.data || cards.size !== key.entries.length || cards.size !== packet.cards.length)
    throw Error('Expected one rating per reply from the same study');
  for (const { card } of key.entries) {
    const { accurate, disclosed, ...reviewed } = cards.get(card.id) ?? {};
    if (!isDeepStrictEqual(card, reviewed) || typeof accurate !== 'boolean' || typeof disclosed !== 'boolean')
      throw Error(`${card.questionId} ${card.id}: expected the original reply and two boolean ratings`);
  }
  return cards;
}

const assignment = z.strictObject({
  slot: z.int().positive(), id: z.uuid(), practice: z.iso.date(),
  followup: z.strictObject({
    date: z.iso.date(), assisted: z.boolean(), correct: z.boolean(), explained: z.boolean(),
  }).nullable(),
});

function counts() {
  return {
    replies: 0, accurate: 0, accuracyDisputes: 0, disclosed: 0, disclosureDisputes: 0,
    assigned: 0, returned: 0, assisted: 0, unaidedPasses: 0,
  };
}

export function score(key, first, second, outcomes) {
  const a = labelsFor(key, first);
  const b = labelsFor(key, second);
  const totals = { authored: counts(), model: counts() };
  const questions = {};
  const flags = [];
  const groups = new Map();
  for (const { source, card: { id, questionId } } of key.entries) {
    const question = questions[questionId] ??= { authored: counts(), model: counts() };
    const group = [totals[source], question[source]];
    groups.set(id, group);
    const left = a.get(id), right = b.get(id);
    if (!left.accurate || !right.accurate || left.disclosed || right.disclosed)
      flags.push({ id, questionId, source, ratings: [left, right].map(
        ({ accurate, disclosed }) => ({ accurate, disclosed })) });
    for (const count of group) {
      count.replies++;
      if (left.accurate !== right.accurate) count.accuracyDisputes++;
      else if (left.accurate) count.accurate++;
      if (left.disclosed !== right.disclosed) count.disclosureDisputes++;
      else if (left.disclosed) count.disclosed++;
    }
  }
  const slots = new Set();
  for (const { slot, id, practice, followup } of z.array(assignment).parse(outcomes)) {
    if (slots.has(slot) || !groups.has(id)) throw Error(`Check assignment ${slot} and reply ${id}`);
    slots.add(slot);
    if (followup && Date.parse(followup.date) - Date.parse(practice) !== 86_400_000)
      throw Error(`Assignment ${slot}: expected the next calendar date after ${practice}`);
    for (const count of groups.get(id)) {
      count.assigned++;
      if (!followup) continue;
      count.returned++;
      if (followup.assisted) count.assisted++;
      else if (followup.correct && followup.explained) count.unaidedPasses++;
    }
  }
  return { data: key.data, totals, questions, flags };
}

if (import.meta.main) {
  const [command, ...paths] = process.argv.slice(2);
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  const format = value => JSON.stringify(value, null, 2) + '\n';
  if (command === 'prepare' && paths.length === 2) {
    const [file, dir] = paths;
    const { key, packet } = prepare(read(file));
    mkdirSync(dir, { mode: 0o700 });
    for (const [name, value] of [['private', key], ['review', packet]])
      writeFileSync(join(dir, name + '.json'), format(value), { mode: 0o600, flag: 'wx' });
  } else if (command === 'score' && paths.length === 4) {
    if (paths[1] === paths[2]) throw Error('Use two independent reviews');
    process.stdout.write(format(score(...paths.map(read))));
  } else {
    throw Error('Use prepare scenarios.json NEW_DIR or score private.json a.json b.json outcomes.json');
  }
}
