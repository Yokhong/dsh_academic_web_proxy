import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeCurrentTab, dispatch, humanAnswer } from '../src/task-browser.js';
import { createHandoff } from '../src/handoff.js';
import { registerAcademicTools } from '../src/tools.js';
import { INSPECT_PAGE_SCRIPT, DOWNLOAD_CANDIDATES_SCRIPT } from '../src/page-scripts.js';
import { DEFAULT_SETTINGS } from '../src/settings.js';
import { openContract } from './fixtures/window.js';

const url = 'https://www.nature.com/articles/example-article';
const page = { url, kind: 'ready', title: 'An illustrative paper on numerical integration', readyState: 'complete' };
const identity = { prefix: 'dsh_browser_', sessionId: 'example-session', tabId: 'example-tab', url };
const encodeTab = (owner, session = identity.sessionId, tab = identity.tabId) => 'dsh-tab:v1:' + encodeURIComponent(JSON.stringify([owner, session, tab]));
const tabs = (id, value = url) => ({ tabs: [{ id, url: value, active: true }] });
const caller = () => ({ callId: 'outer', agent: { id: 'example-task' }, signal: new AbortController().signal, toolSet: {} });

test('registered list_tabs alone proves the current scoped tab; bare browser IDs do not', () => {
  const owner = 'example-task', current = tabs(encodeTab(owner));
  assert.deepEqual(decodeCurrentTab(current, owner, identity.prefix, url), identity);
  for (const other of [tabs(encodeTab('other')), tabs('example-tab'), tabs(encodeTab(owner), url + '?other'), { tabs: [...current.tabs, ...current.tabs] }, tabs('dsh-tab:v1:garbage')]) assert.equal(decodeCurrentTab(other, owner, identity.prefix, url), null);
  assert.deepEqual(decodeCurrentTab({ ...tabs(identity.tabId), session: identity.sessionId }, owner, identity.prefix, url, true), identity);
});

test('a modern batch must correlate exactly one result; denial never dispatches twice', async () => {
  for (const mode of ['mismatch', 'denied']) {
    const exec = caller(); let count = 0;
    const ctx = { tools: { setExecutor() {}, get: () => true, async execute(request) { count++; assert.equal(request.agent, exec.agent); assert.equal(request.signal, exec.signal); assert.equal(request.toolSet, exec.toolSet); return { results: [{ callId: mode === 'denied' ? request.calls[0].id : 'wrong', result: { isError: mode === 'denied', content: [{ type: 'text', text: 'denied' }] } }] }; } } };
    await assert.rejects(dispatch(ctx, exec, 'dsh_browser_list_tabs', {})); assert.equal(count, 1);
  }
});

test('handoff requires an actual human response and a clear original tab', async () => {
  const exec = caller(); let response = 'pending', activeTab = identity, kind = 'challenge', inspections = 0, answers = 0;
  const gate = createHandoff({ identify: async () => activeTab, inspect: async () => { inspections++; return { ...page, kind }; }, answer: async () => { answers++; return response; }, options: () => ({ allowSkipBlockedPage: false }) });
  await gate.block(exec, { ...page, kind }); assert.equal(inspections, 0);
  assert.equal((await gate.resume(exec)).humanRequired, true); assert.equal(inspections, 0);
  response = 'done'; activeTab = { ...identity, tabId: 'different-tab' }; assert.equal((await gate.resume(exec)).humanRequired, true); assert.equal(answers, 1);
  activeTab = identity; assert.equal((await gate.resume(exec)).humanRequired, true);
  kind = 'ready'; assert.equal((await gate.resume(exec)).status, 'resumed'); assert.equal(gate.pending(exec), null);
});

test('only an explicit opt-in abandonment ends one item without granting access', async () => {
  const exec = caller(); let allow = false;
  const gate = createHandoff({ identify: async () => identity, inspect: () => assert.fail('abandon must not touch the page'), answer: async () => 'abandon', options: () => ({ allowSkipBlockedPage: allow }) });
  await gate.block(exec, { ...page, kind: 'login' }); assert.equal((await gate.resume(exec)).humanRequired, true); allow = true;
  assert.deepEqual(await gate.resume(exec), { status: 'abandoned', humanRequired: false, accessGranted: false, saved: false });
});

test('native cancellation and empty, expired or unrelated question answers never confirm', async () => {
  const exec = caller(); let report;
  const ctx = { tools: { get: name => ['dsh_browser_open', 'dsh_browser_execute', 'dsh_browser_click', 'dsh_browser_request_takeover', 'ask_user_question'].includes(name), async execute(request) { return { value: typeof report === 'function' ? report(request.arguments.questions[0].id) : report }; } } };
  for (report of [{ outcome: 'skipped' }, { outcome: 'done', expired: true }, { outcome: 'unavailable' }]) assert.equal(await humanAnswer(ctx, exec, { kind: 'challenge' }), 'pending');
  for (report of [{ answers: [] }, { answers: [{ id: 'wrong', selected: ['已在原标签页完成'] }] }, id => ({ answers: [{ id, selected: ['已在原标签页完成'], status: 'pending' }] })]) assert.equal(await humanAnswer(ctx, exec, { kind: 'login', allowAbandonment: true }), 'pending');
  report = id => ({ answers: [{ id, selected: ['已在原标签页完成'] }] }); assert.equal(await humanAnswer(ctx, exec, { kind: 'login', allowAbandonment: true }), 'done');
});

function browserFixture(overrides = {}) {
  const exec = caller(), config = { ...DEFAULT_SETTINGS }, tools = new Map(), state = { clicks: 0, opens: 0, scans: 0, observations: 0, paused: 0, id: encodeTab(exec.agent.id), ...overrides };
  const primary = { label: 'Download article PDF', selector: '#article', primary: true, score: 9, frame: null };
  const wireSession = 'dsh-session:v1:' + encodeURIComponent(JSON.stringify([exec.agent.id, identity.sessionId]));
  const service = { exists: key => key === wireSession && !state.dead, carrierNameForSession: key => key === undefined ? state.physical ?? 'builtin-electron' : key === wireSession ? state.sessionPhysical ?? state.physical ?? 'builtin-electron' : undefined };
  const ctx = { tools: { register(tool) { tools.set(tool.name, tool); }, setExecutor() {}, get: name => name === 'dsh_browser_open' ? openContract(!state.legacy) : name === 'ask_user_question' ? Boolean(state.reply) : ['dsh_browser_execute', 'dsh_browser_list_tabs', 'dsh_browser_click'].includes(name), async execute(request) {
    const call = request.calls[0], { script, target, questions, surface } = JSON.parse(call.arguments); let value, isError = false;
    if (call.name === 'dsh_browser_open') { assert.equal(surface,state.legacy ? undefined : 'builtin'); state.opens++; if (state.superseded) isError = true; else value = { opened: true, carrier: state.openHint }; }
    else if (call.name === 'dsh_browser_list_tabs') { state.tabReads = (state.tabReads ?? 0) + 1; if (state.noSession && !state.opens) throw new Error('dsh-builtin-browser: nothing is open in this task yet — call dsh_browser_open first. Reading tools never start a browser.'); if (state.tabDenied) throw new Error('tab listing denied'); value = tabs(state.id); }
    else if (call.name === 'ask_user_question') { assert.equal(state.paused, 0); state.cards = (state.cards ?? 0) + 1; value = await state.reply(questions[0]); }
    else if (call.name === 'dsh_browser_click') { assert.deepEqual(target, { by: 'css', value: '#article' }); assert.equal(state.paused, state.explicit ? 0 : 1); state.clicks++; if (state.clickError) throw new Error('click unconfirmed'); value = state.wallOnClick ? { clicked: false, challenge: { blocked: true }, url } : { clicked: true }; }
    else if (call.name === 'dsh_browser_execute') {
      let datum;
      if (script === INSPECT_PAGE_SCRIPT) datum = { ...page, kind: state.wall ? 'challenge' : 'ready', ...state.inspections?.shift() };
      else if (script === DOWNLOAD_CANDIDATES_SCRIPT) { state.scans++; if (state.changeAfterScan) state.sessionPhysical = state.changeAfterScan; datum = { url, candidates: state.candidates ?? [primary], truncated: false }; }
      else if (script === 'location.href') datum = url;
      else if (script.includes('extractPaperMetadata')) datum = { title: page.title, doi: '10.1234/example', articleEvidence: true, pageUrl: url };
      else assert.fail('unexpected browser action');
      value = { ok: true, value: typeof datum === 'string' ? datum : JSON.stringify(datum) };
    } else assert.fail('unexpected tool');
    return { results: [{ callId: call.id, result: { value, isError, content: isError ? [{ type: 'text', text: 'browser: navigation document was superseded' }] : [] } }] };
  } } };
  registerAcademicTools(ctx, { getBrowser: () => state.legacy || state.noMetadata ? undefined : service, settings: () => config, monitor: { tick: async () => {}, status: () => ({ mode: 'tools-only' }) }, defineTool: definition => definition, pauseRenamer: async () => { state.paused++; return () => state.paused--; }, prepareSave: async () => ({ ready: true, async collect() { state.observations++; return state.receipt ?? { saved: false, reason: 'not-observed' }; }, async recheck() { state.rechecks = (state.rechecks ?? 0) + 1; return state.late; } }) });
  return { config, state, run: (name, args = {}, callerExec = exec) => tools.get('academic_proxy_' + name).execute(args, { ...callerExec }) };
}

test('superseded navigation is inspected, not replayed, and only a real receipt yields saved', async () => {
  const fixture = browserFixture({ superseded: true, receipt: { saved: true, status: 'saved', relativePath: 'download_reference/paper.pdf', bytes: 512, sha256: 'a'.repeat(64) } });
  const result = await fixture.run('open', { url }); assert.equal(result.saved, true); assert.equal(fixture.state.opens, 1); assert.equal(fixture.state.clicks, 1); assert.equal(fixture.state.paused, 0);
  assert.equal((await fixture.run('download', { selector: '#article' })).reason, 'already-attempted'); assert.equal(fixture.state.clicks, 1);
});
test('viewer alone, missing task provenance and ambiguous controls cannot report save', async () => {
  const viewer = browserFixture(); const output = await viewer.run('download'); assert.equal(output.clicked, true); assert.equal(output.saved, false);
  const wrong = browserFixture({ id: encodeTab('other') }); assert.equal((await wrong.run('download')).reason, 'task-window-unverified'); assert.equal(wrong.state.clicks, 0);
  const ambiguous = browserFixture({ candidates: ['#one', '#two'].map(selector => ({ selector, primary: true })) }); assert.equal((await ambiguous.run('download')).reason, 'primary-control-not-unique'); assert.equal(ambiguous.state.clicks, 0);
});
test('browse-only and a disabled default never click; first wall holds every entry', async () => {
  const fixture = browserFixture(); await fixture.run('open', { url, autoDownload: false }); fixture.config.autoDownloadEnabled = false; await fixture.run('open', { url, autoDownload: true }); assert.equal(fixture.state.clicks, 0);
  fixture.state.wall = true; assert.equal((await fixture.run('check')).humanRequired, true); fixture.state.wall = false; const initial = fixture.state.opens;
  assert.equal((await fixture.run('open', { url })).humanRequired, true); assert.equal((await fixture.run('download')).humanRequired, true); assert.equal(fixture.state.opens, initial);
});
test('challenge in a click result takes priority over the click flag and suspends collection', async () => {
  const fixture = browserFixture({ wallOnClick: true }); const outcome = await fixture.run('download'); assert.equal(outcome.humanRequired, true); assert.equal(outcome.saved, false); assert.equal(fixture.state.clicks, 1); assert.equal(fixture.state.observations, 0);
});

test('a loading article can settle in the same tab without a second navigation; a wall stops the wait', async () => {
  const ready = browserFixture({ inspections: [{ readyState: 'loading' }, { readyState: 'complete' }] });
  assert.equal((await ready.run('open', { url })).clicked, true); assert.equal(ready.state.opens, 1); assert.equal(ready.state.clicks, 1);
  const blocked = browserFixture({ inspections: [{ readyState: 'loading' }, { kind: 'challenge' }] });
  assert.equal((await blocked.run('open', { url })).humanRequired, true); assert.equal(blocked.state.opens, 1); assert.equal(blocked.state.clicks, 0);
});

const savedFile = { status: 'saved', saved: true, relativePath: 'download_reference/article.pdf', bytes: 904, sha256: 'b'.repeat(64) };
const choice = (card, index) => ({ answers: [{ id: card.id, selected: [card.options[index].label] }] });
test('each window policy produces a lossless JSON status without starting a browser', async () => {
  for (const [options, reason] of [
    [{physical: 'builtin-electron'}, null], [{physical: 'edge'}, null], [{physical: 'chrome'}, null],
    [{physical: 'desktop-sidebar'}, 'sidebar-unsupported'], [{legacy: true}, 'legacy-carrier-unverified'],
    [{noMetadata: true}, 'carrier-proof-unavailable'],
  ]) {
    const fixture = browserFixture(options);
    const value = await fixture.run('status');
    assert.deepEqual(JSON.parse(JSON.stringify(value)), value);
    assert.equal(value.windowPolicy.reason, reason);
    assert.equal(fixture.state.opens + fixture.state.scans + fixture.state.clicks, 0);
  }
});
for (const [physical, logical] of [['builtin-electron','electron'],['edge','edge'],['chrome','chrome']]) {
  test(`physical ${logical}: explicit builtin routing, owned session and actual receipt contract`, async () => {
    const fixture = browserFixture({physical, noSession:true, receipt:savedFile, openHint:'bundled'});
    assert.equal((await fixture.run('status')).windowPolicy.selectedCarrier, logical);
    assert.equal(fixture.state.tabReads, undefined);
    const result = await fixture.run('open',{url}); assert.equal(result.window,logical); assert.equal(result.saved,true);
    assert.equal(fixture.state.opens,1); assert.equal(fixture.state.clicks,1); assert.ok(fixture.state.tabReads > 2);
  });
}
test('sidebar, unproven physical IDs and absent metadata exclude navigation, browsing and every download entry', async () => {
  for (const options of [{physical:'desktop-sidebar'},{physical:'electron'},{physical:'extension-browser'},{physical:'launched-plugin-profile'},{noMetadata:true},{dead:true},{sessionPhysical:'desktop-sidebar'}]) {
    const fixture = browserFixture(options);
    for (const [tool,args] of [['open',{url}],['open',{url,autoDownload:false}],['check',{}],['download',{inspectOnly:true}],['download',{selector:'#article'}]]) assert.equal((await fixture.run(tool,args)).status,'window-unavailable');
    assert.equal(fixture.state.opens+fixture.state.scans+fixture.state.clicks,0);
  }
});
test('denied discovery, changed carrier and a manual-only open never redirect to a second window', async () => {
  const denied=browserFixture({tabDenied:true}); await assert.rejects(denied.run('open',{url}),/tab listing denied/); assert.equal(denied.state.opens,0);
  const swapped=browserFixture({changeAfterScan:'desktop-sidebar'}); assert.equal((await swapped.run('download')).saved,false); assert.equal(swapped.state.clicks,0);
  for (const openHint of ['web-panel-manual','launched-user-profile']) { const fixture=browserFixture({openHint});assert.equal((await fixture.run('open',{url})).status,'window-unavailable');assert.equal((await fixture.run('download')).status,'window-unavailable');assert.equal((await fixture.run('open',{url})).status,'window-unavailable');assert.equal(fixture.state.opens,1);assert.equal(fixture.state.scans+fixture.state.clicks,0); }
});
test('legacy two-argument browser can still browse and check; unsupported fields and unverified PDF clicks are never sent', async () => {
  const fixture=browserFixture({legacy:true});assert.equal((await fixture.run('status')).windowPolicy.mode,'legacy-browse-only');
  assert.equal((await fixture.run('open',{url})).opened,false);assert.equal((await fixture.run('open',{url,autoDownload:false})).opened,true);
  assert.equal((await fixture.run('check')).page.url,url);for (const args of [{},{inspectOnly:true},{selector:'#article'}]) assert.equal((await fixture.run('download',args)).reason,'legacy-carrier-unverified');assert.equal(fixture.state.opens,1);assert.equal(fixture.state.clicks,0);
});
test('while the actual save question is outstanding no second paper, click or duplicate card is admitted', async () => {
  const entered = Promise.withResolvers(), decision = Promise.withResolvers();
  const fixture = browserFixture({ reply: card => { entered.resolve(card); return decision.promise; } });
  const operation = fixture.run('download', { selector: '#article' }); const card = await entered.promise;
  assert.match(card.question, /download_reference/u); assert.equal(card.multi_select, false);
  for (const [name, args] of [['open', { url: url + '-two' }], ['download', { inspectOnly: true }], ['check', { resume: true }]]) assert.equal((await fixture.run(name, args)).status, 'awaiting-manual-save');
  assert.equal((await fixture.run('check', {resume: true}, caller())).reason, 'task-owner-unverified');
  assert.equal((await fixture.run('status')).saveConfirmation, 'awaiting-manual-save');
  assert.equal(fixture.state.cards, 1); assert.equal(fixture.state.clicks, 1); assert.equal(fixture.state.opens, 0);
  fixture.state.late = savedFile; decision.resolve(choice(card, 0)); const result = await operation;
  assert.equal(result.method, 'human-confirmed-file'); assert.equal(result.sha256, savedFile.sha256); assert.equal(fixture.state.rechecks, 1);
  assert.equal((await fixture.run('status')).saveConfirmation, 'idle'); assert.equal((await fixture.run('download')).reason, 'already-attempted'); assert.equal(fixture.state.clicks, 1);
});
test('unanswered, skipped, expired, custom, wrong-ID and later replies keep the item on hold', async () => {
  const fixture = browserFixture({ reply: () => ({answers: []}) });
  assert.equal((await fixture.run('download')).status, 'awaiting-manual-save');
  for (const reply of [card => ({...choice(card, 0), expired: true}), card => ({answers:[{...choice(card, 0).answers[0], status:'skipped'}]}), card => ({ answers: [{id: card.id, selected: [], custom: 'OK'}] }), card => ({ answers: [{id: 'different', selected: [card.options[0].label]}] }), card => choice(card, 1), () => { throw new Error('provider unavailable'); }]) {
    fixture.state.reply = reply; assert.equal((await fixture.run('check', {resume: true})).status, 'awaiting-manual-save');
  }
  assert.equal(fixture.state.rechecks, undefined); assert.equal(fixture.state.clicks, 1);
  fixture.state.reply = card => choice(card, 2); const ended = await fixture.run('check', {resume: true});
  assert.deepEqual(ended, {status:'save-abandoned', saved:false, humanRequired:false}); assert.equal((await fixture.run('status')).saveConfirmation,'idle');
});
test('human confirmation cannot certify a missing, malformed or unrelated-file receipt', async () => {
  const fixture = browserFixture({reply: card => choice(card, 0)});
  for (const [index, late] of [undefined, {saved:true}, {...savedFile, relativePath:'different/article.pdf'}, {...savedFile, relativePath:'download_reference/../article.pdf'}, {...savedFile, sha256:'invalid'}].entries()) {
    fixture.state.late = late; const result = index ? await fixture.run('check',{resume:true}) : await fixture.run('download');
    assert.equal(result.status, 'awaiting-manual-save'); assert.equal(result.reason,'manual-file-not-verified'); assert.equal(result.saved,false);
  }
  fixture.state.late = savedFile; assert.equal((await fixture.run('check',{resume:true})).method,'human-confirmed-file'); assert.equal(fixture.state.clicks,1);
});
test('language-specific verification messages keep the item paused, with no raw local diagnostics or new clicks', async () => {
  for (const [language, hint] of [['zh-CN',/无法从元数据/],['zh-TW',/無法從中繼資料/],['en-US',/first page/]]) {
    const fixture = browserFixture({reply:card=>choice(card,0),late:{saved:false, reason:'paper-identity-missing', path:'private-placeholder'}});
    fixture.config.language=language;
    const result=await fixture.run('download');
    assert.equal(result.status,'awaiting-manual-save'); assert.equal(result.reason,'paper-identity-missing');
    assert.match(result.message,hint); assert.doesNotMatch(JSON.stringify(result),/private-placeholder/);
    assert.equal((await fixture.run('download')).saved,false); assert.equal(fixture.state.clicks,1);
  }
});
test('auto-save needs no card; an unavailable card, uncertain click or later choice is not success', async () => {
  const direct = browserFixture({ receipt: savedFile, reply: () => assert.fail('unexpected question') }); assert.equal((await direct.run('download')).saved, true); assert.equal(direct.state.cards, undefined);
  const missing = browserFixture(); const manual = await missing.run('download'); assert.equal(manual.humanRequired,true); assert.match(manual.message,/确认卡/u); assert.equal(missing.state.clicks, 1);
  for (const language of ['zh-CN', 'zh-TW', 'en-US']) {
    let shown; const uncertain = browserFixture({ clickError:true, reply: card => { shown=card; return choice(card,1); } }); uncertain.config.language=language;
    const result = await uncertain.run('download'); assert.equal(result.status,'awaiting-manual-save'); assert.equal(result.clicked,false); assert.equal(result.reason,'click-unconfirmed');
    assert.ok(shown.header && shown.question.includes('download_reference') && shown.options.length === 3); assert.equal(uncertain.state.clicks,1);
  }
});
