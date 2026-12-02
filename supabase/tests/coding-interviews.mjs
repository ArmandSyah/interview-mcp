import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { send } from './interview-test-client.mjs';

const site = new URL('../../site/practice/', import.meta.url);
const readQuestion = async (file) => JSON.parse(await readFile(new URL(file, site)));
const catalog = await readQuestion('catalog.json');
let examples = 0;
const started = Date.now();
for (const item of catalog) {
  let session;
  try {
    const question = await readQuestion(`questions/${item.id}.json`);
    session = await send({
      action: 'start',
      commandId: randomUUID(),
      kind: 'coding',
      mode: 'guided',
      questionId: item.id,
      consent: { storage: true, model: false, execution: false },
    });
    assert.equal(session.questionId, item.id);
    assert.equal(session.title, item.title);
    assert.match(session.questionRevision, /^[0-9a-f]{64}$/);
    const published = question.examples.map(({ input, output }) => ({ input, output }));
    assert.ok(published.length > 0);
    assert.deepEqual(session.publicExamples, published);
    assert.deepEqual(await send({ action: 'read', sessionId: session.sessionId }), session);
    examples += published.length;
  } catch (error) {
    throw new Error(`${item.id}: ${error.message}`, { cause: error });
  } finally {
    if (session?.sessionId) {
      const receipt = await send({
        action: 'delete',
        commandId: randomUUID(),
        sessionId: session.sessionId,
        expectedRevision: session.revision,
      });
      assert.equal(receipt.deleted, true, item.id);
    }
  }
}
assert.ok(catalog.length > 0);
console.log(
  `Started, read and deleted ${catalog.length} coding interviews. Verified ${examples} published examples in ${
    ((Date.now() - started) / 1000).toFixed(1)
  } seconds.`,
);
