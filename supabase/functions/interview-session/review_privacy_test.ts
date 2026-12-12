import { assertEquals } from '@std/assert';

Deno.test({
  name: 'the review module loads without permission to read or write the environment',
  permissions: { env: false },
  async fn() {
    const { runReview } = await import('./review.ts');
    let sent = false;
    let settled: boolean | undefined;
    await runReview({
      claim: () =>
        Promise.resolve({
          jobId: 'job',
          token: 'token',
          attempt: 1,
          answerSeq: 2,
          title: 'Interview',
          stage: 'data',
          criterion: 'What changes?',
          answer: 'Private answer',
        }),
      settle: (success) => {
        settled = success;
        return Promise.resolve();
      },
    }, () => {
      sent = true;
      return Promise.resolve('unreachable');
    });
    assertEquals({ sent, settled }, { sent: false, settled: false });
  },
});
