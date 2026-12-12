// Optional coding journey. Only the two drafts from the repository may enter the queue.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import { build } from 'esbuild';

export async function localGrading(language, runner, root, settings, sql) {
  const python = process.env.INTERVIEW_DESKTOP_PYTHON || 'python3';
  const argv = ['-m', 'tests.online_guest', language, runner];
  const cwd = '../..';
  const drafts = execFileSync(python, [...argv, '--drafts'], { cwd, encoding: 'utf8' }).trim();
  const allowed = JSON.parse(drafts);
  const key = randomBytes(32).toString('hex');
  Object.assign(settings, {
    IWB_GATEWAY_TOKEN: key,
    CODE_RUNS_ENABLED: 'true',
    CODE_RUNS_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  });
  const origin = settings.SUPABASE_URL;
  // Simulate the two HTTPS origins at the Pages boundary. Restrict all upstream calls to loopback.
  const site = 'https://site.invalid';
  const project = 'https://local.supabase.co';
  await build({
    entryPoints: {
      gateway: '../../site/functions/api/_middleware.js',
      submit: '../../site/functions/api/code-runs.js',
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outExtension: { '.js': '.cjs' },
    outdir: root,
    banner: {
      js: `function fetch(url, options) {
        const target = new URL(url);
        if (target.origin !== '${project}') throw Error('Unexpected upstream');
        return globalThis.fetch('${origin}' + target.pathname, options);
      }`,
    },
  });
  const gateway = await import(join(root, 'gateway.cjs'));
  const submit = await import(join(root, 'submit.cjs'));
  const env = {
    WORKBENCH_ORIGIN: site,
    IWB_GATEWAY_TOKEN: key,
    IWB_SUPABASE_URL: project,
    IWB_PUBLIC_KEY: settings.SUPABASE_ANON_KEY,
  };
  const routes = {
    iwb_check_submission_network: "iwb_check_submission_network(:'address_hash')",
    iwb_microvm_languages:
      "iwb_microvm_languages(array(select jsonb_array_elements_text(:'heartbeat')))",
    iwb_judge_work: "iwb_judge_work(:'action', :'args')",
    iwb_code_run: "iwb_code_run(:'action', :'candidate', :'args')",
    iwb_reserve_guest_seconds: "iwb_reserve_guest_seconds(:'kind', :'slot', :'cases')",
  };
  const ready = Promise.withResolvers();
  let worker;
  return {
    drafts,
    async start() {
      worker = spawn(python, argv, {
        cwd,
        env: { ...process.env, ...settings, IWB_MICROVM_DIGEST: '0'.repeat(64) },
        stdio: 'inherit',
      });
      worker.once('exit', (code) =>
        ready.reject(new Error('Judge stopped before startup: ' + code)),
      );
      worker.once('error', ready.reject);
      const timer = setTimeout(
        () => ready.reject(new Error('No judge heartbeat in 90 seconds')),
        90000,
      );
      try {
        await ready.promise;
      } finally {
        clearTimeout(timer);
      }
    },
    async stop() {
      if (worker?.kill()) await once(worker, 'exit');
    },
    rpc(path, values) {
      const fn = path.slice('/rest/v1/rpc/'.length);
      assert.ok(Object.hasOwn(routes, fn), fn);
      const args = Object.entries(values).flatMap(([name, value]) => [
        '-v',
        name + '=' + (typeof value === 'string' ? value : JSON.stringify(value)),
      ]);
      const result = JSON.parse(
        sql('set role service_role; select to_jsonb(public.' + routes[fn] + ');', args),
      );
      if (fn === 'iwb_microvm_languages' && values.heartbeat.includes(language)) ready.resolve();
      if (fn === 'iwb_judge_work' && values.action === 'progress')
        console.log(language, result.mode, 'completed', values.args.completed, 'cases');
      if (fn === 'iwb_judge_work' && ['finish', 'fail'].includes(values.action))
        console.log(
          language,
          result.mode,
          result.status,
          result.report?.passed,
          'of',
          result.report?.total,
        );
      return result;
    },
    async request(req, body) {
      const headers = new Headers(req.headers);
      if (headers.get('origin') === origin) headers.set('origin', site);
      headers.set('CF-Connecting-IP', '127.0.0.1');
      const request = new Request(site + req.url, {
        method: req.method,
        headers,
        body: body || undefined,
      });
      const data = {};
      return gateway.onRequest({
        request,
        data,
        env,
        next: () => submit.onRequest({ request, data }),
      });
    },
    verifyDraft(body) {
      const command = JSON.parse(body);
      assert.equal(command.language, language);
      assert.equal(command.problemId, '0002-peak-signal-window');
      assert.equal(command.source, allowed[command.mode === 'submit' ? 1 : 0]);
    },
  };
}
