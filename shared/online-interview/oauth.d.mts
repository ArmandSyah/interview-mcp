export type Provider = 'google' | 'github';
export function callbackCode(params: URLSearchParams): string;
export function createProviderSignIn(options: {
  AuthClient: new (...args: never[]) => unknown;
  api: {
    getSession(): Promise<unknown>;
    setSession(session: { access_token: string; refresh_token: string }): Promise<unknown>;
  };
  origin: string;
  publicKey: string;
  providers: Provider[];
  callback: string;
  connect(nonce: string): {
    send(url: string, signal: AbortSignal): Promise<string>;
    close(): void;
  };
}): {
  start(provider: Provider, owner: string | null, signal?: AbortSignal): Promise<void>;
  cancel(): void;
};
