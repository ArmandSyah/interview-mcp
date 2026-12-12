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

await build({
  entryPoints: ['src/main/index.ts', 'src/main/preload.ts'],
  bundle: true,
  define: { __PACKAGED_INTERVIEW_ACCOUNT__: JSON.stringify(packagedAccount) },
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  outdir: 'dist/main',
  outExtension: { '.js': '.cjs' },
  external: ['electron'],
  sourcemap: true,
});
