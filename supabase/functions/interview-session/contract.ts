import { z } from 'zod';

const identifier = z.uuid();
const revision = z.number().int().positive();
const stage = z.enum([
  'scope',
  'data',
  'interfaces',
  'path',
  'capacity',
  'review',
  'intake',
  'approach',
  'implementation',
  'debugging',
  'transfer',
]);
const consent = z.strictObject({
  storage: z.boolean(),
  model: z.boolean(),
  execution: z.boolean(),
});
const mutate = { sessionId: identifier, commandId: identifier, expectedRevision: revision };
const text = z.string().max(8000);
export const commands = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('start'),
    commandId: identifier,
    questionId: z.string().regex(/^[a-z0-9-]{1,128}$/),
    questionRevision: z.string().regex(/^[0-9a-f]{64}$/).optional(),
    kind: z.enum(['coding', 'design']),
    mode: z.enum(['guided', 'mock']),
    consent,
  }),
  z.strictObject({
    action: z.literal('list'),
    offset: z.number().int().min(0).max(100000).optional(),
  }),
  z.strictObject({
    action: z.enum(['read', 'export']),
    sessionId: identifier,
    afterSeq: z.number().int().min(0).optional(),
  }),
  z.strictObject({
    ...mutate,
    action: z.enum(['answer', 'revise']),
    stage: stage.optional(),
    answer: text,
    diagram: z.strictObject({
      nodes: z.array(z.string().min(1).max(160)).max(64),
      connections: z.array(z.string().min(1).max(320)).max(128),
    }).optional(),
  }),
  z.strictObject({
    ...mutate,
    action: z.enum([
      'hint',
      'clarify',
      'continue',
      'skip',
      'requestReview',
      'finish',
      'cancel',
      'delete',
    ]),
  }),
  z.strictObject({ action: z.enum(['readDebrief', 'compareDebrief']), sessionId: identifier }),
  z.strictObject({
    action: z.literal('createDebrief'),
    sessionId: identifier,
    turns: z.array(z.number().int().positive()).min(1).max(6),
  }),
  z.strictObject({ ...mutate, action: z.literal('revisit'), stage }),
  z.strictObject({ ...mutate, action: z.literal('consent'), consent }),
  z.strictObject({ ...mutate, action: z.literal('attachRun'), runId: identifier }),
  z.strictObject({
    ...mutate,
    action: z.literal('shareRun'),
    caseIndex: z.number().int().min(0).max(4095),
    draftRevision: z.string().min(1).max(128),
    actual: z.string().max(2048),
    outcome: z.enum(['passed', 'wrong_answer', 'execution_error']),
  }),
]);
export type InterviewCommand = z.infer<typeof commands>;
