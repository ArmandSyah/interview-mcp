import { readFileSync } from 'node:fs';
import { it, expect, vi } from 'vitest';
import { runCoachTurn, type Step } from '@interview-workbench/coach';
import { nextCoachStep } from '../../../shared/coaching/harness';
import { designStep, guidedStages, type GuidedQuestion } from '../../../shared/design/guided.mjs';

const signal = new AbortController().signal;
const step: Step = { kind: 'run', reason: 'stale' };

it('uses authored guidance without a model and rejects tool JSON from a text-only provider', async () => {
  const local = await runCoachTurn({ step, signal });
  expect(local).toEqual({
    source: 'authored',
    text: 'Run the current draft to discuss its result.',
  });
  for (const text of ['', '{"arguments":{"code":"untrusted"}}']) {
    expect(
      await runCoachTurn({ step, signal, complete: async () => ({ text, calls: [] }) }),
    ).toEqual(local);
  }
});

it('does not invoke a model twice for an existing receipt', async () => {
  const complete = vi.fn(async () => ({ text: 'Which input did you change?', calls: [] }));
  const receipt = await runCoachTurn({ step, signal, complete });
  expect(receipt.source).toBe('model');
  expect(await runCoachTurn({ step, signal, complete, receipt })).toEqual(receipt);
  expect(complete).toHaveBeenCalledOnce();
});

it('rejects late tool requests after cancellation and stops at ten calls', async () => {
  const controller = new AbortController();
  const execute = vi.fn(async () => '{}');
  const calls = Array.from({ length: 11 }, (_, i) => ({
    id: String(i),
    name: 'get_progress',
    args: {},
  }));
  const common = { step, tools: ['get_progress'], execute };
  await expect(
    runCoachTurn({
      ...common,
      signal: controller.signal,
      complete: async () => {
        controller.abort();
        return { text: '', calls };
      },
    }),
  ).rejects.toThrow();
  expect(execute).not.toHaveBeenCalled();
  await expect(
    runCoachTurn({ ...common, signal, complete: async () => ({ text: '', calls }) }),
  ).rejects.toThrow('tool budget');
  expect(execute).toHaveBeenCalledTimes(10);
});

it('starts a prediction against one failed example in every coding question without a model', async () => {
  const catalog: { id: string }[] = JSON.parse(
    readFileSync('../../site/practice/catalog.json', 'utf8'),
  );
  const complete = vi.fn(async () => ({ text: '', calls: [] }));
  for (const { id } of catalog) {
    const { cases } = JSON.parse(
      readFileSync('../../site/practice/questions/' + id + '.json', 'utf8'),
    );
    const row = { ...cases[0], passed: false, index: 0, error: 'Example failed' };
    const step = nextCoachStep(id, 'run-1', [row]);
    const receipt = await runCoachTurn({ step, signal, complete, prediction: { runId: 'run-1' } });
    expect(receipt.prediction, id).toMatchObject({ runId: 'run-1', index: 0, answered: false });
    expect(receipt.source, id).toBe('authored');
  }
  expect(catalog.length).toBeGreaterThan(0);
  expect(complete).not.toHaveBeenCalled();
});

it('checks each design against its own requirements and accepts equivalent units', async () => {
  const questions: GuidedQuestion[] = JSON.parse(
    readFileSync('../../site/practice/design/briefs.json', 'utf8'),
  );
  for (const question of questions) {
    const stage = guidedStages(question)[0];
    const conflict = question.requirements
      ?.map((requirement) =>
        designStep(question, stage, 'We will not support this requirement: ' + requirement),
      )
      .find((step) => step.feedback);
    expect(conflict?.feedback, question.id).toBeTruthy();
    const receipt = await runCoachTurn({ step: conflict!, signal });
    expect(receipt.feedback, question.id).toEqual(conflict!.feedback);
  }
  const limiter = questions.find((q) => q.id === 'design-request-admission')!;
  const stage = guidedStages(limiter)[0];
  const revised = await runCoachTurn({
    step: designStep(limiter, stage, 'Allow 6000 requests per minute per customer.'),
    signal,
  });
  expect(revised.feedback).toEqual({ observation: stage.check, question: stage.reference });
  const latency = 'Keep the extra time for at least 95% of checks within 0.02 seconds.';
  const slow = await runCoachTurn({ step: designStep(limiter, stage, latency), signal });
  expect(slow.feedback?.question).toContain(
    '0.02 seconds where the question specifies 10 milliseconds',
  );
});

it('never runs a tool that cannot return evidence before the last model round', async () => {
  const execute = vi.fn(async () => '{}');
  const complete = vi.fn(async () => ({
    text: '',
    calls: [{ id: 'request', name: 'run_tests', args: {} }],
  }));
  await expect(
    runCoachTurn({ step, signal, complete, execute, tools: ['run_tests'] }),
  ).rejects.toThrow('turn limit');
  expect(complete).toHaveBeenCalledTimes(6);
  expect(execute).toHaveBeenCalledTimes(5);
});
