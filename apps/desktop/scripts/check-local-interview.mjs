// Run the cross-device interview without Supabase credentials or a hosted project.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join, extname } from 'node:path';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { localGrading } from './check-local-grading.mjs';

const {
  values: { coding: language, runner, debrief, mock, catalog },
} = parseArgs({
  options: {
    coding: { type: 'string' },
    runner: { type: 'string' },
    debrief: { type: 'boolean' },
    mock: { type: 'boolean' },
    catalog: { type: 'string' },
  },
});
assert.ok(
  catalog !== undefined
    ? ['coding', 'design'].includes(catalog) && !language && !runner && !mock && !debrief
    : (!language && !runner) || (!debrief && language && ['qemu', 'piston'].includes(runner)),
  'Use --catalog coding|design or [--mock] [--debrief | --coding LANGUAGE --runner qemu|piston]',
);
let grading;
const root = mkdtempSync(join(tmpdir(), 'iw-resume-'));
const db = join(root, 'pg');
const user = {
  id: randomUUID(),
  email: 'candidate@example.invalid',
  role: 'authenticated',
  is_anonymous: false,
  email_confirmed_at: new Date().toISOString(),
};
const serviceKey = randomUUID();
const limits = [];
const other = { userId: randomUUID(), email: 'other@example.invalid' };
const otherToken = randomUUID();
const password = randomUUID();
const publicKey = 'sb_publishable_local';
const tokens = [];
const writes = [];
const reads = [];
let interrupted;
const migrations = '../../supabase/migrations';
// Ignore connection defaults such as PGHOSTADDR and PGSERVICE, even when a shell exports them.
const localEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith('PG')),
);
const sql = (input, args = []) =>
  execFileSync(
    'psql',
    [
      '-XqAt',
      '-P',
      'null=null',
      '-h',
      root,
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      ...args,
    ],
    { input, encoding: 'utf8', env: localEnv },
  ).trim();

async function backend(origin) {
  // Only the loopback project exists in the bundled Edge Functions. The model is disabled.
  const settings = {
    SUPABASE_URL: origin,
    SUPABASE_ANON_KEY: publicKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    COACH_ALLOWED_ORIGINS: origin,
  };

  if (language) grading = await localGrading(language, runner, root, settings, sql);
  await build({
    entryPoints: {
      interview: '../../supabase/functions/interview-session/handler.ts',
      runs: '../../supabase/functions/code-runs/handler.ts',
    },
    nodePaths: [
      join(process.cwd(), 'node_modules'),
      join(process.cwd(), '../../site/node_modules'),
    ],
    define: { 'Deno.env.get': 'getSetting' },
    banner: { js: `const getSetting = name => (${JSON.stringify(settings)})[name];` },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outExtension: { '.js': '.cjs' },
    outdir: root,
  });
  const { interviewHandler } = await import(join(root, 'interview.cjs'));
  const { handle: codeRuns } = await import(join(root, 'runs.cjs'));
  const rpc = (fn, owner, value) =>
    JSON.parse(
      sql('set role service_role; select public.' + fn + "(:'owner', :'value');", [
        '-v',
        'owner=' + owner,
        '-v',
        'value=' + value,
      ]),
    );
  const handle = interviewHandler({
    origins: [origin],
    authenticate: async (_, token) =>
      token === otherToken
        ? other
        : tokens.includes(token)
          ? { userId: user.id, email: user.email }
          : null,
    designContext: async (owner, id) => rpc('iwb_interview_design_context', owner, id),
    call: async (owner, command) => {
      if (!debrief || !['readDebrief', 'createDebrief'].includes(command.action))
        return rpc('iwb_interview_session', owner, JSON.stringify(command));
      const result = JSON.parse(
        sql(
          "set role service_role; select public.iwb_interview_debrief(:'owner', :'session', nullif(:'turns','')::integer[], 20, 1000);",
          [
            '-v',
            'owner=' + owner,
            '-v',
            'session=' + command.sessionId,
            '-v',
            'turns=' + (command.turns ? '{' + command.turns.join(',') + '}' : ''),
          ],
        ),
      );
      if (command.action === 'createDebrief' && result.debrief) {
        // Expire the simulated subscription when the report is ready.
        sql(
          "update iwb_private.billing_subscriptions set current_period_end=now()-interval '1 second' where subscription_id='test-sub'",
        );
      }
      return result;
    },
    dispatch: async () => false,
  });
  return { handle, codeRuns, rpc };
}

function checkUsage() {
  const tables = [
    'compute_starts',
    'code_runs',
    'coach_daily_accounts',
    'coach_daily_total',
    'interview_reviews',
    'interview_debriefs',
    'example_receipts',
    'chat_receipts',
    'coach_turns',
  ];
  const counts = sql(
    tables
      .map((table) => `select '${table}',count(*) from iwb_private.${table} having count(*)>0`)
      .join(' union all '),
  );
  assert.equal(
    counts,
    '',
    'Authored feedback must leave usage, jobs and non-interview receipts empty',
  );
}

const server = createServer();
let started = false;
async function checkInterview() {
  execFileSync('initdb', ['-D', db, '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], {
    env: localEnv,
  });
  execFileSync(
    'pg_ctl',
    ['-D', db, '-l', join(root, 'pg.log'), '-o', "-h '' -k " + root, '-w', 'start'],
    { env: localEnv },
  );
  started = true;
  sql(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean);
    insert into auth.users values ('${user.id}','${user.email}',now(),false);
    insert into auth.users values ('${other.userId}','${other.email}',now(),false);
    create function auth.jwt() returns jsonb language sql as $$ select null::jsonb $$;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
  `);
  for (const name of readdirSync(migrations)
    .filter((n) => n.endsWith('.sql'))
    .sort())
    sql(readFileSync(join(migrations, name)));
  // The plan reads live-mode rows. This fixture exists only on the private test socket.
  if (debrief)
    sql(`
    insert into iwb_private.billing_customers(mode,account_id,binding_id)
      values('live','${user.id}','${user.id}');
    insert into iwb_private.billing_subscriptions(mode,subscription_id,binding_id,customer_id,status,
      price_id,price_matches,current_period_end,occurred_at)
      values('live','test-sub','${user.id}','test-customer','active','fixture',true,now()+interval '1 day',now());
  `);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const { handle, codeRuns, rpc } = await backend(origin);
  checkUsage();

  server.on('request', async (req, res) => {
    try {
      const path = new URL(req.url, origin).pathname;
      const json = (data) =>
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
      if (path === '/practice/coach-config.json')
        return json({ project: origin, publicKey, interviewEnabled: true, chatEnabled: false });
      let body = '';
      req.setEncoding('utf8');
      for await (const part of req) body += part;
      if (path === '/auth/v1/token') {
        const login = JSON.parse(body);
        assert.equal(login.email, user.email);
        assert.equal(login.password, password);
        const token = randomUUID();
        tokens.push(token);
        return json({
          user,
          access_token: token,
          refresh_token: randomUUID(),
          expires_in: 3600,
          token_type: 'bearer',
        });
      }
      if (path === '/auth/v1/user') {
        if (!tokens.some((token) => req.headers.authorization === 'Bearer ' + token))
          return res.writeHead(401).end();
        return json(user);
      }
      // Bridge only the required Supabase calls to the disposable database.
      if (path.startsWith('/rest/v1/rpc/')) {
        if (req.headers.apikey !== serviceKey) return res.writeHead(403).end();
        const args = JSON.parse(body);
        if (path === '/rest/v1/rpc/iwb_plan') {
          assert.equal(args.account, user.id);
          return json(rpc('iwb_plan', args.account, args.review_cap));
        }
        if (path === '/rest/v1/rpc/iwb_latest_language_run') {
          assert.equal(args.candidate, user.id);
          if (!grading) assert.equal(args.interview, null);
          return json(
            JSON.parse(
              sql(
                "set role service_role; select public.iwb_latest_language_run(:'owner', :'problem', nullif(:'session','')::uuid, nullif(:'lang',''));",
                [
                  '-v',
                  'owner=' + args.candidate,
                  '-v',
                  'problem=' + args.problem,
                  '-v',
                  'session=' + (args.interview ?? ''),
                  '-v',
                  'lang=' + (args.requested_language ?? ''),
                ],
              ),
            ),
          );
        }
        if (grading) return json(grading.rpc(path, args));
        return res.writeHead(404).end();
      }
      if (grading && path === '/api/code-runs') {
        const response = await grading.request(req, body);
        return res
          .writeHead(response.status, Object.fromEntries(response.headers))
          .end(await response.text());
      }
      if (
        path === '/functions/v1/code-runs' ||
        (grading &&
          ['/functions/v1/code-runs/network', '/functions/v1/code-runs/submit'].includes(path))
      ) {
        if (path.endsWith('/submit')) grading.verifyDraft(body);
        const response = await codeRuns(
          new Request(origin + path, { method: req.method, headers: req.headers, body }),
        );
        if (response.status === 204) return res.writeHead(204).end();
        const data = await response.json();
        const command = JSON.parse(body);
        if (!response.ok) console.error(command.action, data);
        if (command.action === 'capabilities') {
          const client = tokens.findIndex(
            (token) => req.headers.authorization === 'Bearer ' + token,
          );
          limits.push({ client, revision: writes.length, data });
        }
        return res
          .writeHead(response.status, Object.fromEntries(response.headers))
          .end(JSON.stringify(data));
      }
      if (path === '/functions/v1/interview-session') {
        const request = new Request(origin + path, {
          method: req.method,
          headers: req.headers,
          body,
        });
        // Before desktop saves a revision, try the same live session from another account.
        const command = JSON.parse(body);
        if (!catalog && (command.action === 'revise' || command.action === 'attachRun')) {
          for (const probe of [{ action: 'read', sessionId: command.sessionId }, command]) {
            const denied = await handle(
              new Request(request.url, {
                method: 'POST',
                headers: {
                  authorization: 'Bearer ' + otherToken,
                  'content-type': 'application/json',
                },
                body: JSON.stringify(probe),
              }),
            );
            assert.equal(denied.status, 404, JSON.stringify(probe));
            assert.deepEqual(
              await denied.json(),
              { error: 'session_not_found' },
              JSON.stringify(probe),
            );
          }
        }
        const response = await handle(request.clone());
        const data = await response.json();
        if (!response.ok) console.error(command.action, data);
        // Simulate a gateway failure after the database commits the first mock answer.
        if (mock && command.action === 'answer' && writes.length === 1 && response.ok) {
          if (!interrupted) {
            interrupted = { command, data };
            return res
              .writeHead(503, { 'content-type': 'application/json' })
              .end(JSON.stringify({ error: 'interrupted_reply' }));
          }
          assert.deepEqual(command, interrupted.command, 'The retry must reuse the command ID.');
          assert.deepEqual(data, interrupted.data, 'The retry must return the saved receipt.');
        }
        if (!catalog && command.action === 'read') reads.push({ request, data });
        if (!catalog && command.commandId) writes.push({ command, request, data });
        return res
          .writeHead(response.status, Object.fromEntries(response.headers))
          .end(JSON.stringify(data));
      }
      const types = {
        '.css': 'text/css',
        '.html': 'text/html',
        '.mjs': 'text/javascript',
        '.js': 'text/javascript',
        '.json': 'application/json',
        '.woff2': 'font/woff2',
      };
      const file = path.endsWith('/') ? path + 'index.html' : path;
      if (!types[extname(file)] || file === '/config.json') return res.writeHead(404).end();
      const content = readFileSync('../../site/dist' + file);
      res
        .writeHead(200, {
          'Content-Type': types[extname(file)],
          'Content-Security-Policy': "connect-src 'self'",
        })
        .end(content);
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(error);
      res.writeHead(404).end();
    }
  });
  if (catalog) {
    // Run the same HTTP checks as a disposable Supabase stack with only local credentials.
    tokens.push(randomUUID());
    process.env.SUPABASE_URL = origin;
    process.env.SUPABASE_ANON_KEY = publicKey;
    process.env.INTERVIEW_TEST_ACCESS_TOKEN = tokens[0];
    await import(`../../../supabase/tests/${catalog}-interviews.mjs`);
    assert.equal(sql('select count(*) from iwb_private.interview_sessions'), '0');
    checkUsage();
    return;
  }
  await grading?.start();
  const child = spawn(
    process.execPath,
    [
      'node_modules/@playwright/test/cli.js',
      'test',
      '--config',
      'playwright.online.config.ts',
      '--output',
      join(root, 'playwright'),
      '--grep',
      grading ? 'grades two drafts' : 'changed quota',
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        IWB_E2E_SITE_URL: origin,
        ...(grading ? { IWB_E2E_LANGUAGE: language, IWB_E2E_DRAFTS: grading.drafts } : {}),
        IWB_E2E_LOCAL_LIMITS: '1',
        IWB_E2E_MOCK: mock ? '1' : '0',
        INTERVIEW_SUPABASE_URL: origin,
        INTERVIEW_SUPABASE_PUBLISHABLE_KEY: publicKey,
        IWB_E2E_EMAIL: user.email,
        IWB_E2E_PASSWORD: password,
        IWB_E2E_COMPARISON: '0',
        IWB_E2E_DEBRIEF: debrief ? '1' : '0',
      },
    },
  );
  // Forward cancellation to Playwright so the parent can stop its private database.
  const cancel = () => child.kill('SIGTERM');
  process.once('SIGTERM', cancel);
  process.once('SIGINT', cancel);
  try {
    const [exit, signal] = await once(child, 'exit');
    assert.equal(
      exit,
      0,
      'Cross-device Playwright journey' + (signal ? ' received ' + signal : ''),
    );
  } finally {
    process.off('SIGTERM', cancel);
    process.off('SIGINT', cancel);
  }
  assert.equal(tokens.length, 2);
  for (const [client, revision] of [
    [0, 0],
    [1, 4],
    [1, 6],
    [0, 6],
  ]) {
    const check = limits.find((limit) => limit.client === client && limit.revision === revision);
    assert.ok(check, 'Missing limits for client ' + client + ' at revision ' + revision);
    const { plan, available, languages, modes } = check.data;
    if (grading) {
      assert.equal(available, true);
      assert.deepEqual(languages, [language]);
      assert.equal(plan.tier, 'free');
      assert.equal(plan.runs.remaining, revision === 0 ? 100 : 97);
      assert.equal(plan.reviews.remaining, plan.reviews.limit);
      continue;
    }
    assert.equal(available, false);
    assert.deepEqual(languages, []);
    assert.deepEqual(modes, []);
    assert.equal(plan.tier, debrief ? 'pro' : 'free');
    assert.equal(plan.runs.remaining, plan.runs.limit);
    assert.equal(plan.reviews.remaining, plan.reviews.limit);
  }
  const actions = grading
    ? ['start', 'answer', 'attachRun', 'attachRun', 'answer', 'finish']
    : ['start', 'answer', 'continue', 'answer', 'revise', 'finish'];
  assert.deepEqual(
    writes.map((w) => w.command.action),
    actions,
  );
  const sessionId = writes[0].data.sessionId;
  assert.equal(writes[0].command.mode, mock ? 'mock' : 'guided');
  if (mock) {
    assert.ok(interrupted, 'Expected a discarded reply after saving the first answer.');
    for (const { data } of [...writes, ...reads, interrupted]) {
      assert.equal(data.mode, 'mock');
      for (const event of data.events) {
        assert.equal(event.feedback, undefined, 'Mock feedback belongs only in the summary.');
        if (event.action !== 'finish') assert.equal(event.summary, undefined);
      }
    }
    const events = writes.at(-1).data.events;
    const turns = events.filter((e) => ['answer', 'revise', 'attachRun'].includes(e.action));
    const feedback = events.at(-1).summary.deferredFeedback;
    assert.deepEqual(
      feedback.map((f) => f.evidenceSeq),
      turns.map((e) => e.seq),
    );
    for (const [index, item] of feedback.entries()) {
      assert.equal(item.stage, turns[index].stage);
      assert.ok(item.observation && item.question);
    }
    console.log('The retry returned the saved answer. Feedback appeared only at Finish.');
  }
  for (const [index, { command, request, data }] of writes.entries()) {
    assert.equal(request.headers.get('authorization'), 'Bearer ' + tokens[index < 4 ? 0 : 1]);
    assert.equal(data.sessionId, sessionId);
    assert.equal(data.revision, index + 1);
    const replay = await handle(request);
    assert.equal(replay.status, 200, JSON.stringify(command));
    assert.deepEqual(await replay.json(), data, 'Replay ' + JSON.stringify(command));
  }
  for (const [login, index] of [
    [1, 3],
    [0, 5],
  ]) {
    const expected = writes[index].data;
    const resumed = reads.find(
      ({ request, data }) =>
        request.headers.get('authorization') === 'Bearer ' + tokens[login] &&
        data.revision === expected.revision,
    );
    assert.deepEqual(resumed?.data, expected, 'Resume revision ' + expected.revision);
  }
  if (grading) {
    const jobs =
      sql(`select json_build_array(r.language, r.mode, r.session_id, r.status, r.ciphertext is null, r.report->'passed', r.report->'total', r.report->>'runtime', c.id = r.id)
      from iwb_private.code_runs r full join iwb_private.compute_starts c on r.id=c.id order by r.created_at`);
    assert.deepEqual(
      jobs.split('\n').map((row) => JSON.parse(row)),
      [
        [language, 'examples', null, 'finished', true, 0, 3, runner, true],
        [language, 'examples', sessionId, 'finished', true, 0, 3, runner, true],
        [language, 'submit', sessionId, 'finished', true, 6, 6, runner, true],
      ],
    );
    console.log(
      language,
      'Three starts, three finished grades and no stored code. Both clients show 97 runs left.',
    );
  } else if (debrief) {
    for (const client of [0, 1]) {
      const plan = limits.findLast((entry) => entry.client === client).data.plan;
      assert.equal(plan.tier, 'free');
      assert.equal(plan.debrief, false);
    }
    assert.equal(sql('select count(*) from iwb_private.interview_debriefs'), '1');
    const saved = JSON.parse(sql('select document from iwb_private.interview_debriefs'));
    const output = join(root, 'playwright');
    for (const name of ['debrief.json', 'desktop-debrief.json']) {
      const files = readdirSync(output, { recursive: true }).filter(
        (path) => basename(path) === name,
      );
      assert.equal(files.length, 1, 'Expected one export named ' + name);
      assert.deepEqual(JSON.parse(readFileSync(join(output, files[0]), 'utf8')), saved, name);
    }
    assert.equal(sql('select sum(requests) from iwb_private.coach_daily_total'), '1');
    assert.equal(sql('select count(*) from iwb_private.interview_reviews'), '0');
    assert.equal(sql('select count(*) from iwb_private.compute_starts'), '0');
    console.log(
      'Both exports matched the saved debrief after expiry. One review used. No model or judge ran.',
    );
  } else {
    checkUsage();
    console.log(
      'Both clients retained the full Free allowance. No execution or review usage was recorded.',
    );
  }
  const rows = sql(`select json_build_array(r.command_id,r.session_id,e.seq,e.body->>'action')
    from iwb_private.interview_receipts r full join iwb_private.interview_events e
    on e.session_id=r.session_id and e.seq=(r.header->>'revision')::int order by e.seq`);
  assert.deepEqual(
    rows.split('\n').map((row) => JSON.parse(row)),
    writes.map(({ command }, i) => [command.commandId, sessionId, i + 1, actions[i]]),
  );
  console.log(
    'Six replays returned the original replies. PostgreSQL has six ordered events and six matching receipts.',
  );
}

try {
  await checkInterview();
} finally {
  await grading?.stop();
  server.close();
  if (started) execFileSync('pg_ctl', ['-D', db, '-m', 'fast', '-w', 'stop'], { env: localEnv });
  rmSync(root, { recursive: true, force: true });
}
