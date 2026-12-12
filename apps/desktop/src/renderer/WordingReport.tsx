import { useEffect, useRef } from 'react';
import { mountWordingReport } from '../../../../site/practice/wording-report.mjs';

export function WordingReport({ id, kind }: { id: string; kind: 'coding' | 'design' }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    return mountWordingReport(host.current, id, kind, (text) =>
      window.interview.copyCoachExcerpt(text),
    );
  }, [id, kind]);
  return <div ref={host} />;
}
