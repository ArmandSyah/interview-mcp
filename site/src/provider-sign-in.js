import { AuthClient } from '@supabase/supabase-js';
import { createProviderSignIn } from '../../shared/online-interview/oauth.mjs';

function connect(nonce) {
  const popup = window.open('about:blank', '_blank');
  if (!popup) throw new Error('Allow a pop-up for sign-in and try again.');
  popup.opener = null;
  const channel = new BroadcastChannel('iw-login-' + nonce);
  return {
    send(url, signal) {
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        channel.onmessage = ({ data }) => {
          if (data?.error) reject(new Error(data.error));
          else if (data?.code) resolve(data.code);
        };
        popup.location.replace(url);
      });
    },
    close() {
      channel.close();
      popup.close();
    },
  };
}

export function providerSignIn(api, config) {
  const {
    supabaseUrl: origin,
    publishableKey: publicKey,
    oauthProviders,
    oauthCallbackUrl: callback,
  } = config;
  if (!oauthProviders || !callback || new URL(callback).origin !== location.origin) return {};
  const providers = oauthProviders.split(',');
  const flow = createProviderSignIn({
    AuthClient,
    api,
    origin,
    publicKey,
    providers,
    callback,
    connect,
  });
  return { providers, browserSignIn: flow.start, cancelBrowserSignIn: flow.cancel };
}
