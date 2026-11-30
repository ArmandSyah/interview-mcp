export type ChatProvider = "chatgpt" | "claude";
export type ExcerptContext = {
  title: string;
  description: string;
  language?: string;
  draftLabel: string;
  draftToggle: string;
  draft: string;
};
export const excerptLimit: number;
export function providerChatUrl(provider: unknown): string;
export function coachExcerpt(
  context: ExcerptContext,
  includeDraft: boolean,
): string;
export function mountProviderChat(
  container: HTMLElement,
  getContext: () => ExcerptContext,
  actions?: {
    copy?: (text: string) => Promise<void>;
    open?: (provider: ChatProvider) => Promise<void>;
  },
): () => void;
