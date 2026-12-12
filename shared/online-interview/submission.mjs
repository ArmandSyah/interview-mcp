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
