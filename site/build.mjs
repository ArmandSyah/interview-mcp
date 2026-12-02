import { build } from 'esbuild';
import { validateConfig } from './src/config.js';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
const config = JSON.parse(await readFile('public/config.json', 'utf8'));
validateConfig(config);
await rm('dist', { recursive: true, force: true });
await mkdir('dist/fonts', { recursive: true });
for (const file of ['styles.css', 'appearance.css', 'appearance.js', 'config.json', 'coding-workbench.png', 'design-workbench.png', 'fonts/roboto-latin-wght-normal.woff2', 'fonts/Roboto-LICENSE.txt']) {
  await cp(`public/${file}`, `dist/${file}`);
}
const home = await readFile('public/index.html', 'utf8');
const sample = await readFile(new URL('./sample-debrief.html', import.meta.url), 'utf8');
await writeFile('dist/index.html', home.replace('<!-- sample-debrief -->', sample.trim()));
await build({ entryPoints: ['src/app.js'], bundle: true, format: 'esm', outfile: 'dist/app.js', minify: true, target: 'es2022', sourcemap: false });
