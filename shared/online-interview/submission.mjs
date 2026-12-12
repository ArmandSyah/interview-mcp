// This guard reduces accidental repeats. Postgres checks the account across devices.
let lastOwner, retryAt = 0;

export function beginSubmission(owner) {
  const now = performance.now();
  if (owner === lastOwner && now < retryAt) {
    const seconds = Math.ceil((retryAt - now) / 1000);
    throw new Error(`Wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'} before another run.`);
  }
  lastOwner = owner;
  retryAt = now + 5000;
}

export function runLimitMessage(headers) {
  const wait = Number(headers.get('Retry-After'));
  const seconds = Number.isInteger(wait) && wait > 0 && wait <= 86400 ? wait : 5;
  return `Run limit reached. Wait at least ${seconds} ${seconds === 1 ? 'second' : 'seconds'} before trying again.`;
}

// Supabase counts individual starts in a rolling window. Reviews reset together.
export function allowanceText(plan, kind) {
  const usage = plan?.[kind];
  const runs = kind === 'runs';
  const label = runs ? 'Hosted runs' : 'Coach reviews';
  if (!Number.isSafeInteger(usage?.limit) || !Number.isSafeInteger(usage.remaining) ||
      usage.remaining < 0 || usage.remaining > usage.limit)
    return label + ' · Allowance unavailable.';
  if (!usage.limit) return label + ' are unavailable on this plan.';
  const count = label + ' remaining ' + usage.remaining + ' of ' + usage.limit + '.';
  if (runs && usage.remaining === usage.limit) return count;
  const time = Date.parse(usage.resetAt);
  if (!Number.isFinite(time)) return count + ' Reset time unavailable.';
  const local = new Date(time).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
  return count + (runs ? ' The oldest run stops counting on ' : ' Reviews reset ') + local + '.';
}
