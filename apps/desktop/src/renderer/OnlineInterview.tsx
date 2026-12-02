import { useEffect, useRef, useState } from 'react';
import {
  openInterview,
  type InterviewContext,
} from '../../../../shared/online-interview/panel.mjs';
import '../../../../shared/online-interview/panel.css';

export function OnlineInterview({
  offline,
  openQuestion,
  context,
}: {
  offline: boolean;
  openQuestion?: (kind: 'coding' | 'design', id: string) => void;
  context: () => InterviewContext | null;
}) {
  const [options, setOptions] = useState<{
    enabled: boolean;
    publicSignup: boolean;
    browserSignIn: boolean;
  }>();
  const current = useRef(context);
  current.current = context;
  useEffect(() => {
    let live = true;
    if (!window.interview.onlineConfiguration) return;
    void window.interview
      .onlineConfiguration()
      .then((o) => {
        if (live) setOptions(o);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!options?.enabled || offline) return null;
  return (
    <button
      className="secondary small"
      onClick={() =>
        openInterview(
          {
            identity: () => window.interview.onlineIdentity(),
            signIn: (email, password) => window.interview.onlineSignIn(email, password),
            ...(options.publicSignup
              ? {
                  signUp: (email: string, password: string) =>
                    window.interview.onlineSignUp(email, password),
                }
              : {}),
            signOut: () => window.interview.onlineSignOut(),
            ...(options.browserSignIn
              ? { browserSignIn: () => window.interview.onlineBrowserSignIn() }
              : {}),
            request: (endpoint, owner, payload) =>
              window.interview.onlineRequest(endpoint, owner, payload),
          },
          () => current.current(),
          openQuestion,
        )
      }
    >
      Online interview
    </button>
  );
}
