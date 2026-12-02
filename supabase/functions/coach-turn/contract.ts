import { z } from 'zod';
import catalog from './catalog.json' with { type: 'json' };

const evidence = z.strictObject({
  problemId: z.string().regex(/^\d{4}-[a-z0-9-]{1,100}$/),
  language: z.enum(['python', 'cpp', 'go', 'java', 'csharp', 'rust', 'javascript', 'typescript']),
  catalogVersion: z.string().regex(/^[0-9a-f]{64}$/),
  exampleIndex: z.number().int().nonnegative(),
  outcome: z.enum(['wrong_answer', 'execution_error']),
  actualText: z.string().max(256).optional(),
});
export type Evidence = z.infer<typeof evidence>;
export const requestSchema = z.discriminatedUnion('operation', [
  evidence.extend({
    operation: z.literal('start'),
    turnId: z.uuid(),
    localAttemptId: z.uuid(),
    draftRevision: z.uuid(),
    testedRevision: z.uuid(),
    shareExample: z.boolean(),
  }),
  z.strictObject({ operation: z.literal('read'), turnId: z.uuid() }),
  z.strictObject({ operation: z.literal('cancel'), turnId: z.uuid() }),
]);
export const published: Record<string, { version: string; count: number; pair: number[] }> =
  catalog;
export function allowedPrompts(data: Evidence) {
  if (data.outcome === 'execution_error') return ['first-failing-operation'];
  const choices = ['intermediate-value', 'boundary-check'];
  if (published[data.problemId].pair.includes(data.exampleIndex)) {
    choices.unshift('last-adjacent-pair');
  }
  return choices;
}
export function runtimeEvidence(input: Evidence): Evidence {
  const { problemId, language, catalogVersion, exampleIndex, outcome, actualText } = input;
  return {
    problemId,
    language,
    catalogVersion,
    exampleIndex,
    outcome,
    ...(actualText !== undefined ? { actualText } : {}),
  };
}
