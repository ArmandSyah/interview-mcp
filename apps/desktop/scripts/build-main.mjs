import { readCatalog } from '../../../shared/question-plans.mjs';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { validateConfig } from '../../../site/src/config.js';

const config = validateConfig(
  JSON.parse(await readFile(new URL('../../../site/public/config.json', import.meta.url), 'utf8')),
);
const packagedAccount =
  config.hostedInterview === 'enabled'
    ? {
        project: config.supabaseUrl,
        submissionOrigin: config.submissionOrigin,
        oauthProviders: config.oauthProviders,
        publicKey: config.publishableKey,
        publicSignup: config.signupMode === 'public',
      }
    : {};
if (packagedAccount.project && new URL(packagedAccount.project).protocol !== 'https:') {
  throw new Error(
    'Packaged interviews require a hosted HTTPS project. Use launch variables for local development.',
  );
}

const catalog = readCatalog();
const proQuestions = {
  coding: catalog.coding
    .filter((q) => q.tier === 'pro')
    .map((q) => ({
      id: q.id,
      title: q.title,
      tags: q.topics,
      pattern_tags: [],
      difficulty: q.difficulty.toLowerCase(),
      tier: 'pro',
    })),
  design: catalog.design.filter((q) => q.tier === 'pro'),
};

await build({
  entryPoints: ['src/main/index.ts', 'src/main/preload.ts'],
  bundle: true,
  define: {
    __PACKAGED_INTERVIEW_ACCOUNT__: JSON.stringify(packagedAccount),
    __PRO_QUESTIONS__: JSON.stringify(proQuestions),
  },
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  outdir: 'dist/main',
  outExtension: { '.js': '.cjs' },
  external: ['electron'],
  sourcemap: true,
});
