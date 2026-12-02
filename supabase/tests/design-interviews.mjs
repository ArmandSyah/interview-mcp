// Run against a disposable Supabase stack with the access token of a test account.
// Each iteration deletes only the interview it creates.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const url = new URL('/functions/v1/interview-session', process.env.SUPABASE_URL);
const catalog = JSON.parse(
  await readFile(new URL('../../site/practice/design/briefs.json', import.meta.url)),
);
const accessToken = process.env.INTERVIEW_TEST_ACCESS_TOKEN;
const anonKey = process.env.SUPABASE_ANON_KEY;
if (!accessToken || !anonKey) {
  throw new Error('Provide a test account access token and Supabase anon key.');
}
const stages = ['scope', 'data', 'interfaces', 'path', 'capacity', 'review'];
let answers = 0;
const started = Date.now();
for (const item of catalog) {
  let stage, session;
  const send = async (command) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
    });
    const body = await response.text();
    assert.equal(
      response.status,
      200,
      `${item.id} / ${stage ?? 'start'} / ${command.action}: ${response.status} ${
        body.slice(0, 200) || '(empty body)'
      }`,
    );
    return JSON.parse(body);
  };
  const change = (action, extra = {}) => {
    return send({
      action,
      sessionId: session.sessionId,
      commandId: randomUUID(),
      expectedRevision: session.revision,
      ...extra,
    });
  };
  try {
    session = await send({
      action: 'start',
      commandId: randomUUID(),
      kind: 'design',
      mode: 'guided',
      questionId: item.id,
      questionRevision: item.revision,
      consent: { storage: true, model: false, execution: false },
    });
    const contexts = [
      item.brief_md.split('\n\n')[0],
      item.requirements[0],
      item.requirements[1],
      item.starter_diagram?.source ?? item.requirements[0],
      item.constraints[0],
      item.scenarios[1],
    ];
    for (const [i, name] of stages.entries()) {
      stage = name;
      assert.equal(session.stage, name);
      assert.equal(session.questionRevision, item.revision);
      assert.ok(
        session.prompt.includes(contexts[i]),
        'The prompt omitted the pinned question context',
      );
      const answer = `My decision for ${item.title} at ${name} cites this requirement: ${
        item.requirements[0]
      }`;
      session = await change('answer', { stage, answer });
      const event = session.events.at(-1);
      assert.equal(event.feedback.evidenceSeq, event.seq);
      assert.ok(event.feedback.quote && answer.includes(event.feedback.quote));
      assert.ok(
        [...item.hints, ...item.scenarios].includes(event.feedback.question),
        'The follow-up belongs to another question',
      );
      if (i > 0) assert.equal(event.feedback.relatedSeq, event.seq - 2);
      const revised = `After checking the constraint, I would revisit ${item.constraints[0]}`;
      session = await change('revise', { stage, answer: revised });
      const revision = session.events.at(-1);
      assert.equal(revision.replacesSeq, event.seq);
      assert.equal(revision.answerRevision, 2);
      assert.equal(revision.feedback.evidenceSeq, revision.seq);
      assert.ok(revision.feedback.quote && revised.includes(revision.feedback.quote));
      assert.ok([...item.scenarios, ...item.hints].includes(revision.feedback.question));
      assert.notEqual(revision.feedback.question, event.feedback.question);
      answers++;
      if (i < stages.length - 1) session = await change('continue');
    }
    session = await change('finish');
    assert.equal(session.status, 'finished');
    assert.equal(session.events.at(-1).summary.evidenceSeqs.length, 2 * stages.length);
    const exported = await send({ action: 'export', sessionId: session.sessionId });
    assert.deepEqual(exported.interview, session);
  } catch (error) {
    throw new Error(`${item.id} / ${stage ?? 'start'}: ${error.message}`, { cause: error });
  } finally {
    if (session?.sessionId) await change('delete');
  }
}
assert.ok(catalog.length > 0);
console.log(
  `${catalog.length} design interviews finished and exported. Verified ${answers} stage prompts, answers, revisions, and revised follow-ups in ${
    ((Date.now() - started) / 1000).toFixed(1)
  } seconds.`,
);
