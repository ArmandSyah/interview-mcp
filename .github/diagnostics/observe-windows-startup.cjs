const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const source = execFileSync('git', ['show', 'e68909b7a6b79581b0a65f78053f2b3c9266c12a:apps/desktop/tests/e2e/startup-recovery.spec.ts'], { encoding: 'utf8' });
const hook = "const exited = app.waitForEvent('close', { timeout: 5000 });";
if (!source.includes(hook)) throw new Error('The baseline close observer changed');
const measured = source.replace(hook, `
        const start = Date.now();
        const launcher = app.process();
        const capture = async (label: string) => {
          const lines = (await readFile(lifecyclePath, 'utf8')).trim().split('\\n').map(l => JSON.parse(l));
          console.log(JSON.stringify({watch: label, elapsedMs: Date.now() - start, lifecycle: lines, electron: processPresence(lines[0]?.pid), launcher: { ...processPresence(launcher.pid), exitCode: launcher.exitCode }}));
        };
        const delayed = setTimeout(() => void capture('five-second-deadline'), 5000);
        const exited = app.waitForEvent('close', { timeout: 30000 }).finally(() => clearTimeout(delayed));`).replace('await exited;', "await exited; await capture('playwright-close');");
writeFileSync('tests/e2e/startup-observed-baseline.spec.ts', measured);
