import { callbackCode } from '../../shared/online-interview/oauth.mjs';

const params = new URLSearchParams(location.search);
const failure = new URLSearchParams(location.hash.slice(1));
for (const key of ['error', 'error_code']) {
  if (failure.has(key)) params.set(key, failure.get(key));
}
history.replaceState(null, '', location.pathname);
const state = params.get('state');
if (params.getAll('state').length === 1 && /^[0-9a-f-]{36}$/.test(state)) {
  const channel = new BroadcastChannel('iw-login-' + state);
  try {
    channel.postMessage({ code: callbackCode(params) });
  } catch (error) {
    channel.postMessage({ error: error.message });
  }
  channel.close();
  window.close();
}
