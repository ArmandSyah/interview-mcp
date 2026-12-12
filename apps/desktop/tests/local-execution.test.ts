import { expect, it, vi } from 'vitest';
import {
  installedRuntime,
  executeLocalPlan,
  type ExecutionPlan,
} from '../src/main/local-execution';

const plan: ExecutionPlan = {
  attempt_id: '11111111-1111-4111-8111-111111111111',
  problem_id: 'fixture-identity',
  problem_revision: 'a'.repeat(64),
  function_name: 'identity',
  python_version: '3.12.0',
  test_cases: [{ input: ['quoted "text"\n😀'], expected: 'quoted "text"\n😀' }],
  execution_source: 'local_report',
  verification: 'not_server_verified',
};

it('sends source only to loopback Piston without MCP or model credentials', async () => {
  const request = vi.fn<typeof fetch>(async (_url, init) => {
    expect(_url).toBe('http://127.0.0.1:2000/api/v2/execute');
    expect(new Headers(init?.headers).has('Authorization')).toBe(false);
    expect(init?.redirect).toBe('error');
    const body = JSON.parse(String(init?.body));
    expect(body.run_timeout).toBe(3000);
    expect(body.run_memory_limit).toBe(268435456);
    expect(body.files[0].content).toContain('json.loads(');
    return Response.json({
      run: { code: 0, stdout: '__INTERVIEW_MCP_RESULT__\n"value"\n', stderr: '', wall_time: 12 },
    });
  });
  expect(
    await executeLocalPlan(
      plan,
      'def identity(value):\n    return value',
      'http://127.0.0.1:2000',
      undefined,
      request,
    ),
  ).toEqual([
    { index: 0, actual: 'value', user_stdout: '', user_stderr: '', error: null, wall_time_ms: 12 },
  ]);
});

it.each([
  { run: { code: 1, stdout: 'trace', stderr: 'bad code' } },
  { run: { code: null, signal: 'SIGKILL', stdout: '', stderr: '' } },
  { run: { code: 0, stdout: 'no result', stderr: '' } },
  { run: { code: 0, stdout: '__INTERVIEW_MCP_RESULT__\ninvalid json', stderr: '' } },
  { run: { code: 0, stdout: '__INTERVIEW_MCP_RESULT__\n9007199254740992', stderr: '' } },
  { run: { code: 0, stdout: '__INTERVIEW_MCP_RESULT__\n"' + 'x'.repeat(16001) + '"', stderr: '' } },
])('returns an explicit failure for invalid or failed execution: %j', async (body) => {
  const request: typeof fetch = async () => Response.json(body);
  const results = await executeLocalPlan(plan, 'pass', 'http://localhost:2000', undefined, request);
  expect(results[0].error).toBeTruthy();
});

it.each([
  () => {
    throw new Error('private source text');
  },
  () => new Response('private source text', { status: 503 }),
  () => Response.json({ unexpected: 'private source text' }),
])('aborts an incomplete run without a grade or upstream details', async (failure) => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ run: { code: 0, stdout: 'no result' } }))
    .mockImplementation(async () => failure());
  const recipe = { ...plan, test_cases: Array(3).fill(plan.test_cases[0]) };
  await expect(
    executeLocalPlan(recipe, 'pass', 'http://localhost:2000', undefined, request),
  ).rejects.toThrow(
    /^Code runner unavailable\. Check that Piston on this device is running and has the python runtime installed\. No score was saved\.$/,
  );
  expect(request).toHaveBeenCalledTimes(2);
});

it('does not execute an untrusted entry point, unsafe number, empty draft, or remote URL', async () => {
  const request = vi.fn<typeof fetch>();
  for (const [recipe, code, url] of [
    [{ ...plan, function_name: '__import__("os").system' }, 'pass', 'http://localhost:2000'],
    [
      { ...plan, test_cases: [{ input: [9007199254740992], expected: 1 }] },
      'pass',
      'http://localhost:2000',
    ],
    [plan, ' ', 'http://localhost:2000'],
    [plan, 'pass', 'https://external.example'],
    [plan, 'pass', 'http://user:password@localhost:2000'],
  ] satisfies [ExecutionPlan, string, string][]) {
    await expect(executeLocalPlan(recipe, code, url, undefined, request)).rejects.toThrow();
  }
  expect(request).not.toHaveBeenCalled();
});

it('cancels before any execution request', async () => {
  const abort = new AbortController();
  abort.abort();
  const request = vi.fn<typeof fetch>();
  await expect(
    executeLocalPlan(plan, 'pass', 'http://localhost:2000', abort.signal, request),
  ).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it('uses the pinned language driver and surfaces compiler diagnostics', async () => {
  const request = vi.fn<typeof fetch>(async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    expect(body.language).toBe('cpp');
    expect(body.files[0].content).toBe('// user code\ninvalid\n// main');
    return Response.json({ compile: { code: 1, stdout: '', stderr: 'missing declaration' } });
  });
  const recipe: ExecutionPlan = {
    ...plan,
    language: 'cpp',
    harnesses: [{ before: '// user code\n', after: '\n// main' }],
  };
  const [result] = await executeLocalPlan(
    recipe,
    'invalid',
    'http://localhost:2000',
    undefined,
    request,
  );
  expect(result.user_stderr).toBe('missing declaration');
  expect(result.error).toContain('exited with code 1');
  await expect(
    executeLocalPlan(
      { ...recipe, harnesses: [] },
      'invalid',
      'http://localhost:2000',
      undefined,
      request,
    ),
  ).rejects.toThrow('missing language-specific tests');
  expect(request).toHaveBeenCalledTimes(1);
});

it('looks up local runtime versions and aliases without sending source or following redirects', async () => {
  const request = vi.fn<typeof fetch>(async (url, init) => {
    expect(url).toBe('http://127.0.0.1:2000/api/v2/runtimes');
    expect(init?.body).toBeUndefined();
    expect(init?.credentials).toBe('omit');
    expect(init?.redirect).toBe('error');
    return Response.json([
      { language: 'node', aliases: ['javascript'], version: '18.15.0' },
      { language: 'python', version: '3.10.0' },
    ]);
  });
  await expect(installedRuntime('https://external.invalid', 'python', request)).rejects.toThrow(
    /loopback/,
  );
  expect(request).not.toHaveBeenCalled();
  expect(await installedRuntime('http://127.0.0.1:2000/', 'javascript', request)).toBe(true);
  expect(await installedRuntime('http://127.0.0.1:2000/', 'python', request)).toBe(false);
  await expect(
    installedRuntime('http://127.0.0.1:2000', 'cpp', async () => Response.json({})),
  ).rejects.toThrow(/Invalid runtime/);
});
