import { timingSafeEqual } from 'node:crypto';
import { readBody } from '../_shared/body.ts';

// The gateway token identifies the server that checked network capacity.
// Supabase Auth still validates the user's own token on every submitted run.
export function gatewayRequest(request: Request, secret?: string) {
  const supplied = request.headers.get('X-IWB-Gateway') ?? '';
  const key = /^[0-9a-f]{64}$/;
  if (!secret || !key.test(secret) || !key.test(supplied)) return false;
  const encoder = new TextEncoder();
  return timingSafeEqual(encoder.encode(secret), encoder.encode(supplied));
}

export async function checkNetwork(
  request: Request,
  reserve: (address: string) => Promise<number>,
): Promise<Response> {
  const body = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(await readBody(request, 128)),
  );
  if (typeof body?.addressHash !== 'string' || !/^[0-9a-f]{64}$/.test(body.addressHash)) {
    return new Response(null, { status: 400 });
  }
  const wait = await reserve(body.addressHash);
  if (!Number.isInteger(wait) || wait < 0 || wait > 60) return new Response(null, { status: 503 });
  if (wait > 0) {
    return new Response(null, {
      status: 429,
      headers: { 'Retry-After': String(wait), 'Cache-Control': 'no-store' },
    });
  }
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
