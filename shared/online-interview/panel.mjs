import { allowanceText, beginSubmission } from './submission.mjs';
// Both clients present identical commands. Their transports own the account credentials.
function el(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(text, fn) {
  const b = el('button', text);
  b.type = 'button';
  b.className = 'btn secondary small';
  b.addEventListener('click', fn);
  return b;
}
function field(label, control) {
  const node = el('label', label);
  node.append(control);
  return node;
}
function check(label, on = false) {
  const input = el('input');
  input.type = 'checkbox';
  input.checked = on;
  const node = el('label');
  node.className = 'online-check iw-choice';
  node.append(input, document.createTextNode(label));
  return { input, node };
}
function select(options, value) {
  const node = el('select');
  for (const [key, text] of options) {
    const opt = el('option', text);
    opt.value = key;
    node.append(opt);
  }
  if (value) node.value = value;
  return node;
}
const stageNames = {
  intake: 'Intake',
  approach: 'Approach',
  implementation: 'Implementation',
  debugging: 'Debugging',
  transfer: 'Transfer',
  review: 'Review',
  scope: 'Scope',
  data: 'Data',
  interfaces: 'Interfaces',
  path: 'Request path',
  capacity: 'Capacity and failures',
};
const actionNames = {
  start: 'Interview started',
  answer: 'Answer',
  revise: 'Revised answer',
  hint: 'Hint',
  clarify: 'Clarification',
  continue: 'Next stage',
  skip: 'Stage skipped',
  revisit: 'Stage reopened',
  requestReview: 'Review requested',
  reviewReady: 'Review ready',
  shareRun: 'Shared example result',
  attachRun: 'Shared test result',
  consent: 'Sharing preferences updated',
  finish: 'Interview finished',
  cancel: 'Interview canceled',
};
const outcomeNames = {
  wrong_answer: 'Wrong answer',
  execution_error: 'Execution error',
  error: 'Error',
  timeout: 'Time limit exceeded',
  passed: 'Passed',
};
function display(value) {
  return typeof value === 'string' ? value : JSON.stringify(value);
}
// Older reports contain JSON numbers only. Never rerun an integer that may have rounded.
function exactInput(value) {
  if (typeof value === 'number') return Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value));
  return !value || typeof value !== 'object' || Object.values(value).every(exactInput);
}
function terminal(status) {
  return ['unavailable', 'canceled', 'finished'].includes(status);
}
async function sourceRevision(source) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
function text(value) {
  return typeof value === 'string' ? value : '';
}

export function openInterview(account, getContext, openQuestion, initialMode = 'examples') {
  const existing = document.querySelector('dialog.online-interview[open]');
  if (existing) {
    existing.focus();
    return;
  }
  const dialog = el('dialog');
  dialog.className = 'online-interview';
  dialog.setAttribute('aria-label', 'Online interview');
  const top = el('header');
  top.append(
    el('h2', 'Online interview'),
    button('Close', () => dialog.close()),
  );
  const body = el('div'),
    status = el('p');
  status.setAttribute('role', 'status');
  status.className = 'online-status';
  dialog.append(top, body, status);
  document.body.append(dialog);
  dialog.showModal();
  let owner = null,
    snap = null,
    sessions = [],
    pending = null,
    run = null,
    previousRun = null,
    capabilities = null,
    pollVersion = 0;
  let stop,
    epoch = 0,
    working = false,
    runCommand = null,
    pageOffset = 0,
    c = null;
  let runMode = initialMode;
  // Unsent text lives only in this dialog. Switching accounts clears every interview.
  const drafts = new Map();
  const lifetime = new AbortController();
  const message = (s) => {
    status.textContent = s;
  };
  function reset() {
    snap = null;
    sessions = [];
    pending = null;
    run = null;
    previousRun = null;
    runCommand = null;
    runMode = initialMode;
    capabilities = null;
    pollVersion++;
    drafts.clear();
    pageOffset = 0;
  }
  function allowAction() {
    return dialog.open && !working;
  }
  async function perform(fn) {
    if (!allowAction()) return;
    const original = epoch;
    const previous = snap;
    working = true;
    body.inert = true;
    message('Working…');
    try {
      await fn();
      if (original === epoch && status.textContent === 'Working…') message('');
    } catch (e) {
      if (original === epoch && dialog.open) message(e?.message || 'Request failed. Try again.');
    } finally {
      if (original === epoch) {
        working = false;
        body.inert = false;
        // Show the new prompt on a stage change, or the new reply after an answer or hint.
        if (
          dialog.open &&
          snap?.kind === 'design' &&
          snap.status === 'active' &&
          (previous?.sessionId !== snap.sessionId || previous?.stage !== snap.stage)
        ) {
          const prompt = body.querySelector('#online-stage-prompt');
          prompt?.focus({ preventScroll: true });
          prompt?.scrollIntoView({ block: 'center' });
        } else if (
          dialog.open && snap?.status === 'active' &&
          previous?.sessionId === snap.sessionId &&
          snap.events?.length > (previous.events?.length ?? 0) &&
          snap.events.at(-1).feedback
        ) {
          const feedback = body.querySelector('.online-event:last-child h4');
          if (feedback) {
            feedback.tabIndex = -1;
            feedback.focus({ preventScroll: true });
            feedback.scrollIntoView({ block: 'center' });
          }
        }
      }
    }
  }
  async function contact(endpoint, payload) {
    // A user can switch accounts and come back before an earlier request finishes.
    const current = epoch;
    try {
      return await account.request(endpoint, owner, payload, lifetime.signal);
    } finally {
      // The server may have reserved a slot even if the reply never arrived.
      if (current === epoch && dialog.open &&
          ['create','requestReview','createDebrief','compareDebrief','cancel'].includes(payload.action))
        await loadCapabilities().catch(() => {});
    }
  }
  function choose(s) {
    snap = s;
    pending = null;
    run = null;
    previousRun = null;
    runCommand = null;
    runMode = 'examples';
    pollVersion++;
  }
  async function restoreRun() {
    const context = getContext(),
      version = pollVersion;
    if (
      (snap?.kind ?? context?.kind) !== 'coding' ||
      (snap && (snap.status !== 'active' || !snap.consent.execution))
    )
      return;
    const problemId = snap?.questionId ?? context.questionId;
    const result = await contact('code-runs', {
      action: 'latest',
      problemId,
      ...(context?.questionId === problemId && context.language ? { language: context.language } : {}),
      ...(snap ? { sessionId: snap.sessionId } : {}),
    });
    if (!dialog.open || version !== pollVersion || run || !result.run) return;
    run = result.run;
    previousRun = result.previous ?? null;
    refreshRun();
    startPolling();
  }
  function recoverRun() {
    const version = pollVersion;
    void restoreRun().catch((error) => {
      if (dialog.open && version === pollVersion) message(error.message);
    });
  }
  async function list(offset = 0) {
    const current = epoch;
    const result = await contact('interview-session', {
      action: 'list',
      offset,
    });
    if (current !== epoch || !dialog.open) return;
    pageOffset = offset;
    sessions = result.sessions || [];
    body.querySelector('[data-saved-interviews]')?.replaceWith(savedInterviews());
  }
  async function mutate(action, extra = {}, isStart = false) {
    const current = epoch,
      basis = isStart ? {} : { sessionId: snap.sessionId, expectedRevision: snap.revision };
    const content = { action, ...basis, ...extra },
      signature = JSON.stringify(content);
    if (pending?.signature !== signature)
      pending = {
        signature,
        payload: { ...content, commandId: crypto.randomUUID() },
      };
    let data;
    try {
      data = await contact('interview-session', pending.payload);
    } catch (e) {
      if (/stale_revision|stale_stage/.test(e.message || '')) {
        if (!isStart && current === epoch) {
          const newer = await contact('interview-session', {
            action: 'read',
            sessionId: snap.sessionId,
          });
          if (current !== epoch || !dialog.open) return;
          snap = newer;
          pending = null;
          render();
          throw new Error(
            'Another device changed this interview. Review the updated stage. Unsent answers stay with their original stages.',
          );
        }
      }
      throw e;
    }
    if (current !== epoch || !dialog.open) return;
    pending = null;
    if (action === 'delete') {
      drafts.delete(snap.sessionId);
      choose(null);
      render();
      recoverRun();
      await list();
      return;
    }
    if (isStart) choose(data);
    else {
      if (action === 'answer' || action === 'revise') drafts.get(snap.sessionId)?.delete(snap.stage);
      snap = data;
    }
    render();
  }
  function login() {
    const form = el('form'),
      email = el('input'),
      pass = el('input');
    email.type = 'email';
    email.required = true;
    email.autocomplete = 'username';
    pass.type = 'password';
    pass.required = true;
    pass.autocomplete = 'current-password';
    const submit = el('button', 'Sign in');
    submit.type = 'submit';
    submit.className = 'btn primary';
    let creating = false;
    const toggle = button('Create account', () => {
      setMode(!creating);
      email.focus();
    });
    function setMode(create) {
      creating = create;
      pass.value = '';
      pass.autocomplete = create ? 'new-password' : 'current-password';
      submit.textContent = create ? 'Create account' : 'Sign in';
      toggle.textContent = create ? 'Back to sign in' : 'Create account';
      message('');
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const address = email.value.trim(),
        password = pass.value;
      pass.value = '';
      perform(async () => {
        if (creating) await account.signUp(address, password);
        else await account.signIn(address, password);
        const id = await account.identity();
        if (id && owner !== id) await identity(id);
        if (creating && !id && dialog.open) {
          setMode(false);
          message('Check your email for a confirmation link. After you confirm your address, sign in here.');
        }
      });
    });
    form.append(field('Email', email), field('Password', pass), submit);
    body.append(
      el(
        'p',
        'Sign in to start or resume a shared interview. Your local drafts stay on this device until you choose what to share.',
      ),
      form,
    );
    if (account.signUp) body.append(toggle);
    providerButtons();
  }
  function providerButtons() {
    for (const provider of account.providers || []) {
      const label = provider === 'google' ? 'Google' : 'GitHub';
      body.append(button((owner ? 'Link ' : 'Continue with ') + label, () =>
        perform(async () => {
          const expected = owner;
          message('Complete sign-in in your browser. Close this dialog to cancel.');
          await account.browserSignIn(provider, expected, lifetime.signal);
          const id = await account.identity();
          if (!expected && id) await identity(id);
          if (expected && owner === expected && id === expected) message(label + ' is linked to your account.');
        }),
      ));
    }
  }
  function home() {
    c = getContext();
    if (c) {
      body.append(el('h3', c.title || c.questionId));
      const consent = check('Store my shared answers and interview history in this account');
      const model = check('Allow model review of shared answers');
      const execution = check('Allow code execution');
      const mode = select([
        ['guided', 'Guided interview'],
        ['mock', 'Mock interview'],
      ]);
      body.append(consent.node, model.node);
      if (c.kind === 'coding' && c.hasSubmissionRoute !== false) body.append(execution.node);
      body.append(
        field('Interview mode', mode),
        button('Start online interview', () =>
          perform(async () => {
            if (!consent.input.checked)
              throw new Error('Select account storage to start an online interview.');
            const data = {
              questionId: c.questionId,
              kind: c.kind,
              mode: mode.value,
              consent: {
                storage: true,
                model: model.input.checked,
                execution: c.kind === 'coding' && execution.input.checked,
              },
            };
            if (c.questionRevision) data.questionRevision = c.questionRevision;
            await mutate('start', data, true);
          }),
        ),
      );
      if (c.kind === 'coding') body.append(runControls());
    } else body.append(el('p', 'Open a coding or system design question to start an interview.'));
    body.append(savedInterviews());
  }
  function savedInterviews() {
    const section = el('section');
    section.dataset.savedInterviews = '';
    section.append(
      el('h3', 'Saved in this account'),
      button('Refresh interviews', () => perform(() => list())),
    );
    for (const s of sessions) {
      const row = el('div');
      row.className = 'online-session';
      const resume = button('Resume ' + (s.title || s.questionId), () =>
        perform(async () => {
          const current = epoch,
            data = await contact('interview-session', {
              action: 'read',
              sessionId: s.sessionId,
            });
          if (current !== epoch || !dialog.open) return;
          choose(data);
          render();
          recoverRun();
        }),
      );
      const mode = s.mode === 'mock' ? 'Mock' : s.mode === 'guided' ? 'Guided' : '';
      const info = el('span', [mode, stageNames[s.stage] || s.stage, s.status].filter(Boolean).join(' · '));
      info.id = 'online-session-info-' + s.sessionId;
      resume.setAttribute('aria-describedby', info.id);
      row.append(resume, info);
      section.append(row);
    }
    if (!sessions.length) section.append(el('p', 'No interviews on this page.'));
    if (pageOffset) section.append(button('First page', () => perform(() => list())));
    if (sessions.length)
      section.append(button('More interviews', () => perform(() => list(pageOffset + sessions.length))));
    return section;
  }
  function eventList() {
    const section = el('section');
    section.append(el('h3', 'Interview history'));
    const records = snap.events || [];
    const answers = new Map(records.filter(e => e.answer).map(e => [e.seq, e.answer]));
    const showModelQuote = feedback => feedback?.source === 'model' && feedback.quote &&
      feedback.quote.trim() !== answers.get(feedback.evidenceSeq)?.trim();
    for (const e of records) {
      const row = el('article');
      row.className = 'online-event';
      row.append(el('strong', [stageNames[e.stage] || e.stage, actionNames[e.action] || e.action].filter(Boolean).join(' · ')));
      if (snap.mode === 'mock' && Number.isInteger(e.seq) && (e.answer || e.evidence || e.diagram))
        row.append(' ', el('small', 'Turn ' + e.seq));
      if (e.state) row.append(el('p', 'Review status: ' + e.state));
      if (e.answer) row.append(el('p', e.answer));
      if (e.feedback?.observation || e.feedback?.question)
        row.append(el('h4', e.feedback.source === 'model' ? 'Model review' : 'Coach feedback'));
      // The authored quote is the first 200 characters of the answer already on screen.
      // A separate model review can cite a specific excerpt from an earlier turn.
      if (showModelQuote(e.feedback) && !e.answer?.includes(e.feedback.quote))
        row.append(el('blockquote', e.feedback.quote));
      for (const val of [e.feedback?.observation, e.feedback?.question])
        if (text(val)) row.append(el('p', val));
      if (e.evidence) {
        const v = e.evidence;
        row.append(
          el(
            'h4',
            v.source === 'judge-verified' ? 'Verified judge result' : 'Candidate-reported result',
          ),
        );
        if (Number.isInteger(v.total))
          row.append(el('p', v.passed + ' of ' + v.total + ' tests passed.'));
        if (Number.isInteger(v.caseIndex))
          row.append(el('p', 'Example ' + (v.caseIndex + 1) + ' · ' + (outcomeNames[v.outcome] || v.outcome)));
        for (const [key, label] of [
          ['input', 'Input'],
          ['expected', 'Expected'],
          ['actual', v.outcome === 'execution_error' ? 'Error ·' : 'Returned'],
        ]) {
          if (Object.hasOwn(v, key)) row.append(el('p', label + ' ' + display(v[key])));
        }
        if (v.draftRevision) {
          const id = v.draftRevision;
          const draft = el('p', 'Draft ' + (/^[a-f0-9]{64}$/i.test(id) ? id.slice(0, 12) : id));
          draft.title = id;
          row.append(draft);
        }
      }
      if (e.diagram)
        row.append(
          el(
            'p',
            'Diagram: ' + [...(e.diagram.nodes || []), ...(e.diagram.connections || [])].join(' · '),
          ),
        );
      if (e.summary) {
        row.append(el('h4', 'Interview summary'));
        for (const [key, label] of [
          ['answered', 'Answered'],
          ['skipped', 'Skipped'],
          ['unanswered', 'Unanswered'],
        ])
          row.append(
            el(
              'p',
              label +
                ': ' +
                ((e.summary[key] || []).map((k) => stageNames[k] || k).join(', ') || 'None'),
            ),
          );
        if (e.summary.evidenceSeqs?.length)
          row.append(el('p', 'Evidence from turns ' + e.summary.evidenceSeqs.join(', ')));
        for (const decision of e.summary.decisions || []) {
          const label = stageNames[decision.stage] || decision.stage;
          if (decision.quote) row.append(el('p', label + ' · ' + decision.quote));
        }
        for (const feedback of e.summary.deferredFeedback || []) {
          const label = feedback.source === 'model' ? 'model feedback' : 'authored feedback';
          const turn = Number.isInteger(feedback.evidenceSeq) ? ' · Turn ' + feedback.evidenceSeq : '';
          row.append(el('h5', (stageNames[feedback.stage] || feedback.stage) + ' · ' + label + turn));
          if (showModelQuote(feedback)) row.append(el('blockquote', feedback.quote));
          row.append(el('p', feedback.observation), el('p', feedback.question));
        }
        if (e.summary.nextQuestion) row.append(el('p', e.summary.nextQuestion));
      }
      section.append(row);
    }
    return section;
  }
  function hasAllowance(usage) {
    return Number.isSafeInteger(usage?.limit) && Number.isSafeInteger(usage.remaining) &&
      usage.remaining > 0 && usage.remaining <= usage.limit;
  }
  function runControls() {
    const local = getContext(),
      s = snap;
    const section = el('section');
    section.dataset.onlineRun = '';
    section.append(el('h3', 'Online code run'));
    if (!s || s.consent.execution) showResult(section, s, local);
    if (local?.hasSubmissionRoute === false) {
      section.append(el('p', 'Online grading is unavailable. You can still save answers in this interview.'));
      return section;
    }
    if (
      !local ||
      local.kind !== 'coding' ||
      (s && local.questionId !== s.questionId) ||
      typeof local.code !== 'string'
    ) {
      section.append(
        el('p', 'Open the matching coding draft on this device to share it with the judge.'),
      );
      return section;
    }
    if (s && !s.consent.execution) {
      section.append(el('p', 'Enable code execution in Sharing to use the online judge.'));
      return section;
    }
    if (!capabilities?.languages) {
      section.append(button('Check judge availability', () => perform(loadCapabilities)));
      return section;
    }
    if (!capabilities.languages?.includes(local.language)) {
      section.append(
        el(
          'p',
          capabilities.languages?.length
            ? 'The online judge supports ' +
                capabilities.languages.join(', ') +
                '. Change the language in your editor.'
            : 'The online judge is unavailable.',
        ),
        button('Check again', () => perform(loadCapabilities)),
      );
      return section;
    }
    if (runMode === 'submit' && !capabilities.modes.includes('submit')) {
      section.append(el('p', 'Submission is unavailable for this judge.'));
      return section;
    }
    const preview = el('details');
    preview.append(el('summary', 'Source sent to the judge'), el('pre', local.code));
    const labels = {
      examples: 'Public examples',
      tests: 'All grading cases',
      submit: 'Submit for grading',
    };
    const mode = select(
      capabilities.modes.filter((m) => Object.hasOwn(labels, m)).map((m) => [m, labels[m]]),
      capabilities.modes.includes(runMode) ? runMode : capabilities.modes[0],
    );
    mode.addEventListener('change', () => {
      runMode = mode.value;
    });
    if (!s)
      section.append(
        el(
          'p',
          'Run this coding draft without starting an interview. Only the judge receives the displayed source.',
        ),
      );
    section.append(
      el(
        'p',
        'Share the displayed ' +
          local.language +
          ' source with the isolated judge for ' +
          local.questionId +
          '.',
      ),
      preview,
      field('Run mode', mode),
    );
    if (!run || terminal(run.status)) {
      const plan = capabilities.plan;
      const notice = el('p', plan?.runs
        ? 'Each run counts once toward your limit, even if you cancel it. ' + allowanceText(plan, 'runs')
        : 'Use Refresh limits to check your run allowance.');
      notice.id = 'online-run-cost';
      const submit = button('Share code and run', () =>
        perform(async () => {
          const current = epoch,
            selectedMode = mode.value;
          const payload = {
            action: 'create',
            problemId: local.questionId,
            language: local.language,
            source: local.code,
            consent: true,
            draftRevision: await sourceRevision(local.code),
            mode: selectedMode,
            ...(s
              ? {
                  sessionId: s.sessionId,
                  questionRevision: s.questionRevision,
                }
              : {}),
            ...(run?.attemptId && run.language === local.language ? { attemptId: run.attemptId } : {}),
          };
          if (current !== epoch || !dialog.open) return;
          const key = JSON.stringify(payload);
          if (runCommand?.key !== key) runCommand = { key, requestId: crypto.randomUUID() };
          beginSubmission(owner);
          const result = await contact('code-runs', {
            ...payload,
            requestId: runCommand.requestId,
          });
          if (current !== epoch || !dialog.open) return;
          if (run?.report && run.runId !== result.runId) previousRun = run;
          run = result;
          runCommand = null;
          refreshRun();
          startPolling();
        }),
      );
      submit.disabled = !hasAllowance(plan?.runs);
      submit.setAttribute('aria-describedby', notice.id);
      section.append(notice, submit);
    }
    return section;
  }
  function showCases(section, report, local) {
    const locations = [];
    section.append(el('p', report.passed + ' of ' + report.total + ' tests passed.'));
    for (const item of report.cases || []) {
      const row = el('article');
      row.append(el('h4', 'Case ' + (item.index + 1) + ' · ' + (outcomeNames[item.status] || item.status)));
      for (const [key, label] of [['input', 'Input'], ['expected', 'Expected'], ['actual', 'Returned']]) {
        if (!(key in item) || (key === 'actual' && item.error)) continue;
        const output = key === 'actual' && item.actualText !== undefined
          ? item.actualText + (item.actualTruncated ? '…' : '')
          : display(item[key]);
        row.append(el('p', label + ' ' + output));
      }
      if (item.error) row.append(el('p', item.error));
      if (item.status === 'error' && Number.isSafeInteger(item.line) && item.line > 0) {
        const location = el('span', 'Line ' + item.line + ' in the tested draft');
        row.append(location);
        locations.push({line: item.line, location});
      }
      if (local?.rerunCase && ['wrong_answer', 'error', 'timeout'].includes(item.status) &&
          Array.isArray(item.input) && exactInput(item.input)) {
        const {questionId, language, code} = local;
        const target = local.rerunCase.target;
        const label = target === 'local' ? 'Rerun case ' + (item.index + 1) + ' locally'
          : 'Review case ' + (item.index + 1) + ' for rerun';
        row.append(button(label, () => {
          const current = getContext();
          if (current?.kind !== 'coding' || current.questionId !== questionId ||
              current.language !== language || current.code !== code ||
              current.rerunCase?.target !== target) {
            message('The draft or runner changed. Reopen the report before you rerun this case.');
            return;
          }
          if ([...drafts.values()].some(stages => stages.size)) {
            message('Copy your unsent answer before you leave the interview to rerun this case.');
            return;
          }
          dialog.close();
          current.rerunCase.start(item.input);
        }));
      }
      section.append(row);
    }
    return locations;
  }
  function showDraft(section, result, local, previous = false) {
    const {sourceDigest, language, report} = result;
    const digest = sourceDigest?.slice(0, 12);
    const revision = el('p', previous
      ? [language, digest && 'Draft ' + digest].filter(Boolean).join(' · ')
      : 'Tested draft ' + digest);
    const sameQuestion = local?.kind === 'coding' && local.questionId === result.problemId && typeof local.code === 'string';
    if (previous || (digest && sameQuestion)) section.append(revision);
    const matching = sameQuestion && language && language === local.language;
    const locations = report ? showCases(section, report, matching ? local : null) : [];
    if (!sameQuestion || !sourceDigest || (previous && !locations.length)) return;
    const {code, questionId} = local;
    void sourceRevision(code).then(value => {
      if (value !== sourceDigest || (language && language !== local.language)) {
        if (!previous) revision.textContent = (language ? language + ' · ' : '') + revision.textContent +
          '. This result is for an earlier draft.' +
          (local?.hasSubmissionRoute === false ? '' : ' Run the current draft to update it.');
        return;
      }
      if (!local.revealLine || !language || !locations.length) return;
      const lines = code.split(/\r?\n/);
      for (const {line, location} of locations) {
        if (line > lines.length) {
          location.remove();
          continue;
        }
        location.replaceWith(button('Go to line ' + line, () => {
          const current = getContext();
          if (current?.questionId !== questionId || current.language !== language ||
              current.code !== code || !current.revealLine) {
            message('The draft changed. Run the current draft to update the result.');
            return;
          }
          if ([...drafts.values()].some(stages => stages.size)) {
            message('An unsent answer is still open. Copy it before closing the interview. The error is on line ' + line + '.');
            return;
          }
          dialog.close();
          current.revealLine(line);
        }));
      }
    });
  }
  function showResult(section, s, local) {
    if (run) {
      section.append(el('p', 'Run status: ' + run.status));
      const allowance = { used: 'Reopening these results does not count as another run.',
        reserved: 'This pending run counts toward your limit.',
        released: 'There is no grade. This run still counts toward your limit.' };
      if (allowance[run.allowance]) section.append(el('p', allowance[run.allowance]));
      if (previousRun?.report) {
        const previous = el('details');
        previous.append(el('summary', 'Previous results'));
        showDraft(previous, previousRun, local, true);
        section.append(previous);
      }
      showDraft(section, run, local);
      if (run.report) {
        if (s && !(s.events || []).some((e) => e.evidence?.runId === run.runId))
          section.append(
            button('Share verified result with coach', () =>
              perform(() => mutate('attachRun', { runId: run.runId })),
            ),
          );
      } else if (!terminal(run.status)) {
        section.append(
          button('Refresh run', () => perform(() => startPolling(true))),
          button('Cancel run', () =>
            perform(async () => {
              const v = ++pollVersion,
                result = await contact('code-runs', {
                  action: 'cancel',
                  runId: run.runId,
                });
              if (v !== pollVersion || !dialog.open) return;
              run = result;
              refreshRun();
            }),
          ),
        );
      }
    }
  }
  function refreshRun() {
    if (run?.report?.allPassed) previousRun = null;
    body.querySelector('[data-online-run]')?.replaceWith(runControls());
  }
  function reviewControl(action, label, handle) {
    const control = el('div');
    control.dataset.reviewAction = action;
    const notice = el('p');
    notice.id = 'online-cost-' + action;
    const submit = button(label, () => perform(handle));
    submit.setAttribute('aria-describedby', notice.id);
    control.append(notice, submit);
    updateReviewControl(control);
    return control;
  }
  function updateReviewControl(control) {
    const plan = capabilities?.plan;
    const action = control.dataset.reviewAction;
    const comparison = action === 'compareDebrief';
    const eligible = action === 'requestReview' || plan?.debrief === true;
    const available = comparison || hasAllowance(plan?.reviews);
    control.querySelector('button').disabled = !plan || !eligible || !available;
    let notice = allowanceText(plan, 'reviews');
    if (!plan) notice = 'Use Refresh limits to check your plan.';
    else if (!eligible) notice = comparison
      ? 'A new comparison requires Pro. You can still export your debrief.'
      : 'A new debrief requires Pro.';
    else if (comparison) notice = 'The coach can compare these two answers. This uses no additional review.';
    else if (available) notice = (action === 'requestReview'
      ? 'This request uses one coach review. '
      : 'Creating a debrief uses one coach review. ') + notice;
    control.querySelector('p').textContent = notice;
  }
  function showPlan() {
    body.querySelector('[data-plan]')?.remove();
    for (const control of body.querySelectorAll('[data-review-action]')) updateReviewControl(control);
    const plan = capabilities?.plan;
    if (!owner || !capabilities) return;
    const section = el('section');
    section.dataset.plan = '';
    if (plan) {
      section.append(
        el('strong', plan.tier === 'pro' ? 'Pro plan' : 'Free plan'),
        ...(getContext()?.hasSubmissionRoute === false || capabilities.available === false
          ? [] : [el('p', allowanceText(plan, 'runs'))]),
        el('p', allowanceText(plan, 'reviews')),
      );
      if (!plan.debrief) section.append(el('p', 'New debriefs require Pro. You can still open saved reports.'));
    } else section.append(el('p', 'Account limits are unavailable.'));
    section.append(button('Refresh limits', () => perform(loadCapabilities)));
    body.prepend(section);
  }
  async function loadCapabilities() {
    const current = epoch;
    let result;
    try {
      result = await contact('code-runs', { action: 'capabilities' });
    } catch (error) {
      if (current === epoch && dialog.open) {
        capabilities = { ...capabilities, plan: null };
        showPlan();
        refreshRun();
      }
      throw error;
    }
    if (current !== epoch || !dialog.open) return;
    capabilities = result;
    showPlan();
    refreshRun();
  }
  function startPolling(manual = false) {
    const v = ++pollVersion,
      id = run.runId;
    const active = () => dialog.open && v === pollVersion && !terminal(run.status);
    async function poll() {
      for (const delay of manual ? [0] : [800, 1200, 2000, 4000, 8000, 14000]) {
        if (!active()) return;
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        while (active() && document.hidden) {
          await new Promise((resolve) =>
            document.addEventListener('visibilitychange', resolve, { once: true, signal: lifetime.signal }),
          );
        }
        if (!active()) return;
        const result = await contact('code-runs', { action: 'read', runId: id });
        if (!active()) return;
        if (result.status !== run.status || result.completedCases !== run.completedCases) {
          run = result;
          refreshRun();
        }
      }
      if (active()) message('The run has not finished. Select Refresh run to check its status.');
    }
    return poll().catch((e) => {
      if (dialog.open && v === pollVersion) message(e.message);
    });
  }
  function shareLocalResult(s, context) {
    if (!s.publicExamples?.length || context?.kind !== 'coding' || context.questionId !== s.questionId)
      return;
    const details = el('details');
    details.append(el('summary', 'Share an example result'));
    const choices = select(s.publicExamples.map((_, i) => [String(i), 'Example ' + (i + 1)]));
    const preview = el('p');
    function showExample() {
      const example = s.publicExamples[Number(choices.value)];
      preview.textContent = 'Input ' + example.input + ' · Expected ' + example.output;
    }
    choices.addEventListener('change', () => {
      actual.value = '';
      outcome.value = 'wrong_answer';
      showExample();
    });
    showExample();
    const actual = el('textarea');
    actual.maxLength = 2048;
    actual.rows = 2;
    const outcome = select([
      ['wrong_answer', 'Wrong answer'],
      ['passed', 'Passed'],
      ['execution_error', 'Execution error'],
    ]);
    details.append(
      el(
        'p',
        'Choose a public example and check the output before you share it. The coach records this as your report.',
      ),
      field('Public example', choices),
      preview,
      field('Your output or error', actual),
      field('Test outcome', outcome),
    );
    const result = context.localResult;
    const saved = result && s.publicExamples[result.caseIndex];
    if (saved && saved.input === result.input && saved.output === result.expected)
      details.append(
        button('Use saved result', () => {
          choices.value = String(result.caseIndex);
          showExample();
          actual.value = result.actual;
          outcome.value = result.outcome;
        }),
      );
    details.append(
      button('Share example result', () =>
        perform(async () => {
          if (!actual.value.trim()) throw new Error('Enter the output or error from your local run.');
          const current = epoch;
          const revision = await sourceRevision(context.code);
          if (current !== epoch || !dialog.open) return;
          const draft = getContext();
          if (draft?.questionId !== context.questionId || draft.language !== context.language ||
              draft.code !== context.code)
            throw new Error('The draft changed. Reopen the interview and check the result before sharing it.');
          await mutate('shareRun', {
            caseIndex: Number(choices.value),
            actual: actual.value,
            draftRevision: revision,
            outcome: outcome.value,
          });
        }),
      ),
    );
    body.append(details);
  }
  function debriefControls(s) {
    const section = el('section');
    section.append(el('h3', 'Interview debrief'));
    const current = () => dialog.open && snap?.sessionId === s.sessionId && section.isConnected;
    function show(document) {
      section.replaceChildren(el('h3', 'Interview debrief'));
      const decisions = document.turns.filter(turn => turn.answer);
      if (document.practiceDecision && decisions.length >= 2 && s.kind === 'design') {
        section.append(el('h4', 'Compare decisions against the same scenario'), el('p', document.practiceDecision));
        if (document.designComparison) {
          for (const item of document.designComparison.observations) {
            section.append(el('h5', 'Turn ' + item.turn), el('blockquote', item.quote), el('p', item.observation));
          }
          section.append(el('small', 'Model observations about the two selected answers.'));
        } else {
          const first = decisions[0], last = decisions[decisions.length - 1];
          for (const turn of [first, last]) section.append(el('p', 'Turn ' + turn.turn + ' · ' + turn.answer));
          if (s.consent.model) {
            section.append(reviewControl('compareDebrief', 'Share these two answers for comparison', async () => {
              try {
                const result = await contact('interview-session', {action: 'compareDebrief', sessionId: s.sessionId});
                if (current()) show(result.debrief);
              } catch (error) {
                const message = String(error?.message || error);
                if (message.includes('comparison_in_progress')) throw new Error('The coach is comparing these answers. Reopen the debrief shortly.');
                if (message.includes('comparison_exhausted')) throw new Error('The coach could not verify both observations. Your selected evidence is still available to export.');
                if (message.includes('comparison_unavailable')) throw new Error('The comparison is unavailable. Your debrief is saved. You can try again later.');
                throw error;
              }
            }));
          }
        }
      }
      for (const turn of document.turns) {
        section.append(el('h4', 'Turn ' + turn.turn + ' · ' + (stageNames[turn.stage] || turn.stage)));
        if (turn.answer) section.append(el('blockquote', turn.answer));
        if (turn.diagram) section.append(el('p', [...turn.diagram.nodes, ...turn.diagram.connections].join(' · ')));
        if (turn.run) {
          section.append(el('p', turn.run.source === 'judge-verified' ? 'Verified judge run' : 'Candidate-reported run'));
          const output = turn.run.outcome === 'execution_error' ? 'Error' : 'Returned';
          for (const [key, label] of [['input','Input'],['expected','Expected'],['actual',output],['outcome','Result']])
            if (Object.hasOwn(turn.run, key)) {
              const value = turn.run[key];
              section.append(el('p', label + ' · ' + (key === 'outcome' ? outcomeNames[value] || value : display(value))));
            }
        }
        if (turn.observation) section.append(el('p', turn.observation));
        if (turn.feedbackSource === 'model') section.append(el('small', 'Model feedback from turn ' + turn.feedbackTurn));
        if (turn.question) section.append(el('p', turn.question));
      }
      if (document.practiceDecision) section.append(el('h4', 'Decision to practice'), el('p', document.practiceDecision));
      if (document.related && openQuestion) section.append(button('Practice ' + document.related.title, () => {
        dialog.close();
        openQuestion(document.related.kind, document.related.id);
      }));
      section.append(button('Export debrief', () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(document, null, 2)], {type: 'application/json'}));
        const a = el('a');
        a.href = url;
        a.download = s.questionId + '-debrief.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }));
    }
    section.append(button('Open interview debrief', () => perform(async () => {
      const result = await contact('interview-session', {action: 'readDebrief', sessionId: s.sessionId});
      if (!current()) return;
      if (result.debrief) { show(result.debrief); return; }
      section.replaceChildren(el('h3', 'Choose evidence for your debrief'),
        el('p', 'Select up to six shared turns. You can reopen and export your debrief after cancellation. Interviews expire after 30 days of inactivity. Export a copy to keep it longer.'));
      const turns = (s.events || []).filter(e => ['answer', 'revise', 'shareRun', 'attachRun'].includes(e.action));
      const choices = turns.map(e => {
        const outcome = e.evidence?.outcome;
        const description = e.answer || outcomeNames[outcome] || outcome || actionNames[e.action] || e.action;
        const choice = check('Turn ' + e.seq + ' · ' + (stageNames[e.stage] || e.stage) + ' · ' + description);
        section.append(choice.node);
        return {seq: e.seq, input: choice.input};
      });
      if (!choices.length) { section.append(el('p', 'This interview contains no shared answers or runs to review.')); return; }
      section.append(reviewControl('createDebrief', 'Create debrief', async () => {
        const turns = choices.filter(c => c.input.checked).map(c => c.seq);
        if (!turns.length || turns.length > 6) throw new Error('Select one to six turns.');
        const result = await contact('interview-session', {action: 'createDebrief', sessionId: s.sessionId, turns});
        if (current()) show(result.debrief);
      }));
    })));
    return section;
  }
  function interview() {
    const s = snap;
    if (!drafts.has(s.sessionId)) drafts.set(s.sessionId, new Map());
    const stageDrafts = drafts.get(s.sessionId);
    body.append(
      button('All interviews', () =>
        perform(async () => {
          choose(null);
          render();
          recoverRun();
          await list();
        }),
      ),
      el('h3', s.title || s.questionId),
      el('p', (stageNames[s.stage] || s.stage) + ' · ' + s.status + ' · Revision ' + s.revision),
    );
    const otherDrafts = [...stageDrafts].filter(([stage]) => s.status !== 'active' || s.stage !== stage);
    for (const [stage, answer] of otherDrafts) {
      const notes = el('textarea');
      notes.readOnly = true;
      notes.rows = 2;
      notes.value = answer;
      body.append(field('Unsent answer for ' + (stageNames[stage] || stage), notes));
    }
    if (otherDrafts.length)
      body.append(el('p', 'Copy any unsent answers you want to keep before closing this window or switching accounts.'));
    if (s.status === 'finished') body.append(debriefControls(s));
    if (s.status === 'active') {
      if (s.mode === 'mock')
        body.append(el('p', 'Mock interview. You will see feedback on your work after you finish. You can still request hints and clarifications.'));
      const prompt = el('p', s.prompt || 'Describe your reasoning.');
      prompt.id = 'online-stage-prompt';
      prompt.tabIndex = -1;
      body.append(prompt);
      const input = el('textarea');
      input.setAttribute('aria-describedby', prompt.id);
      input.value = stageDrafts.get(s.stage) || '';
      input.maxLength = 5000;
      input.rows = 4;
      function remember() {
        if (input.value) stageDrafts.set(s.stage, input.value);
        else stageDrafts.delete(s.stage);
      }
      input.addEventListener('input', remember);
      body.append(field('Your answer', input));
      const context = getContext();
      if (
        context?.kind === s.kind &&
        context.questionId === s.questionId &&
        context.answerStage === s.stage &&
        context.answer
      )
        body.append(
          button('Use current stage notes', () => {
            input.value = context.answer;
            remember();
            input.focus();
          }),
        );
      const withDiagram = check('Share diagram labels and connections');
      let diagram;
      if (
        context?.kind === 'design' &&
        context.questionId === s.questionId &&
        context.diagram?.nodes?.length
      ) {
        const clean = (arr, n, len) =>
          arr
            .filter((v) => typeof v === 'string' && v.trim())
            .slice(0, n)
            .map((v) => v.slice(0, len));
        diagram = {
          nodes: clean(context.diagram.nodes, 64, 160),
          connections: clean(context.diagram.connections, 128, 320),
        };
        const preview = el('details');
        preview.append(
          el('summary', 'Diagram to share'),
          el('pre', [...diagram.nodes, ...diagram.connections].join('\n')),
        );
        body.append(preview, withDiagram.node);
      }
      body.append(
        button('Share answer', () =>
          perform(async () => {
            const answer = input.value.trim();
            if (!answer) throw new Error('Enter an answer to share.');
            await mutate(
              s.events?.some((e) => ['answer', 'revise'].includes(e.action) && e.stage === s.stage)
                ? 'revise'
                : 'answer',
              {
                answer,
                stage: s.stage,
                ...(withDiagram.input.checked ? { diagram } : {}),
              },
            );
          }),
        ),
        button('Ask for a hint', () => perform(() => mutate('hint'))),
        button('Ask a clarification', () => perform(() => mutate('clarify'))),
      );
      if (s.consent.model)
        body.append(reviewControl('requestReview', 'Request model review', () => mutate('requestReview')));
      body.append(
        button('Next stage', () => perform(() => mutate('continue'))),
        button('Skip stage', () => perform(() => mutate('skip'))),
      );
      const past = [...new Set((s.events || []).map((e) => e.stage).filter((k) => k && k !== s.stage))];
      if (past.length) {
        const sel = select(past.map((k) => [k, stageNames[k] || k]));
        body.append(
          field('Earlier stage', sel),
          button('Revisit stage', () => perform(() => mutate('revisit', { stage: sel.value }))),
        );
      }
      const sharing = el('details');
      sharing.append(el('summary', 'Sharing'));
      const model = check('Allow model review of shared answers', s.consent.model),
        execution = check('Allow code execution', s.consent.execution);
      sharing.append(model.node);
      const canSubmit = context?.kind === 'coding' && context.questionId === s.questionId && context.hasSubmissionRoute !== false;
      if (s.kind === 'coding' && (canSubmit || s.consent.execution))
        sharing.append(execution.node);
      sharing.append(
        button('Save sharing choices', () =>
          perform(() =>
            mutate('consent', {
              consent: {
                storage: true,
                model: model.input.checked,
                execution: execution.input.checked,
              },
            }),
          ),
        ),
      );
      body.append(sharing);
      if (s.kind === 'coding') {
        shareLocalResult(s, context);
        body.append(runControls());
      }
      body.append(button('Finish interview', () => perform(() => mutate('finish'))));
    }
    body.append(
      button('Refresh interview', () =>
        perform(async () => {
          const current = epoch;
          const newer = await contact('interview-session', {
            action: 'read',
            sessionId: s.sessionId,
          });
          if (current === epoch) {
            snap = newer;
            render();
          }
        }),
      ),
      eventList(),
    );
    if (s.status === 'active')
      body.append(
        button('Cancel interview', () => {
          if (confirm('Cancel this online interview? Its shared history stays in your account.'))
            perform(() => mutate('cancel'));
        }),
      );
    body.append(
      button('Export interview', () =>
        perform(async () => {
          const current = epoch,
            result = await contact('interview-session', {
              action: 'export',
              sessionId: s.sessionId,
            });
          if (current !== epoch || !dialog.open) return;
          const url = URL.createObjectURL(
            new Blob([JSON.stringify(result, null, 2)], {
              type: 'application/json',
            }),
          );
          const link = el('a');
          link.href = url;
          link.download = 'interview-' + s.sessionId + '.json';
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
        }),
      ),
    );
    body.append(
      button('Delete shared interview', () => {
        if (confirm('Delete this interview and its shared answers from your account?'))
          perform(() => mutate('delete'));
      }),
    );
  }
  function render() {
    if (!dialog.open) return;
    body.replaceChildren();
    if (!owner) {
      login();
      return;
    }
    if (snap) interview();
    else {
      home();
      providerButtons();
    }
    showPlan();
    body.append(
      button('Sign out', () =>
        perform(async () => {
          const current = epoch;
          await account.signOut();
          if (current === epoch) await identity(null);
        }),
      ),
    );
  }
  async function identity(id) {
    if (!dialog.open) return;
    if (owner === id) {
      if (!body.childElementCount) render();
      return;
    }
    const current = ++epoch;
    working = false;
    body.inert = false;
    owner = id;
    reset();
    render();
    message('');
    if (owner)
      try {
        await Promise.all([list(), loadCapabilities().catch(() => {}), restoreRun().catch(() => {})]);
      } catch (e) {
        if (current === epoch && dialog.open) message(e.message);
      }
  }
  dialog.addEventListener(
    'close',
    () => {
      lifetime.abort();
      stop?.();
      reset();
      dialog.remove();
    },
    { once: true },
  );
  dialog.addEventListener('cancel', () => dialog.close());
  let observed = false;
  if (account.observeIdentity)
    stop = account.observeIdentity((id) => {
      observed = true;
      void identity(id);
    });
  account
    .identity()
    .then((id) => {
      if (!observed) return identity(id);
    })
    .catch((e) => {
      render();
      message(e.message);
    });
}
