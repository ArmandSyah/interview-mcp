import { readCatalog } from '../shared/question-plans.mjs';
import { publishSamples } from './publish-samples.mjs';
import { build } from 'esbuild';
import { validateConfig } from './src/config.js';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { stagingConfig } from './staging/settings.mjs';
const staging = process.argv.includes('--staging');
const output = staging ? 'dist-staging' : 'dist';
const published = JSON.parse(await readFile('public/config.json', 'utf8'));
const config = staging ? stagingConfig(published, process.env.IWB_STAGING_CONFIG) : published;
validateConfig(config);
await rm(output, { recursive: true, force: true });
await mkdir(output + '/fonts', { recursive: true });
for (const file of ['styles.css', 'auth-callback.html', 'appearance.css', 'appearance.js', 'fonts/roboto-latin-wght-normal.woff2', 'fonts/Roboto-LICENSE.txt']) {
  await cp(`public/${file}`, `${output}/${file}`);
}
await writeFile(output + '/config.json', JSON.stringify(config, null, 2) + '\n');
if (staging) {
  for (const file of ['_headers', '_routes.json', '404.html'])
    await cp('staging/' + file, output + '/' + file);
}
await publishSamples(output, readCatalog());
await build({ entryPoints: ['src/app.js', 'src/auth-callback.js'], bundle: true, format: 'esm', outdir: output, minify: true, target: 'es2022', sourcemap: false });
