import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { expect, it } from 'vitest';

const hasDisplayTools =
  process.platform === 'linux' &&
  spawnSync('bash', [
    '-c',
    'for tool in xvfb-run Xvfb xauth openbox setsid; do command -v "$tool" >/dev/null || exit 1; done',
  ]).status === 0;

it.skipIf(!hasDisplayTools)(
  'keeps the X display available while a cancelled recorder closes',
  async () => {
    // An X socket connection proves the server still runs. Its socket file can outlive it.
    const recorder = `
    const { createConnection } = require('node:net');
    const socketPath = '/tmp/.X11-unix/X' + process.env.DISPLAY.slice(1).split('.')[0];
    function checkDisplay(done) {
      const first = createConnection('\\0' + socketPath);
      first.once('connect', () => { first.destroy(); done(); });
      first.once('error', () => {
        const socket = createConnection(socketPath);
        socket.once('connect', () => { socket.destroy(); done(); });
        socket.once('error', error => { console.error(error.message); process.exit(1); });
      });
    }
    process.once('SIGTERM', () => setTimeout(() => {
      checkDisplay(() => { console.log('display available at shutdown'); process.exit(37); });
    }, 250));
    setInterval(() => {}, 1000);
    checkDisplay(() => console.log('recorder ready'));
  `;
    const child = spawn(
      'bash',
      ['scripts/record-linux-session.sh', process.execPath, '-e', recorder],
      {
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const ended = once(child, 'close');
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.stderr.on('data', (chunk) => {
      output += chunk;
    });
    try {
      await expect.poll(() => output, { timeout: 10000 }).toContain('recorder ready');
      // This is how an interrupted terminal signals its foreground process group.
      process.kill(-child.pid!, 'SIGTERM');
      const [status, signal] = await ended;
      expect(signal, output).toBeNull();
      expect(status, output).toBe(37);
      expect(output).toContain('display available at shutdown');
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    }
  },
  15000,
);
