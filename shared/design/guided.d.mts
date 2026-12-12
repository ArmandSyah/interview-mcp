export interface GuidedQuestion {
  id: string;
  title: string;
  revision?: string;
  rubric?: ReadonlyArray<{key: string; prompt: string}>;
  brief_md?: string;
  starter_diagram?: {source: string; target: string; label: string} | null;
  requirements?: readonly string[];
  constraints?: readonly string[];
  scenarios?: readonly string[];
}
export interface GuidedStage {
  key: 'scope' | 'data' | 'interfaces' | 'path' | 'capacity' | 'review';
  title: string;
  prompt: string;
  context: string;
  check: string;
  reference: string;
  prediction?: {statement: string; expected: boolean; explanation: string};
}
export function guidedStages(question: GuidedQuestion): GuidedStage[];
export function designRequirementFeedback(question: GuidedQuestion, answer: string): {observation: string; question: string} | null;

export function designStep(question: GuidedQuestion, stage: GuidedStage, answer: string): {
  kind: 'design';
  check: string;
  reference: string;
  feedback: ReturnType<typeof designRequirementFeedback>;
};
