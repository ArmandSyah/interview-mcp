import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve('../..');
const result = spawnSync(
  'uv',
  [
    'run',
    '--group',
    'desktop',
    '--with',
    'pyinstaller',
    'pyinstaller',
    '--noconfirm',
    '--clean',
    '--distpath',
    resolve('.'),
    '--workpath',
    resolve(root, 'build/desktop'),
    resolve('backend.spec'),
  ],
  { cwd: root, stdio: 'inherit' },
);
if (result.status !== 0) process.exit(result.status ?? 1);
const runtime = spawnSync(
  'uv',
  ['run', '--frozen', '--group', 'desktop', 'python', 'apps/desktop/scripts/prepare_python.py'],
  { cwd: root, stdio: 'inherit' },
);
process.exit(runtime.status ?? 1);
