import type { CoachInput } from './handler.ts';

type Operation = 'start' | 'finish' | 'fail';
export type ReceiptStore = (args: {
  operation: Operation;
  owner_id: string;
  turn_hash: string;
  request_hash: string;
  sealed_reply?: string;
}) => Promise<{ state: string; ciphertext?: string }>;

const encoder = new TextEncoder();
async function digest(value: string) {
  const data = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(data), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// The browser supplies a random 256-bit turn ID. Neither the database nor the model gets this key.
export async function chatReceipt(
  store: ReceiptStore,
  user: string,
  turnId: string,
  input: CoachInput,
) {
  const owner = user + ':' + turnId;
  const turn_hash = await digest(owner);
  const request_hash = await digest(owner + ':' + JSON.stringify(input));
  const key = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(turnId.match(/../g)!, (pair) => parseInt(pair, 16)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  );
  const additionalData = encoder.encode(request_hash);
  async function seal(reply: string) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData },
      key,
      encoder.encode(reply),
    );
    return btoa(String.fromCharCode(...iv, ...new Uint8Array(ciphertext)));
  }
  return async (operation: Operation, reply?: string) => {
    const receipt = await store({
      operation,
      owner_id: user,
      turn_hash,
      request_hash,
      ...(reply !== undefined && { sealed_reply: await seal(reply) }),
    });
    if (receipt.state !== 'ready') return { state: receipt.state };
    if (!receipt.ciphertext) throw new Error('Missing reply');
    const bytes = Uint8Array.from(atob(receipt.ciphertext), (c) => c.charCodeAt(0));
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData },
      key,
      bytes.slice(12),
    );
    return { state: 'ready', reply: new TextDecoder().decode(decrypted) };
  };
}
