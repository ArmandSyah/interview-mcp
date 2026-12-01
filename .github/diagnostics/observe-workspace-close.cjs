const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
let source = execFileSync('git', ['show', '7d3f221e448891f5cf500fe0d80d564056a413b9:apps/desktop/tests/e2e/workspace-load-close.spec.ts'], { encoding: 'utf8' });
function replace(from, to) {
  if (!source.includes(from)) throw Error('Original fixture changed: '+from);
  source = source.replace(from, () => to);
}
replace("    const entry = join(data, 'load-error-entry.cjs');", "    const entry = join(data, 'load-error-entry.cjs');\n    const lifecycle = join(data, 'lifecycle.jsonl');");
replace("const childProcess = require('node:child_process');", [
  "const childProcess = require('node:child_process');",
  "const log = (event, values = {}) => fs.appendFileSync(${JSON.stringify(lifecycle)}, JSON.stringify({event, time: Date.now(), ...values}) + '\\\\n');",
  "log('bootstrap', {pid:process.pid});",
  "for (const e of ['before-quit','will-quit']) electron.app.on(e, () => log(e));",
  "electron.app.on('quit', (_e,code) => log('quit',{code}));",
  "electron.app.on('browser-window-created', (_e,w) => w.once('closed', () => log('window-closed')));",
  "process.once('exit', code => log('process-exit',{code}));"
].join('\n'));
replace("    try {\n      await expect", `    const launcher = app.process();
    let closed = false;
    let start = 0;
    function presence(pid?: number) {
      if (!pid) return 'unknown';
      try { process.kill(pid, 0); return 'present'; } catch (err) { return (err as NodeJS.ErrnoException).code === 'ESRCH' ? 'absent' : 'unknown'; }
    }
    async function capture(stage: string) {
      const events = (await readFile(lifecycle, 'utf8')).trim().split('\\n').map(l => JSON.parse(l));
      console.log(JSON.stringify({stage, failure, elapsedMs: Date.now()-start, events, electron:presence(events[0].pid), launcher:presence(launcher.pid), exitCode:launcher.exitCode, closed}));
    }
    try {
      await expect`);
replace('      let closed = false;', '      start = Date.now();');
replace("      expect(await readFile(path, 'utf8')).toBe(saved);\n    } finally {", `      expect(await readFile(path, 'utf8')).toBe(saved);
      await capture('completed');
    } catch (err) {
      await capture('original-deadline');
      for (let i=0;!closed && i<40;i++) await new Promise(resolve=>setTimeout(resolve,500));
      await capture('before-cleanup');
      throw err;
    } finally {`);
writeFileSync('tests/e2e/observed-workspace-close.spec.ts', source);
