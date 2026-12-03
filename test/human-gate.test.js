import test from 'node:test';
import assert from 'node:assert/strict';
import { createHumanGate } from '../src/human-gate.js';

const PAGE_URL = 'https://publisher.example/article';
const blockedPage = { url: PAGE_URL, title: 'Security verification', kind: 'challenge', readyState: 'complete' };

function harness({ names = ['ask_user_question'], responses = [], batch = false, configuration = {}, identity } = {}) {
  const controller = new AbortController();
  const taskCleanups = new Set();
  const pluginCleanups = new Set();
  const effect = cleanups => callback => { const cleanup = callback(); cleanups.add(cleanup); return () => { if (cleanups.delete(cleanup)) cleanup(); }; };
  const exec = { callId: 'outer-call', rootCallId: 'root-call', token: { id: 'parent-token' }, agent: { id: 'task-one', ctx: { effect: effect(taskCleanups) } }, toolSet: { id: 'admitted-tools' }, signal: controller.signal };
  const environment = {
    calls: [], identityReads: [], inspections: [], controller, exec,
    disposeTask() { for (const cleanup of [...taskCleanups]) cleanup(); taskCleanups.clear(); },
    disposePlugin() { for (const cleanup of [...pluginCleanups]) cleanup(); pluginCleanups.clear(); },
    identity: identity === undefined ? { sessionId: 'session-one', tabId: 'tab-one', prefix: 'academic-native', url: PAGE_URL } : identity,
    page: { ...blockedPage, title: 'Article', kind: 'ready' },
    configuration: { language: 'en-US', allowSkipBlockedPage: false, ...configuration },
  };
  const queue = [...responses];
  const ctx = { effect: effect(pluginCleanups), tools: {
    ...(batch ? { setExecutor() {} } : {}),
    get(name, scope) { assert.ok(scope?.id); return names.includes(name) ? { name } : undefined; },
    async execute(request) {
      const call = batch ? { name: request.calls[0].name, arguments: JSON.parse(request.calls[0].arguments) } : request;
      environment.calls.push({ ...call, request });
      assert.ok(queue.length, 'unexpected human tool dispatch');
      const response = queue.shift();
      const value = typeof response === 'function' ? await response(call, environment) : response;
      return batch ? { results: [{ callId: request.calls[0].id, result: { value } }] } : { value };
    },
  } };
  environment.gate = createHumanGate(ctx, {
    settings: () => environment.configuration,
    identify: async (caller, expectedUrl) => { environment.identityReads.push({ caller, expectedUrl }); return environment.identifyOverride ? environment.identifyOverride(caller, expectedUrl) : environment.identity; },
    inspect: async caller => { environment.inspections.push(caller); return environment.page; },
  });
  environment.block = provided => environment.gate.block(exec, blockedPage, provided);
  return environment;
}

const choose = label => call => ({ answers: [{ id: call.arguments.questions[0].id, selected: [label], custom: '' }] });
const complete = choose('Completed in the original tab; check again');
const abandon = choose('Abandon this blocked page');

{
  const prefix = 'academic-native';
  for (const batch of [false, true]) {
    test(`${prefix} human confirmation retains caller admission and only resumes a verified tab (${batch ? 'batch' : 'legacy'})`, async () => {
      const environment = harness({ responses: [complete], batch, identity: { sessionId: 'session-one', tabId: 'tab-one', prefix, url: PAGE_URL } });
      const result = await environment.block();
      assert.equal(result.status, 'resumed');
      assert.equal(result.humanRequired, false);
      assert.equal(environment.gate.pending(environment.exec), null);
      assert.equal(environment.calls.length, 1);
      const request = environment.calls[0].request;
      assert.strictEqual(request.agent, environment.exec.agent);
      assert.strictEqual(request.signal, environment.exec.signal);
      if (batch) assert.strictEqual(request.toolSet, environment.exec.toolSet);
      else {
        assert.equal(request.rootCallId, environment.exec.rootCallId);
        assert.strictEqual(request.parent, environment.exec.token);
      }
      assert.equal(environment.inspections.length, 1);
      assert.equal(environment.identityReads.length, 4);
    });
  }
}

for (const outcome of ['skipped', 'cancelled', 'unavailable', 'pending', 'unknown']) {
  test(`human question ${outcome} remains blocked without fallback or reads`, async () => {
    const environment = harness({ responses: [{ status: outcome }] });
    const result = await environment.block();
    assert.equal(result.status, 'human-required');
    assert.equal(result.gate.state, 'blocked');
    assert.equal(environment.calls.length, 1);
    assert.equal(environment.inspections.length, 0);
    const readCount = environment.identityReads.length;
    assert.equal((await environment.block()).status, 'human-required');
    assert.ok(environment.gate.pending(environment.exec));
    assert.equal(environment.calls.length, 1);
    assert.equal(environment.identityReads.length, readCount);
  });
}

test('a registered human tool denial never retries or falls back to another name', async () => {
  const environment = harness({ responses: [() => { throw new Error('policy denied'); }] });
  assert.equal((await environment.block()).status, 'human-required');
  assert.deepEqual(environment.calls.map(call => call.name), ['ask_user_question']);
  assert.equal(environment.inspections.length, 0);
});

test('task gates do not affect another task or accept its completion', async () => {
  const environment = harness({ responses: [{ status: 'skipped' }, complete] });
  await environment.block();
  const other = { ...environment.exec, agent: { id: 'task-two' } };
  assert.equal(environment.gate.pending(other), null);
  assert.equal((await environment.gate.resume(other)).status, 'no-pending-gate');
  assert.ok(environment.gate.pending(environment.exec));
  assert.equal(environment.calls.length, 1);
  assert.equal((await environment.gate.resume(environment.exec)).status, 'resumed');
  assert.equal(environment.calls.length, 2);
});

test('ask_user_question accepts only the exact returned question and explicit choice', async () => {
  const environment = harness({ names: ['ask_user_question'], responses: [complete] });
  assert.equal((await environment.block()).status, 'resumed');
  const question = environment.calls[0].arguments.questions[0];
  assert.match(question.id, /^academic-human-[0-9a-f-]{36}$/u);
  assert.equal(question.multi_select, false);
  assert.equal(question.options.some(option => /abandon/iu.test(option.label)), false);
});

test('skipped, pending, custom, wrong-id and conflicting answers never grant continuation', async () => {
  const invalid = [
    call => ({ answers: [{ id: call.arguments.questions[0].id, selected: [] }] }),
    call => ({ answers: [{ id: call.arguments.questions[0].id, selected: [], custom: 'done' }] }),
    call => ({ pending: true, ...complete(call) }),
    call => ({ status: 'skipped', ...complete(call) }),
    call => ({ cancelled: true, ...complete(call) }),
    call => ({ unavailable: true, ...complete(call) }),
    () => ({ answers: [{ id: 'different-question', selected: ['Completed in the original tab; check again'] }] }),
    call => ({ answers: [{ id: call.arguments.questions[0].id, selected: ['Completed in the original tab; check again'], custom: 'but no' }] }),
    call => ({ answers: [{ id: call.arguments.questions[0].id, selected: ['Completed in the original tab; check again', 'Keep blocked; handle later'] }] }),
  ];
  for (const response of invalid) {
    const environment = harness({ names: ['ask_user_question'], responses: [response] });
    assert.equal((await environment.block()).status, 'human-required');
    assert.equal(environment.inspections.length, 0);
  }
});

test('a native completion carrying an explicit remaining challenge is not accepted', async () => {
  for (const response of [{ status: 'done', challenge: { blocked: true } }, { status: 'done', page: { challenge: { blocked: true } } }, { status: 'done', unavailable: true }]) {
    const environment = harness({ responses: [response] });
    assert.equal((await environment.block()).status, 'human-required');
    assert.equal(environment.inspections.length, 0);
  }
});

test('abandonment needs the enabled setting and a distinct current human selection', async () => {
  const disallowed = harness({ names: ['ask_user_question'], responses: [abandon] });
  assert.equal((await disallowed.block()).status, 'human-required');
  const allowed = harness({ names: ['ask_user_question'], responses: [abandon], configuration: { allowSkipBlockedPage: true } });
  const result = await allowed.block();
  assert.equal(result.status, 'abandoned');
  assert.equal(result.gate.reason, 'explicit-human-abandonment');
  assert.equal(allowed.inspections.length, 0);
  assert.deepEqual(allowed.calls.map(call => call.name), ['ask_user_question']);
  assert.equal(allowed.gate.pending(allowed.exec), null);
  const withdrawn = harness({ names: ['ask_user_question'], responses: [(call, environment) => { environment.configuration.allowSkipBlockedPage = false; return abandon(call); }], configuration: { allowSkipBlockedPage: true } });
  assert.equal((await withdrawn.block()).status, 'human-required');
});

test('initial detection asks a human and an explicit resume can offer opt-in abandonment', async () => {
  const environment = harness({ responses: [{ status: 'skipped' }, abandon], configuration: { allowSkipBlockedPage: true } });
  assert.equal((await environment.block()).status, 'human-required');
  assert.deepEqual(environment.calls.map(call => call.name), ['ask_user_question']);
  assert.equal((await environment.gate.resume(environment.exec)).status, 'abandoned');
  assert.deepEqual(environment.calls.map(call => call.name), ['ask_user_question', 'ask_user_question']);
});

test('task or plugin disposal cannot turn a previously blocked caller into clear access', async () => {
  for (const dispose of ['disposeTask', 'disposePlugin']) {
    const environment = harness({ responses: [{ status: 'skipped' }] });
    await environment.block();
    environment[dispose]();
    assert.equal(environment.gate.status(environment.exec).reason, 'task-disposed');
    assert.equal((await environment.gate.resume(environment.exec)).status, 'human-required');
    assert.equal(environment.calls.length, 1);
  }
});

test('unknown original identity cannot be upgraded later but permits explicit human abandonment', async () => {
  const environment = harness({ names: ['ask_user_question'], responses: [complete, complete, abandon], configuration: { allowSkipBlockedPage: true } });
  assert.equal((await environment.block(null)).status, 'human-required');
  assert.equal(environment.gate.status(environment.exec).canResume, false);
  assert.equal((await environment.gate.resume(environment.exec)).status, 'human-required');
  assert.equal(environment.inspections.length, 0);
  assert.equal(environment.identityReads.length, 0);
  assert.equal((await environment.gate.resume(environment.exec)).status, 'abandoned');
});

test('a changed tab or browser family with the same URL cannot clear the gate', async () => {
  for (const changes of [{ tabId: 'other-tab' }, { sessionId: 'other-session' }, { prefix: 'unsupported' }]) {
    const environment = harness({ responses: [(call, context) => { Object.assign(context.identity, changes); return complete(call); }] });
    assert.equal((await environment.block()).status, 'human-required');
    assert.equal(environment.gate.status(environment.exec).reason, 'tab-changed');
    assert.equal(environment.inspections.length, 0);
  }
});

test('a changed tab before resume is not handed to the human or reloaded', async () => {
  const environment = harness({ responses: [{ status: 'skipped' }] });
  await environment.block();
  environment.identity.tabId = 'another-tab';
  assert.equal((await environment.gate.resume(environment.exec)).status, 'human-required');
  assert.equal(environment.calls.length, 1);
  assert.equal(environment.inspections.length, 0);
});

test('same-tab human navigation is accepted only with a ready complete reinspection', async () => {
  const environment = harness({ responses: [(call, context) => { context.identity.url = `${PAGE_URL}/full`; context.page.url = context.identity.url; return complete(call); }] });
  assert.equal((await environment.block()).status, 'resumed');
  for (const page of [{ kind: 'challenge' }, { kind: 'login' }, { readyState: 'loading' }, { readyState: 'interactive' }, { url: 'https://unrelated.example/page' }]) {
    const blocked = harness({ responses: [complete] });
    Object.assign(blocked.page, page);
    assert.equal((await blocked.block()).status, 'human-required');
    assert.ok(blocked.gate.pending(blocked.exec));
  }
});

test('unregistered human tools and missing task identity fail closed', async () => {
  const unavailable = harness({ names: [] });
  assert.equal((await unavailable.block()).status, 'human-required');
  assert.equal(unavailable.calls.length, 0);
  const missing = harness();
  missing.exec.agent = {};
  assert.equal((await missing.block()).status, 'human-required');
  assert.equal(missing.identityReads.length, 0);
  assert.equal(missing.calls.length, 0);
});

test('cancellation during a human wait retains the gate and caller cancellation', async () => {
  const reason = new Error('cancelled by caller');
  const environment = harness({ responses: [(_call, context) => { context.controller.abort(reason); return { status: 'done' }; }] });
  await assert.rejects(environment.block(), error => error === reason);
  assert.ok(environment.gate.pending(environment.exec));
  assert.equal(environment.inspections.length, 0);
});

test('overlapping block and resume calls never duplicate a human request', async () => {
  let release;
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const response = new Promise(resolve => { release = resolve; });
  const environment = harness({ responses: [() => { entered(); return response; }] });
  const first = environment.block();
  await started;
  assert.equal((await environment.block()).status, 'human-required');
  assert.equal((await environment.gate.resume(environment.exec)).status, 'human-required');
  assert.equal(environment.calls.length, 1);
  release({ status: 'skipped' });
  await first;
});

test('a concurrent resume cannot ask before the original tab identity is captured', async () => {
  let release;
  const identity = new Promise(resolve => { release = resolve; });
  const environment = harness({ names: ['ask_user_question'], responses: [complete] });
  environment.identifyOverride = () => identity;
  const original = environment.block();
  assert.equal((await environment.gate.resume(environment.exec)).status, 'human-required');
  assert.equal(environment.calls.length, 0);
  release(environment.identity);
  assert.equal((await original).status, 'resumed');
  assert.equal(environment.calls.length, 1);
});

test('a closed original tab permits only explicit opt-in abandonment', async () => {
  const environment = harness({ responses: [{ status: 'skipped' }, abandon], configuration: { allowSkipBlockedPage: true } });
  await environment.block();
  environment.identity = null;
  assert.equal((await environment.gate.resume(environment.exec)).status, 'abandoned');
  const options = environment.calls[1].arguments.questions[0].options;
  assert.equal(options.some(option => /completed/iu.test(option.label)), false);
  assert.equal(environment.inspections.length, 0);
});

test('human prompt choices follow all supported locales without recommending abandonment', async () => {
  for (const [language, label] of [['zh-CN', '放弃此受阻页面'], ['zh-TW', '放棄此受阻頁面'], ['en-US', 'Abandon this blocked page']]) {
    const environment = harness({ names: ['ask_user_question'], responses: [choose(label)], configuration: { language, allowSkipBlockedPage: true } });
    assert.equal((await environment.block()).status, 'abandoned');
    const labels = environment.calls[0].arguments.questions[0].options.map(option => option.label);
    assert.equal(labels.at(-1), label);
    assert.doesNotMatch(labels.join(' '), /recommended|推荐|推薦/iu);
  }
});
