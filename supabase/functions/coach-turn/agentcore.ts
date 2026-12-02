import { allowedPrompts, type Evidence } from './contract.ts';

type Config = {
  tokenOrigin: string;
  clientId: string;
  clientSecret: string;
  runtimeArn: string;
  qualifier: string;
};
export function createRuntime(config: Config, requestFetch: typeof fetch = fetch) {
  const arn = /^arn:aws:bedrock-agentcore:([a-z0-9-]+):\d{12}:runtime\/[a-zA-Z0-9_-]+$/.exec(
    config.runtimeArn,
  );
  if (!arn || !/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(config.qualifier)) {
    throw new Error('Invalid runtime');
  }
  const origin = new URL(config.tokenOrigin);
  if (
    origin.origin !== config.tokenOrigin || origin.protocol !== 'https:' ||
    !origin.hostname.endsWith('.amazoncognito.com')
  ) throw new Error('Invalid Cognito origin');
  const tokenUrl = new URL('/oauth2/token', origin);
  const invokeUrl = new URL(
    `https://bedrock-agentcore.${arn[1]}.amazonaws.com/runtimes/${
      encodeURIComponent(config.runtimeArn)
    }/invocations`,
  );
  invokeUrl.searchParams.set('qualifier', config.qualifier);
  let cached: { token: string; until: number } | undefined;
  return async (data: Evidence, signal: AbortSignal): Promise<string> => {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
    if (!cached || cached.until <= Date.now()) {
      const response = await requestFetch(tokenUrl, {
        method: 'POST',
        redirect: 'error',
        signal: deadline,
        headers: {
          Authorization: 'Basic ' + btoa(config.clientId + ':' + config.clientSecret),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          scope: 'workbench/coach.invoke',
        }),
      });
      if (!response.ok) throw new Error('Machine authentication failed');
      const result = await response.json();
      if (
        typeof result.access_token !== 'string' || !result.access_token ||
        result.token_type?.toLowerCase() !== 'bearer' ||
        !Number.isFinite(result.expires_in) || result.expires_in <= 0
      ) throw new Error('Invalid machine token');
      cached = { token: result.access_token, until: Date.now() + (result.expires_in - 60) * 1000 };
    }
    const response = await requestFetch(invokeUrl, {
      method: 'POST',
      redirect: 'error',
      signal: deadline,
      headers: {
        Authorization: 'Bearer ' + cached.token,
        'Content-Type': 'application/json',
        'X-Amzn-Bedrock-AgentCore-Runtime-Session-Id': crypto.randomUUID(),
      },
      body: JSON.stringify(data),
    });
    if (!response.ok) throw new Error('Runtime unavailable');
    const result = await response.json();
    if (result.promptVersion !== 1 || !allowedPrompts(data).includes(result.promptId)) {
      throw new Error('Invalid runtime decision');
    }
    return result.promptId;
  };
}
