import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { PDFDocument } from 'pdf-lib';
import { registerFirstPartyTools } from '../src/first-party-tools.js';
import { createPanelRequests } from '../src/native-surfaces.js';
import { DEFAULT_SETTINGS, validateSettings } from '../src/settings.js';
import { prepareWorkspaceDownload } from '../src/workspace-download.js';
import { academicPageAction } from '../browser-kit/page-agent.js';

const sourceUrl = 'https://dl.acm.org/doi/10.1145/1234567';
const articleUrl = 'https://dl-acm-org.proxy.example.edu/doi/10.1145/1234567';
const doiUrl = 'https://doi.org/10.1145/1234567';
const article = { articleEvidence: true, title: 'Synthetic task-scoped article collection', doi: '10.1145/1234567', author: 'Example Researcher', year: '2026', venue: 'Synthetic Journal', platform: 'ACM' };
const toolNames = ['academic_proxy_status', 'academic_proxy_open', 'academic_proxy_check', 'academic_proxy_download'];
const testRoot = fileURLToPath(new URL('./tmp/', import.meta.url));

function lifecycle() {
  let active = true;
  const cleanups = new Set();
  return {
    fiber: { assertActive() { if (!active) throw new Error('task-disposed'); } },
    effect(callback) {
      const cleanup = callback();
      const release = () => { if (cleanups.delete(release)) cleanup?.(); };
      cleanups.add(release); return release;
    },
    dispose() { active = false; for (const cleanup of [...cleanups]) cleanup(); },
  };
}

function fixture(context, options = {}) {
  const config = validateSettings({ ...DEFAULT_SETTINGS, browserTarget: 'edge-existing', proxiedUrlScheme: 'https://%h.proxy.example.edu/%p', ...options.settings });
  const scope = lifecycle(), definitions = new Map(), tasks = new Map();
  const events = [], questions = [], lookups = [], executions = [], deferred = [], hubCalls = [], preparations = [], handles = [];
  const panels = createPanelRequests();
  const monitor = { disposed: false, restricted: false };
  const state = { askAvailable: true, ask: null, hook: null, prepare: null, collectionDepth: 0, renameEnabled: false, remembered: [], contexts: [] };
  const newTask = (id = `task-${randomUUID()}`, overrides = {}) => {
    const session = { id }, agent = { id, session, ctx: lifecycle() };
    const row = { agent, session, controller: new AbortController(), target: config.browserTarget, connected: options.paired !== false, sessionId: randomUUID(), tabId: `tab-${id}`, url: articleUrl, kind: 'ready', readyState: 'complete', metadata: {}, controls: {}, ...overrides };
    tasks.set(agent, row); return row;
  };
  const owner = newTask('task-owner');
  const requireTask = exec => {
    const row = tasks.get(exec.agent);
    if (!row || exec.agent.session !== row.session || row.session.id !== exec.agent.id) throw new Error('fixture-task-mismatch');
    exec.signal.throwIfAborted(); row.agent.ctx.fiber.assertActive(); return row;
  };
  const hub = {
    state(exec, target) {
      const row = requireTask(exec);
      return row.connected && row.target === target ? { status: 'connected', sessionId: row.sessionId } : { status: 'pairing-required' };
    },
    begin(exec, target, url) {
      const row = requireTask(exec);
      hubCalls.push({ method: 'begin', agent: row.agent, target, url });
      return { status: 'pairing-required', requestId: '1'.repeat(32) };
    },
    async act(exec, target, operation, args) {
      const row = requireTask(exec);
      assert.equal(target, row.target); assert.equal(row.connected, true);
      hubCalls.push({ method: 'act', agent: row.agent, target, operation, args: structuredClone(args), exec }); events.push(operation);
      const override = await state.hook?.(operation, args, row, exec);
      if (override !== undefined) return override;
      if (operation === 'open') { row.url = args.url; return { opened: true, url: args.url }; }
      if (operation === 'identity') return { sessionId: row.sessionId, tabId: row.tabId, url: row.url };
      if (operation === 'inspect') return { kind: row.kind, readyState: row.readyState, url: row.url };
      if (operation === 'metadata') return { ...article, pageUrl: row.url, ...row.metadata };
      if (operation === 'controls') return { url: row.url, candidates: [{ selector: '#primary-pdf', label: 'View PDF', automatic: true, primaryArticlePdf: true, frame: false }], automaticSelector: '#primary-pdf', truncated: false, ambiguous: false, framesPresent: false, ...row.controls };
      if (operation === 'click') return { clicked: true, url: row.url };
      if (operation === 'href') return row.url;
      throw new Error('unexpected-native-operation');
    },
  };
  const ctx = { ...scope, tools: {
    register(definition) { assert.equal(definitions.has(definition.name), false); definitions.set(definition.name, definition); },
    get(name, agent, toolSet) {
      lookups.push({ name, agent, toolSet });
      if (name === 'ask_user_question') return state.askAvailable && tasks.has(agent) ? { name } : undefined;
      return definitions.get(name);
    },
    async execute(input) {
      executions.push(input);
      const modern = Array.isArray(input.calls), invocation = modern ? input.calls[0] : input;
      if (modern) assert.equal(input.calls.length, 1);
      assert.equal(invocation.name, 'ask_user_question');
      const args = modern ? JSON.parse(invocation.arguments) : invocation.arguments;
      const question = args.questions[0];
      assert.equal(args.questions.length, 1); assert.equal(question.multi_select, false); assert.match(question.id, /^academic-human-/);
      questions.push(question);
      const row = requireTask(input);
      const answer = state.ask ? await state.ask(question, row, input) : { answers: [{ id: question.id, selected: [] }] };
      const result = { value: answer };
      return modern ? { results: [{ callId: invocation.id, result }], additionalContexts: state.contexts } : { ...result, additionalContexts: state.contexts };
    },
  } };
  if (options.legacyExecutor !== true) ctx.tools.setExecutor = () => {};
  const downloads = {
    enabled: () => state.renameEnabled,
    status: () => ({ enabled: state.renameEnabled, ready: false, mode: 'needs-directory', pending: 0, recent: ['private-name.pdf'] }),
    tick: async () => { events.push('rename-snapshot'); },
    remember: metadata => { state.remembered.push(metadata); events.push('remember'); },
  };
  const prepareSave = async (...args) => {
    preparations.push(args); events.push('prepare');
    const handle = state.prepare ? await state.prepare(...args) : { ready: false, receipt: { status: 'unavailable', saved: false }, cancel() { events.push('cancel'); } };
    handles.push(handle); return handle;
  };
  registerFirstPartyTools(ctx, { settings: () => config, ready: Promise.resolve(), hub, panels, monitor, downloads, defineTool, prepareSave,
    duringCollection: async callback => {
      state.collectionDepth++; events.push('collection-hold');
      try { return await callback(); } finally { state.collectionDepth--; events.push('collection-release'); }
    },
  });
  const invoke = async (name, args = {}, row = owner, extra = {}) => {
    const exec = { agent: row.agent, signal: row.controller.signal, callId: randomUUID(), rootCallId: 'synthetic-root', token: { synthetic: true }, toolSet: { synthetic: true }, deferContext: value => deferred.push(value), ...extra };
    return definitions.get(`academic_proxy_${name}`).execute(args, exec);
  };
  const calls = operation => hubCalls.filter(call => call.operation === operation);
  context.after(() => { for (const handle of handles) handle.cancel?.(); panels.dispose(); for (const row of tasks.values()) row.agent.ctx.dispose(); scope.dispose(); });
  return { ctx, config, owner, newTask, state, monitor, definitions, hubCalls, questions, lookups, executions, deferred, preparations, events, invoke, calls, panels,
    open: (row = owner, args = {}) => invoke('open', { url: sourceUrl, autoDownload: false, ...args }, row),
  };
}

function confirm(question, index = 0, extra = {}) {
  return { answers: [{ id: question.id, selected: [question.options[index].label] }], ...extra };
}

function saveHandle(environment, receipt = { status: 'not-saved', saved: false }) {
  return { ready: true, receipt: { status: 'prepared', saved: false },
    async collect() { assert.equal(environment.state.collectionDepth, 1); environment.events.push('collect'); return receipt; },
    cancel() { environment.events.push('cancel'); },
  };
}

test('registers four official SDK tools with bounded rendering and task-only status', async context => {
  const environment = fixture(context);
  assert.deepEqual([...environment.definitions.keys()], toolNames);
  for (const definition of environment.definitions.values()) {
    assert.equal(definition.parameters.type, 'object'); assert.equal(definition.timeoutMs, 60_000);
    assert.equal(definition.output.render({}, { saved: false })[0].text, '{\n  "saved": false\n}');
  }
  assert.equal(environment.definitions.get(toolNames[0]).isConcurrencySafe({}), true);
  assert.equal(environment.definitions.get(toolNames[0]).isConcurrencySafe(), false);
  for (const name of toolNames.slice(1)) assert.equal(environment.definitions.get(name).isConcurrencySafe(name === 'academic_proxy_open' ? { url: sourceUrl } : {}), false);
  const status = await environment.invoke('status');
  assert.deepEqual(status.browser, { target: 'edge-existing', state: 'connected', firstParty: true, automation: true });
  assert.equal(status.gate.state, 'clear');
  assert.doesNotMatch(JSON.stringify(status), /private-name|ticket|secret|proxy\.example|sessionId|tabId/);
  assert.deepEqual(environment.hubCalls, []);
});

test('default DSH and sidebar surfaces remain manual and never call native automation', async context => {
  for (const target of ['dsh', 'sidebar']) {
    const environment = fixture(context, { settings: { browserTarget: target } });
    const result = await environment.open();
    assert.equal(result.status, 'manual-surface'); assert.equal(result.opened, false); assert.equal(result.saved, false);
    assert.equal(Object.hasOwn(result, 'page'), false); assert.deepEqual(environment.hubCalls, []);
    assert.equal((await environment.invoke('check')).status, 'manual-required');
    assert.equal((await environment.invoke('download')).saved, false);
    if (target === 'sidebar') assert.throws(() => environment.panels.take(result.requestId, target, 'other-task'));
    assert.equal(environment.panels.take(result.requestId, target, environment.owner.agent.id).url, articleUrl);
    assert.throws(() => environment.panels.take(result.requestId, target, environment.owner.agent.id));
  }
});

test('disabled and missing task identities stop before navigation or collection', async context => {
  const environment = fixture(context, { settings: { enabled: false } });
  assert.equal((await environment.open()).status, 'disabled'); assert.equal((await environment.invoke('download')).status, 'disabled');
  assert.deepEqual(environment.hubCalls, []);
  await assert.rejects(environment.definitions.get('academic_proxy_open').execute({ url: sourceUrl }, {}), /current DSH task/);
  await assert.rejects(environment.invoke('check', {}, environment.owner, { agent: { id: 'other', session: { id: 'wrong' } } }), /current DSH task/);
});

test('pairing-required is not a page, navigation, code disclosure or download', async context => {
  const environment = fixture(context, { paired: false });
  const result = await environment.open();
  assert.equal(result.status, 'pairing-required'); assert.equal(result.opened, false); assert.equal(result.saved, false);
  assert.equal(Object.hasOwn(result, 'page'), false); assert.equal(Object.hasOwn(result, 'code'), false);
  assert.equal(environment.hubCalls.length, 1); assert.equal(environment.hubCalls[0].method, 'begin'); assert.equal(environment.hubCalls[0].url, articleUrl);
  assert.equal((await environment.invoke('check')).reason, 'not-connected'); assert.equal((await environment.invoke('download')).reason, 'not-connected');
  assert.equal(environment.preparations.length, 0);
});

test('check and download without an explicit open never create a request or inspect a tab', async context => {
  const environment = fixture(context);
  assert.equal((await environment.invoke('check')).reason, 'open-an-academic-page-first');
  assert.equal((await environment.invoke('download')).reason, 'open-an-academic-page-first'); assert.deepEqual(environment.hubCalls, []);
  assert.equal((await environment.open(environment.owner, { newTab: true })).reason, 'only-the-authorized-tab-can-be-used'); assert.deepEqual(environment.hubCalls, []);
});

test('authorized open accepts the actual first-party page result and check never reopens', async context => {
  const environment = fixture(context);
  environment.state.hook = operation => {
    if (operation !== 'open') return;
    return runInNewContext(`(${academicPageAction.toString()})('open', { url: ${JSON.stringify(articleUrl)} })`, {
      URL, location: { href: articleUrl, assign() { assert.fail('same page must not navigate'); } },
      document: { title: 'Synthetic article', visibilityState: 'visible', readyState: 'complete', body: { innerText: '' }, querySelector: () => null, querySelectorAll: () => [] },
    });
  };
  const opened = await environment.open();
  assert.equal(opened.status, 'opened'); assert.equal(opened.proxied, true); assert.equal(opened.saved, false);
  assert.deepEqual(opened.page, { kind: 'ready', readyState: 'complete', hostname: 'dl-acm-org.proxy.example.edu' });
  const checked = await environment.invoke('check');
  assert.equal(checked.status, 'checked'); assert.equal(checked.humanRequired, false);
  assert.equal(environment.calls('open').length, 1); assert.equal(environment.calls('metadata').length, 0); assert.equal(environment.calls('click').length, 0);
});

test('unconfirmed navigation results cannot establish an academic request', async context => {
  for (const response of [{ url: articleUrl }, { opened: false, url: articleUrl }, { opened: true, manual: true, url: articleUrl }, { opened: true, url: `${articleUrl}/other` }]) {
    const environment = fixture(context);
    environment.state.hook = operation => operation === 'open' ? response : undefined;
    assert.equal((await environment.open()).status, 'manual-required'); assert.equal((await environment.invoke('check')).reason, 'open-an-academic-page-first');
    assert.equal(environment.calls('inspect').length, 0);
  }
});

test('an open acknowledgement without the observed landing is not success and is not replayed', async context => {
  const environment = fixture(context);
  environment.owner.url = 'https://dl-acm-org.proxy.example.edu/previous';
  environment.state.hook = operation => operation === 'open' ? { opened: true, url: articleUrl } : undefined;
  const result = await environment.open();
  assert.equal(result.status, 'manual-required');
  assert.equal(result.opened, false);
  assert.equal(result.saved, false);
  assert.equal(environment.calls('open').length, 1);
  assert.equal(environment.calls('inspect').length, 1);
  assert.equal(environment.calls('click').length, 0);
  assert.equal((await environment.invoke('check')).reason, 'open-an-academic-page-first');
  assert.equal((await environment.invoke('download')).reason, 'open-an-academic-page-first');
  assert.equal(environment.calls('open').length, 1);
  assert.equal(environment.calls('inspect').length, 1);
});

test('unrelated origins are refused before open, inspection or metadata', async context => {
  const environment = fixture(context); environment.owner.url = 'https://unrelated.example.net/private';
  assert.equal((await environment.open()).reason, 'open-the-approved-page-in-the-authorized-tab');
  assert.deepEqual(environment.hubCalls.map(call => call.operation), ['identity']);
  for (const url of ['https://example.org/not-academic', 'http://127.0.0.1/private', 'file:///private.pdf', 'https://dl.acm.org:9443/article']) await assert.rejects(environment.open(environment.owner, { url }));
  assert.equal(environment.calls('open').length, 0); assert.equal(environment.calls('inspect').length, 0);
});

test('same-origin navigation is allowed but crossing to an unapproved tab is not inspected', async context => {
  const environment = fixture(context); environment.owner.url = 'https://dl-acm-org.proxy.example.edu/previous';
  assert.equal((await environment.open()).status, 'opened'); environment.owner.url = 'https://unrelated.example.net/private';
  const offset = environment.hubCalls.length;
  await assert.rejects(environment.invoke('check'), /approved academic site/); await assert.rejects(environment.invoke('download'), /approved academic site/);
  assert.deepEqual(environment.hubCalls.slice(offset).map(call => call.operation), ['identity', 'identity']);
});

test('requests do not follow a different task, owner object, target or paired session', async context => {
  const environment = fixture(context); await environment.open(); const other = environment.newTask('task-other');
  assert.equal((await environment.invoke('check', {}, other)).reason, 'open-an-academic-page-first');
  assert.equal((await environment.invoke('download', {}, other)).reason, 'open-an-academic-page-first');
  const replacement = environment.newTask(environment.owner.agent.id);
  assert.equal((await environment.invoke('check', {}, replacement)).reason, 'open-an-academic-page-first');
  environment.owner.sessionId = randomUUID(); assert.equal((await environment.invoke('download')).reason, 'open-an-academic-page-first');
  environment.config.browserTarget = 'chrome-existing'; assert.equal((await environment.invoke('check')).reason, 'not-connected');
  assert.ok(environment.hubCalls.every(call => call.agent === environment.owner.agent));
});

test('a same-origin different article is never downloaded using the prior request', async context => {
  const environment = fixture(context); await environment.open(); environment.owner.url = 'https://dl-acm-org.proxy.example.edu/doi/10.1145/different';
  assert.equal((await environment.invoke('download')).reason, 'article-or-landing-not-confirmed');
  assert.equal(environment.calls('metadata').length, 0); assert.equal(environment.calls('click').length, 0);
});

test('an already authorized proxy landing bypasses a redundant login jump', async context => {
  const environment = fixture(context, { settings: { loginUrlScheme: 'https://login.proxy.example.edu/login?url=%u' } });
  assert.equal((await environment.open()).status, 'opened'); assert.equal(environment.calls('open').length, 0); assert.equal(environment.calls('inspect').length, 1);
});

test('DOI requests accept a manual publisher landing only with matching DOI evidence', async context => {
  const environment = fixture(context); assert.equal((await environment.open(environment.owner, { url: doiUrl })).status, 'opened');
  assert.equal(environment.calls('open').length, 0); assert.equal((await environment.invoke('download', { inspectOnly: true })).status, 'candidates');
  environment.owner.metadata.doi = '10.1145/other'; assert.equal((await environment.invoke('download', { inspectOnly: true })).reason, 'article-or-landing-not-confirmed');
  assert.equal(environment.calls('click').length, 0); assert.equal(environment.preparations.length, 0);
});

test('DOI adoption checks identity even when automatic downloading is disabled', async context => {
  const environment = fixture(context); environment.owner.metadata.doi = '10.1145/other';
  const result = await environment.open(environment.owner, { url: doiUrl, autoDownload: false });
  assert.equal(result.status, 'manual-required'); assert.notEqual(result.status, 'opened');
  assert.equal(environment.calls('open').length, 0); assert.equal(environment.calls('click').length, 0); assert.equal(environment.preparations.length, 0);
});

test('DOI landing on a direct unproxied publisher does not trigger collection or another browser', async context => {
  const environment = fixture(context); environment.owner.url = sourceUrl;
  assert.equal((await environment.open(environment.owner, { url: doiUrl })).status, 'manual-required');
  assert.equal(environment.calls('open').length, 0); assert.equal(environment.calls('metadata').length, 0); assert.equal(environment.preparations.length, 0);
});

test('explicit human completion uses task-scoped registered execution and resumes without replay', async context => {
  for (const legacyExecutor of [false, true]) {
    const environment = fixture(context, { legacyExecutor }); await environment.open(); environment.owner.kind = 'challenge';
    environment.state.contexts = [{ synthetic: 'question-context' }];
    environment.state.ask = (question, row) => { row.kind = 'ready'; return confirm(question); };
    const result = await environment.invoke('check', { resume: true });
    assert.equal(result.status, 'resumed'); assert.equal(result.gate.state, 'clear'); assert.equal(environment.questions.length, 1);
    assert.equal(environment.calls('open').length, 1); assert.equal(environment.calls('click').length, 0); assert.deepEqual(environment.deferred, environment.state.contexts);
    const execution = environment.executions[0]; assert.equal(execution.agent, environment.owner.agent); assert.equal(execution.signal, environment.owner.controller.signal);
    assert.equal(environment.lookups.every(lookup => lookup.name === 'ask_user_question' && lookup.agent === environment.owner.agent && lookup.toolSet?.synthetic), true);
    if (legacyExecutor) { assert.equal(execution.rootCallId, 'synthetic-root'); assert.equal(execution.parent.synthetic, true); }
    else { assert.equal(execution.toolSet.synthetic, true); assert.equal(execution.calls[0].type, 'tool-call'); }
  }
});

test('skipped, forged, pending and custom human answers remain blocked without browser retries', async context => {
  const answers = [question => confirm(question, 0, { skipped: true }), question => confirm(question, 0, { pending: true }), question => confirm(question, 0, { cancelled: true }), question => confirm(question, 0, { status: 'unavailable' }),
    question => ({ answers: [{ id: `${question.id}-wrong`, selected: [question.options[0].label] }] }),
    question => ({ answers: [{ id: question.id, selected: [], custom: 'done' }] }), question => ({ answers: [{ id: question.id, selected: [question.options[0].label], custom: 'done' }] })];
  for (const answer of answers) {
    const environment = fixture(context); await environment.open(); environment.owner.kind = 'login'; environment.state.ask = answer;
    assert.equal((await environment.invoke('check')).status, 'human-required'); const offset = environment.hubCalls.length;
    assert.equal((await environment.invoke('download')).status, 'human-required'); assert.equal((await environment.open()).status, 'human-required');
    assert.equal(environment.hubCalls.length, offset); assert.equal(environment.questions.length, 1); assert.equal(environment.calls('click').length, 0);
  }
});

test('resume true requests a new answer and still checks the original tab and page', async context => {
  const environment = fixture(context); await environment.open(); environment.owner.kind = 'challenge';
  assert.equal((await environment.invoke('check')).status, 'human-required'); environment.owner.kind = 'ready';
  assert.equal((await environment.invoke('check')).status, 'human-required'); assert.equal(environment.questions.length, 1);
  environment.state.ask = question => confirm(question); assert.equal((await environment.invoke('check', { resume: true })).status, 'resumed');
  assert.equal(environment.questions.length, 2); assert.notEqual(environment.questions[0].id, environment.questions[1].id);
  assert.equal(environment.calls('open').length, 1); assert.equal(environment.calls('metadata').length, 0);
});

test('human completion cannot bypass tab switches, another origin or a remaining login wall', async context => {
  for (const mutate of [row => { row.tabId = 'different-tab'; row.kind = 'ready'; }, row => { row.url = 'https://unrelated.example.net/private'; row.kind = 'ready'; }, () => {}]) {
    const environment = fixture(context); await environment.open(); environment.owner.kind = 'login';
    environment.state.ask = (question, row) => { mutate(row); return confirm(question); };
    assert.equal((await environment.invoke('check')).status, 'human-required'); assert.equal((await environment.invoke('status')).gate.state, 'blocked');
    assert.equal(environment.calls('click').length, 0);
  }
});

test('unavailable human tools and explicit skip never silently clear the gate', async context => {
  const environment = fixture(context); await environment.open(); environment.owner.kind = 'challenge'; environment.state.askAvailable = false;
  assert.equal((await environment.invoke('check')).gate.reason, 'human-tool-unavailable'); assert.equal(environment.questions.length, 0);
  environment.state.askAvailable = true; environment.state.ask = question => confirm(question, 1);
  assert.equal((await environment.invoke('check', { resume: true })).status, 'human-required'); assert.equal(environment.questions[0].options.length, 2);
});

test('only explicitly enabled and selected abandonment clears the request without navigation', async context => {
  const environment = fixture(context, { settings: { allowSkipBlockedPage: true } }); await environment.open(); environment.owner.kind = 'challenge';
  assert.equal((await environment.invoke('check')).status, 'human-required'); environment.state.ask = question => confirm(question, question.options.length - 1);
  assert.equal((await environment.invoke('check', { resume: true })).status, 'abandoned'); environment.owner.kind = 'ready';
  assert.equal((await environment.invoke('download')).reason, 'open-an-academic-page-first'); assert.equal(environment.calls('open').length, 1); assert.equal(environment.calls('click').length, 0);
});

test('inspect-only reports visible controls but never prepares, renames or clicks', async context => {
  const environment = fixture(context); await environment.open(); environment.state.renameEnabled = true;
  const result = await environment.invoke('download', { inspectOnly: true }); assert.equal(result.status, 'candidates');
  assert.deepEqual(result.candidates, [{ selector: '#primary-pdf', label: 'View PDF', primaryArticlePdf: true }]); assert.equal(result.saved, false);
  assert.equal(environment.calls('click').length, 0); assert.equal(environment.preparations.length, 0); assert.equal(environment.state.remembered.length, 0);
});

test('manual primary-control click preserves saved false and cannot be replayed manually or automatically', async context => {
  const environment = fixture(context); await environment.open(); environment.state.renameEnabled = true;
  assert.deepEqual(await environment.invoke('download', { selector: '#primary-pdf' }), { status: 'clicked', clicked: true, saved: false });
  assert.equal(environment.state.remembered.length, 1); assert.ok(environment.events.indexOf('rename-snapshot') < environment.events.indexOf('remember'));
  assert.ok(environment.events.indexOf('remember') < environment.events.indexOf('click'));
  assert.equal((await environment.invoke('download', { selector: '#primary-pdf' })).reason, 'already-attempted-no-replay');
  environment.state.prepare = () => saveHandle(environment); assert.equal((await environment.invoke('download')).reason, 'already-attempted-no-replay');
  assert.equal(environment.calls('click').length, 1);
});

test('manual selection rejects stale, ambiguous, truncated and nonprimary controls', async context => {
  for (const controls of [{ automaticSelector: '#different' }, { truncated: true }, { ambiguous: true },
    { candidates: [{ selector: '#primary-pdf', label: 'Supplement', primaryArticlePdf: false }] },
    { candidates: [{ selector: '#primary-pdf', label: 'PDF', primaryArticlePdf: true }, { selector: '#primary-pdf', label: 'PDF again', primaryArticlePdf: true }] }]) {
    const environment = fixture(context); await environment.open(); environment.owner.controls = controls;
    assert.equal((await environment.invoke('download', { selector: '#primary-pdf' })).reason, 'choose-a-confirmed-primary-pdf'); assert.equal(environment.calls('click').length, 0);
  }
});

test('click failures are never replayed even when a caller retries', async context => {
  const environment = fixture(context); await environment.open();
  environment.state.hook = operation => { if (operation === 'click') throw new Error('synthetic-disconnected-after-delivery'); };
  await assert.rejects(environment.invoke('download', { selector: '#primary-pdf' }), /synthetic-disconnected/); environment.state.hook = null;
  assert.equal((await environment.invoke('download', { selector: '#primary-pdf' })).reason, 'already-attempted-no-replay'); assert.equal(environment.calls('click').length, 1);
});

test('automatic collection snapshots before its sole click and does not invent a saved receipt', async context => {
  const environment = fixture(context); environment.state.prepare = () => saveHandle(environment);
  const result = await environment.invoke('open', { url: sourceUrl });
  assert.equal(result.status, 'opened'); assert.equal(result.saved, false); assert.equal(result.collection.status, 'not-saved');
  assert.equal(result.collection.clicked, true); assert.equal(result.collection.receipt.saved, false);
  for (const event of ['prepare', 'click', 'collect', 'cancel', 'collection-release']) assert.ok(environment.events.includes(event));
  assert.ok(environment.events.indexOf('prepare') < environment.events.indexOf('click')); assert.ok(environment.events.indexOf('click') < environment.events.indexOf('collect'));
  assert.ok(environment.events.indexOf('cancel') < environment.events.indexOf('collection-release'));
  assert.equal((await environment.invoke('download')).reason, 'already-attempted-no-replay');
  assert.equal((await environment.invoke('download', { selector: '#primary-pdf' })).reason, 'already-attempted-no-replay');
  assert.equal(environment.calls('click').length, 1); assert.equal(environment.state.collectionDepth, 0);
});

test('workspace denial and viewer-only clicks do not create successful file receipts', async context => {
  const unavailable = fixture(context); const denied = await unavailable.invoke('open', { url: sourceUrl });
  assert.equal(denied.collection.reason, 'workspace-unavailable'); assert.equal(unavailable.calls('click').length, 0);
  for (const receipt of [{ status: 'saved', saved: false }, { status: 'not-saved', saved: true }, { status: 'expired', saved: false }]) {
    const environment = fixture(context); environment.state.prepare = () => saveHandle(environment, receipt);
    const result = await environment.invoke('open', { url: sourceUrl });
    assert.equal(result.saved, false); assert.equal(result.collection.saved, false); assert.equal(environment.calls('click').length, 1);
  }
});

test('automatic collection cancels prepared observation when controls, metadata or policy change', async context => {
  for (const change of [environment => { environment.owner.metadata.doi = '10.1145/changed'; }, environment => { environment.owner.controls.automaticSelector = '#changed'; },
    environment => { environment.owner.tabId = 'changed-tab'; }, environment => { environment.config.autoDownloadFolder = 'different-folder'; }, environment => { environment.monitor.restricted = true; }]) {
    const environment = fixture(context); environment.state.prepare = () => { change(environment); return saveHandle(environment); };
    const result = await environment.invoke('open', { url: sourceUrl });
    assert.equal(result.saved, false); assert.equal(environment.calls('click').length, 0); assert.ok(environment.events.includes('cancel')); assert.equal(environment.state.collectionDepth, 0);
  }
});

test('authentication discovered during collection stops and asks without completing the queued action', async context => {
  const environment = fixture(context); environment.state.prepare = () => { environment.owner.kind = 'challenge'; return saveHandle(environment); };
  const result = await environment.invoke('open', { url: sourceUrl });
  assert.equal(result.status, 'human-required'); assert.equal(environment.questions.length, 1); assert.equal(environment.calls('click').length, 0);
  assert.equal(environment.events.includes('collect'), false); assert.ok(environment.events.includes('cancel')); assert.equal(environment.state.collectionDepth, 0);
});

test('a challenge after the actual click blocks collection and never repeats that click', async context => {
  const environment = fixture(context); environment.state.prepare = () => saveHandle(environment);
  environment.state.hook = (operation, _args, row) => { if (operation === 'click') { row.kind = 'challenge'; return { clicked: false, challenge: { blocked: true, kind: 'challenge' }, url: row.url }; } };
  const result = await environment.invoke('open', { url: sourceUrl });
  assert.equal(result.status, 'human-required'); assert.equal(environment.calls('click').length, 1); assert.equal(environment.events.includes('collect'), false);
  environment.state.hook = null; environment.state.ask = (question, row) => { row.kind = 'ready'; return confirm(question); };
  assert.equal((await environment.invoke('check', { resume: true })).status, 'resumed');
  assert.equal((await environment.invoke('download')).reason, 'already-attempted-no-replay'); assert.equal(environment.calls('click').length, 1);
});

test('cancellation or replaced pair during an operation never retries or exposes stale success', async context => {
  for (const cancel of [false, true]) {
    const environment = fixture(context);
    environment.state.hook = operation => { if (operation !== 'open') return; if (cancel) environment.owner.controller.abort(); else environment.owner.sessionId = randomUUID(); return { opened: true, url: articleUrl }; };
    await assert.rejects(environment.open(), /Browser or task changed/);
    assert.equal(environment.calls('open').length, 1); assert.equal(environment.calls('inspect').length, 0); assert.equal(environment.calls('click').length, 0);
  }
});

test('actual synthetic PDF bytes produce a verified workspace receipt while preserving the source', async context => {
  await mkdir(testRoot, { recursive: true }); const root = await mkdtemp(join(testRoot, 'first-party-flow-'));
  const workspace = join(root, 'work'), staging = join(root, 'explicit-source'); await mkdir(workspace); await mkdir(staging);
  context.after(async () => { const offset = relative(testRoot, root); assert.ok(offset && offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset)); await rm(root, { recursive: true, force: true }); });
  const environment = fixture(context, { settings: { downloadDirectory: staging } }); const session = environment.owner.session;
  const services = {
    workingDirectory: { ensure: async (agent, signal) => { assert.equal(agent.session, session); signal.throwIfAborted(); return workspace; }, get: current => { assert.equal(current, session); return workspace; } },
    sandboxPolicy: { resolve: request => { assert.equal(request.session, session); assert.equal(Object.hasOwn(request, 'mode'), false); return { mode: 'workspace-write', workspaceRoot: workspace, sessionId: session.id }; } },
    fs: { processPathFromHostPath: path => path, resolve: async path => ({ path }), processPath: target => target.path,
      contains: (parent, child) => { const offset = relative(parent.path, child.path); return offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset); },
      listDir: async (target, signal) => { signal.throwIfAborted(); return (await readdir(target.path)).map(name => ({ name })); },
      readBytes: async (target, signal, maxBytes) => { signal.throwIfAborted(); const bytes = await readFile(target.path); assert.ok(bytes.length <= maxBytes); return bytes; },
    },
  };
  environment.owner.agent.ctx.get = name => services[name]; let clock = 0;
  environment.state.prepare = (ctx, exec, config, metadata, options) => prepareWorkspaceDownload(ctx, exec, config, metadata, { ...options, now: () => clock, wait: async (milliseconds, signal) => { signal.throwIfAborted(); clock += milliseconds; } });
  const document = await PDFDocument.create(); document.addPage(); document.setTitle(article.title); document.setAuthor(article.author); document.setSubject(`doi:${article.doi}`);
  const bytes = Buffer.from(await document.save());
  environment.state.hook = async operation => { if (operation === 'click') await writeFile(join(staging, 'synthetic.pdf'), bytes); };
  const result = await environment.invoke('open', { url: sourceUrl }); assert.equal(result.saved, true); assert.equal(result.collection.status, 'saved');
  const receipt = result.collection.receipt;
  assert.equal(receipt.saved, true); assert.equal(receipt.identityVerified, true); assert.equal(receipt.originalPreserved, true); assert.equal(receipt.nativeDownloadConfirmed, false);
  assert.equal(receipt.relativePath, 'download_reference/synthetic.pdf'); assert.equal(receipt.sha256, createHash('sha256').update(bytes).digest('hex')); assert.equal(receipt.bytes, bytes.length);
  assert.deepEqual(await readFile(join(workspace, 'download_reference', 'synthetic.pdf')), bytes); assert.deepEqual(await readFile(join(staging, 'synthetic.pdf')), bytes);
  assert.equal(environment.calls('click').length, 1); assert.equal((await environment.invoke('download')).reason, 'already-attempted-no-replay'); assert.equal(environment.calls('click').length, 1);
  assert.doesNotMatch(JSON.stringify(result), /first-party-flow-|explicit-source/);
});
