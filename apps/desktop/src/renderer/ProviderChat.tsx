import { useEffect, useRef } from 'react';
import {
  mountProviderChat,
  type ExcerptContext,
} from '../../../../site/practice/provider-chat.mjs';
import '../../../../site/practice/provider-chat.css';

export function ProviderChat({
  questionId,
  context,
}: {
  questionId: string;
  context: ExcerptContext;
}) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(context);
  latest.current = context;
  useEffect(() => {
    if (!host.current) return;
    return mountProviderChat(host.current, () => latest.current, {
      copy: (text) => window.interview.copyCoachExcerpt(text),
      open: (provider) => window.interview.openProviderChat(provider),
    });
  }, [questionId]);
  return <div ref={host} />;
}
