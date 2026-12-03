import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callRegistered } from '../src/dispatch.js';

function fixture(result, method = 'setExecutor') {
  const abort = new AbortController();
  const exec = { agent: { id: 'test-task' }, callId: 'outer', token: Symbol(), rootCallId: 'root', toolSet: {}, signal: abort.signal };
  const contexts = [], requests = [];
  let ended = 0;
  exec.deferContext = value => contexts.push(value);
  exec.concludeTurn = () => { ended++; };
  const ctx = { tools: {
    [method]() { throw new Error('must never change executor'); },
    get(name, agent, toolSet) { return name === 'ask_user_question' && agent === exec.agent && toolSet === exec.toolSet ? {} : undefined; },
    async execute(request) { requests.push(request); return result(request.calls[0].id); },
  } };
  const invoke = () => callRegistered(ctx, exec, 'ask_user_question', { sample: true });
  return { ctx, exec, requests, contexts, abort, invoke, ended: () => ended };
}

for (const method of ['setExecutor', 'setRoot']) {
  test(`batch dispatch correlates a single ${method} result and preserves step admission`, async () => {
    const context = { role: 'user', content: [] };
    const sample = fixture(callId => ({ results: [{ callId, result: { isError: false, value: { checked: true } } }], concluded: true, additionalContexts: [context] }), method);
    assert.deepEqual(await sample.invoke(), { checked: true });
    const [request] = sample.requests;
    assert.strictEqual(request.agent, sample.exec.agent);
    assert.strictEqual(request.signal, sample.exec.signal);
    assert.strictEqual(request.toolSet, sample.exec.toolSet);
    assert.deepEqual(request.calls.map(({ type, name, arguments: raw }) => [type, name, JSON.parse(raw)]), [['tool-call', 'ask_user_question', { sample: true }]]);
    assert.deepEqual(sample.contexts, [context]);
    assert.equal(sample.ended(), 1);
    await assert.rejects(sample.invoke());
    assert.equal(sample.requests.length, 1);
  });
}

test('batch mismatch, cancellation, denial and missing admission never replay through another transport', async () => {
  for (const response of [() => ({}), () => ({ results: [{ callId: 'other', result: { value: 2 } }] }), callId => ({ results: [{ callId, result: { isError: true, content: [], error: { message: 'denied' } } }] }), () => { throw Error('Tool batch execution failed'); }]) {
    const sample = fixture(response);
    await assert.rejects(sample.invoke());
    assert.equal(sample.requests.length, 1);
  }
  const sample = fixture(() => { throw Error('unexpected'); });
  await assert.rejects(callRegistered(sample.ctx, sample.exec, 'not-admitted', {}), /unavailable/);
  sample.abort.abort();
  await assert.rejects(sample.invoke());
  assert.equal(sample.requests.length, 0);
});
