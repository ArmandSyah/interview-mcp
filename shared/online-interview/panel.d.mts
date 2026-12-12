export type InterviewContext = {
  kind: "coding" | "design";
  questionId: string;
  title?: string;
  questionRevision?: string;
  language?: string;
  code?: string;
  hasSubmissionRoute?: boolean;
  rerunCase?: { target: "local" | "server"; start: (input: unknown[]) => void };
  revealLine?: (line: number) => void;
  answerStage?: string;
  answer?: string;
  localResult?: {
    caseIndex: number;
    input: string;
    expected: string;
    actual: string;
    outcome: "passed" | "wrong_answer" | "execution_error";
  };
  diagram?: { nodes: string[]; connections: string[] };
};
export type InterviewTransport = {
  identity(): Promise<string | null>;
  observeIdentity?(fn: (id: string | null) => void): () => void;
  signUp?(email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  providers?: ('google' | 'github')[];
  browserSignIn?(provider: 'google' | 'github', owner: string | null, signal: AbortSignal): Promise<void>;
  request(
    endpoint: "interview-session" | "code-runs",
    userId: string,
    payload: object,
    signal?: AbortSignal,
  ): Promise<unknown>;
};
export function openInterview(
  account: InterviewTransport,
  getContext: () => InterviewContext | null,
  openQuestion?: (kind: "coding" | "design", id: string) => void,
  initialMode?: "examples" | "submit",
): void;
