import { readCatalog } from '../shared/question-plans.mjs';
import { publishSamples } from './publish-samples.mjs';
import { build } from 'esbuild';
import { validateConfig } from './src/config.js';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { stagingConfig } from './staging/settings.mjs';
import { anonymousConfig, buildTarget } from './production/settings.mjs';
const { staging, production, root: output } = buildTarget();
const published = production ? anonymousConfig : JSON.parse(await readFile('public/config.json', 'utf8'));
const config = staging ? stagingConfig(published, process.env.IWB_STAGING_CONFIG) : published;
validateConfig(config);
await rm(output, { recursive: true, force: true });
await mkdir(output + '/fonts', { recursive: true });
for (const file of ['styles.css', 'appearance.css', 'appearance.js', 'fonts/roboto-latin-wght-normal.woff2', 'fonts/Roboto-LICENSE.txt']) {
  await cp(`public/${file}`, `${output}/${file}`);
}
if (!production) await cp('public/auth-callback.html', output + '/auth-callback.html');
await writeFile(output + '/config.json', JSON.stringify(config, null, 2) + '\n');
if (staging) {
  for (const file of ['_routes.json', '404.html'])
    await cp('staging/' + file, output + '/' + file);
  const headers = await readFile('staging/_headers', 'utf8');
  const project = config.supabaseUrl ? ' ' + new URL(config.supabaseUrl).origin : '';
  await writeFile(output + '/_headers', headers.replace("connect-src 'self'", "connect-src 'self'" + project));
}
if (production) {
  for (const file of ['_headers', '404.html'])
    await cp('production/' + file, output + '/' + file);
}
await publishSamples(output, readCatalog(), { production });
const entryPoints = production ? { app: 'src/workspace.js' } : ['src/app.js', 'src/auth-callback.js'];
await build({ entryPoints, bundle: true, format: 'esm', outdir: output, minify: true, target: 'es2022', sourcemap: false });
