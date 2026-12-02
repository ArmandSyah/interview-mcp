// Supply an entitled test account and configure a real model provider on the test service.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { send } from './interview-test-client.mjs';
const questionId = 'design-request-admission';
for (const mode of ['guided', 'mock']) {
  let session = await send({
    action: 'start',
    commandId: randomUUID(),
    kind: 'design',
    questionId,
    mode,
    consent: { storage: true, model: true, execution: false },
  });
  const id = session.sessionId;
  const command = (action, extra = {}) => ({
    action,
    sessionId: id,
    commandId: randomUUID(),
    expectedRevision: session.revision,
    ...extra,
  });
  try {
    session = await send(command('revisit', { stage: 'data' }));
    const answer =
      "Each API server reads the customer's remaining count. It sends an update to a shared store after it admits the request.";
    session = await send(command('answer', { answer }));
    const evidenceSeq = session.events.at(-1).seq;
    const request = command('requestReview');
    const start = Date.now();
    const receipt = await send(request);
    assert.deepEqual(await send(request), receipt, 'Replay must return the original receipt.');
    do {
      session = await send({ action: 'read', sessionId: id });
      if (session.events.some((event) => event.action === 'reviewReady')) break;
      await delay(500);
    } while (Date.now() - start < 90000);
    const ready = session.events.filter((event) => event.action === 'reviewReady');
    assert.equal(ready.length, 1, 'One review must survive request replay.');
    let { feedback } = ready[0];
    if (mode === 'mock') {
      assert.equal(feedback, undefined, 'An active mock interview disclosed the model review.');
      session = await send(command('finish'));
      const delayed = session.events.at(-1).summary.deferredFeedback;
      assert.deepEqual(delayed.map((item) => item.source), ['authored', 'model']);
      feedback = delayed[1];
    }
    assert.equal(feedback.source, 'model', 'Real model feedback was unavailable.');
    assert.equal(feedback.evidenceSeq, evidenceSeq);
    assert.ok(feedback.quote && answer.includes(feedback.quote));
    assert.ok(feedback.observation && feedback.question);
    console.log(
      `${mode}: verified one provider review, the original receipt, and the quotation of answer ${evidenceSeq} in ${
        ((Date.now() - start) / 1000).toFixed(1)
      } seconds.`,
    );
  } finally {
    session = await send({ action: 'read', sessionId: id });
    await send(command('delete'));
  }
}
