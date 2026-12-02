// Run against a disposable Supabase stack with the access token of a test account.
// Each iteration deletes only the interview it creates.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

import { send } from './interview-test-client.mjs';
const catalog = JSON.parse(
  await readFile(new URL('../../site/practice/design/briefs.json', import.meta.url)),
);
const stages = ['scope', 'data', 'interfaces', 'path', 'capacity', 'review'];
async function testQuestion(item, mode) {
  let stage, session;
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
      mode,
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
      assert.equal(event.answer, answer);
      if (mode === 'mock') assert.equal(event.feedback, undefined);
      else {
        assert.equal(event.feedback.evidenceSeq, event.seq);
        assert.ok(event.feedback.quote && answer.includes(event.feedback.quote));
        assert.ok(
          [...item.hints, ...item.scenarios].includes(event.feedback.question),
          'The follow-up belongs to another question',
        );
        if (i > 0) assert.equal(event.feedback.relatedSeq, event.seq - 2);
      }
      const revised = `After checking the constraint, I would revisit ${item.constraints[0]}`;
      session = await change('revise', { stage, answer: revised });
      const revision = session.events.at(-1);
      assert.equal(revision.replacesSeq, event.seq);
      assert.equal(revision.answerRevision, 2);
      assert.equal(revision.answer, revised);
      if (mode === 'mock') assert.equal(revision.feedback, undefined);
      else {
        assert.equal(revision.feedback.evidenceSeq, revision.seq);
        assert.ok(revision.feedback.quote && revised.includes(revision.feedback.quote));
        assert.ok([...item.scenarios, ...item.hints].includes(revision.feedback.question));
        assert.notEqual(revision.feedback.question, event.feedback.question);
      }
      if (i < stages.length - 1) session = await change('continue');
    }
    // A reconnect before finish exposes answers and revisions without revealing deferred feedback.
    const active = await send({ action: 'read', sessionId: session.sessionId });
    assert.deepEqual(active, session);
    if (mode === 'mock') {
      assert.ok(
        active.events.every((event) => event.feedback === undefined && event.summary === undefined),
      );
    }
    session = await change('finish');
    assert.equal(session.status, 'finished');
    assert.equal(session.events.at(-1).summary.evidenceSeqs.length, 2 * stages.length);
    const summary = session.events.at(-1).summary;
    assert.deepEqual(summary.unanswered, []);
    const decisions = session.events.filter((event) =>
      event.action === 'answer' || event.action === 'revise'
    );
    assert.deepEqual(
      summary.decisions.map((item) => item.evidenceSeq),
      decisions.map((item) => item.seq),
    );
    const deferred = summary.deferredFeedback;
    assert.equal(deferred.length, mode === 'mock' ? decisions.length : 0);
    for (const [index, feedback] of deferred.entries()) {
      const decision = decisions[index];
      assert.equal(feedback.evidenceSeq, decision.seq);
      assert.equal(feedback.stage, decision.stage);
      assert.equal(feedback.source, 'authored');
      assert.ok(feedback.quote && decision.answer.includes(feedback.quote));
      assert.ok(
        feedback.observation && [...item.hints, ...item.scenarios].includes(feedback.question),
      );
      if (decision.action === 'revise') {
        assert.notEqual(feedback.question, deferred[index - 1].question);
      }
    }
    const exported = await send({ action: 'export', sessionId: session.sessionId });
    assert.deepEqual(exported.interview, session);
  } catch (error) {
    throw new Error(`${item.id} / ${mode} / ${stage ?? 'start'}: ${error.message}`, {
      cause: error,
    });
  } finally {
    if (session?.sessionId) await change('delete');
  }
}
assert.ok(catalog.length > 0);
for (const mode of ['guided', 'mock']) {
  const started = Date.now();
  for (const item of catalog) await testQuestion(item, mode);
  console.log(
    `${mode}: ${catalog.length} design interviews finished and exported; ${
      catalog.length * stages.length
    } stages with submitted and revised answers in ${
      ((Date.now() - started) / 1000).toFixed(1)
    } seconds.`,
  );
}
