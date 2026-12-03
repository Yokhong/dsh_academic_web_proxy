import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { academicPageAction } from '../browser-kit/page-agent.js';
import { parsePairCode, publicPageUrl, validCommand, createPairClient } from '../browser-kit/client.js';
import { browserTargetFromBrands, createTabExecutor, installActionController, mountController } from '../browser-kit/popup.js';

const PAGE = 'https://publisher.example/article/123';
const SECRET = 'A'.repeat(43);
const TICKET = 'B'.repeat(43);
const CODE = `AP1:41234:${SECRET}`;
const plain = value => JSON.parse(JSON.stringify(value));

function element({ id = '', tag = 'DIV', text = '', attributes = {}, parent = null, style = {}, hidden = false, rect = {} } = {}) {
  const node = { id, tagName: tag, nodeType: 1, textContent: text, innerText: text, parentElement: parent, children: [], style, hidden, isContentEditable: false };
  node.getAttribute = name => { if (name === 'value') throw new Error('form value forbidden'); return attributes[name] ?? null; };
  node.getBoundingClientRect = () => ({ left: 10, top: 10, width: 100, height: 20, right: 110, bottom: 30, ...rect });
  node.contains = other => node === other || node.children.some(child => child.contains(other));
  node.click = () => { node.clicked = (node.clicked || 0) + 1; };
  parent?.children.push(node);
  for (const key of ['value', 'href', 'outerHTML', 'innerHTML']) Object.defineProperty(node, key, { get() { throw new Error(`${key} property forbidden`); } });
  return node;
}

function pageFixture({ url = PAGE, title = 'A synthetic paper about safe research', text = '', article = element({ id: 'article', tag: 'ARTICLE' }), headings = [], widgets = [], passwords = [], loginControls = [], anchors = [], metas = [], scripts = [], frames = [], base = null, readyState = 'complete', visibilityState = 'visible', covered = false } = {}) {
  const navigations = [];
  const document = {
    title, body: { innerText: text }, readyState, visibilityState,
    querySelector(selector) { if (selector.startsWith('base[')) return base; return article; },
    querySelectorAll(selector) {
      if (selector === 'h1,h2,[role="heading"]') return headings;
      if (selector.startsWith('#challenge-running')) return widgets;
      if (selector.startsWith('input[type="password"]')) return passwords;
      if (selector.startsWith('form input')) return loginControls;
      if (selector === 'a') return anchors;
      if (selector === 'meta') return metas;
      if (selector === 'script[type="application/ld+json"]') return scripts;
      if (selector === 'iframe,frame') return frames;
      if (selector.startsWith('#')) return anchors.filter(node => `#${node.id}` === selector);
      throw new Error(`unexpected selector ${selector}`);
    },
    elementFromPoint(horizontal, vertical) {
      if (covered) return element();
      return anchors.find(node => { const bounds = node.getBoundingClientRect(); return horizontal >= bounds.left && horizontal <= bounds.right && vertical >= bounds.top && vertical <= bounds.bottom; }) || null;
    }
  };
  Object.defineProperty(document, 'cookie', { get() { throw new Error('cookies forbidden'); }, set() { throw new Error('cookies forbidden'); } });
  const location = { href: url, assign(value) { navigations.push(value); } };
  return {
    document, location, navigations,
    run(op, args = {}) {
      return plain(runInNewContext(`(${academicPageAction.toString()})(operation, input)`, { operation: op, input: args, document, location, URL, CSS: { escape: value => value }, innerWidth: 1200, innerHeight: 10000, getComputedStyle: node => ({ display: 'block', visibility: 'visible', opacity: '1', ...node.style }), fetch() { throw new Error('network forbidden'); } }));
    }
  };
}

function paperLinks(count = 1) {
  const article = element({ tag: 'ARTICLE', id: 'article' });
  const header = element({ parent: article, attributes: { class: 'article-actions' } });
  const anchors = Array.from({ length: count }, (_, index) => element({ id: `pdf-${index}`, tag: 'A', text: 'Download article PDF', attributes: { href: `/pdf/paper-${index}.pdf` }, parent: header, rect: { top: 10 + index * 25, bottom: 30 + index * 25 } }));
  return { article, anchors };
}

test('MV3 permission surface is limited and the controller is separate from the target page', async () => {
  const manifest = JSON.parse(await readFile(new URL('../browser-kit/manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting']);
  assert.deepEqual(manifest.host_permissions, ['http://127.0.0.1/*']);
  assert.equal(manifest.background.type, 'module');
  assert.equal(manifest.background.service_worker, 'popup.js');
  assert.equal(manifest.action.default_popup, undefined);
  assert.equal(manifest.web_accessible_resources, undefined);
  assert.equal(manifest.externally_connectable, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.incognito, 'not_allowed');
  assert.match(manifest.content_security_policy.extension_pages, /connect-src http:\/\/127\.0\.0\.1:\*/u);
});

test('pair codes are exact loopback-only one-time capabilities', () => {
  assert.deepEqual(parsePairCode(CODE), { origin: 'http://127.0.0.1:41234', secret: SECRET });
  for (const code of ['', 'https://attacker.example/', `AP1:0:${SECRET}`, `AP1:65536:${SECRET}`, `AP1:041234:${SECRET}`, `AP1:1234:${SECRET}:extra`, `AP1:1234:${SECRET.slice(1)}`, `AP1:1234:${'a'.repeat(42)}+`]) assert.throws(() => parsePairCode(code), /invalid-pair-code/u);
});

test('browser selection requires an unambiguous explicit supported brand without a UA fallback', () => {
  const data = (...brands) => ({ brands: brands.map(brand => ({ brand, version: '130' })) });
  assert.equal(browserTargetFromBrands(data('Not_A Brand', 'Chromium', 'Microsoft Edge')), 'edge-existing');
  assert.equal(browserTargetFromBrands(data('Google Chrome', 'Chromium', 'Not(A:Brand')), 'chrome-existing');
  for (const value of [null, {}, { brands: [] }, data('Chromium', 'Not;A=Brand'), data('Opera', 'Chromium'), data('Brave', 'Chromium'), data('Microsoft Edge', 'Google Chrome'), data('Google Chrome', 'Google Chrome'), data('Google Chrome', 'Opera'), data('Unknown'), { brands: [{ version: '130' }] }]) assert.equal(browserTargetFromBrands(value), null);
});

test('public URL checks reject credentials, local networks, special schemes and local ports', () => {
  for (const url of ['file:///C:/paper.pdf', 'about:blank', 'chrome://settings/', 'https://reader:password@publisher.example/paper', 'http://127.0.0.1/paper', 'http://2130706433/paper', 'http://0x7f000001/paper', 'http://[::1]/paper', 'http://10.1.2.3/paper', 'https://printer.local/paper', 'https://localtest.me/paper', 'https://127.0.0.1.nip.io/paper', 'https://intranet/paper', 'https://publisher.example:8443/paper']) {
    assert.equal(publicPageUrl(url), null, url);
    assert.throws(() => pageFixture({ url }).run('inspect'), /page-action-refused/u);
  }
  assert.equal(publicPageUrl(PAGE).href, PAGE);
});

test('fixed action schema rejects arbitrary code and extra fields before reading page data', () => {
  for (const command of [{ op: 'execute', args: { script: 'document.cookie' } }, { op: '__proto__', args: {} }, { op: 'inspect', args: { script: 'document.cookie' } }, { op: 'open', args: {} }, { op: 'click', args: { selector: '#pdf' } }]) {
    assert.equal(validCommand({ id: 'test', ...command }), false);
    assert.throws(() => pageFixture().run(command.op, command.args), /page-action-refused/u);
  }
});

test('actual ScienceDirect and localized verification walls block all non-identity actions', () => {
  for (const title of ['Are you a robot?', 'Security verification', 'Security verification - ScienceDirect', '請稍候...', '人机验证', '安全驗證', 'Vérification de sécurité', 'Sicherheitsüberprüfung', 'Verificación de seguridad', 'セキュリティ確認', 'Access denied', '429 Too Many Requests']) {
    const fixture = pageFixture({ title });
    assert.equal(fixture.run('inspect').kind, 'challenge', title);
    for (const [op, args] of [['open', { url: 'https://publisher.example/article/next' }], ['metadata', { hostname: '' }], ['controls', {}], ['click', { selector: '#pdf-0', url: PAGE }]]) assert.equal(fixture.run(op, args).challenge.blocked, true);
    assert.deepEqual(fixture.navigations, []);
  }
});

test('actual instructions and visible widgets gate while article prose does not', () => {
  assert.equal(pageFixture({ article: null, text: 'Please complete the security check to continue' }).run('inspect').kind, 'challenge');
  assert.equal(pageFixture({ widgets: [element()] }).run('inspect').kind, 'challenge');
  const article = element({ tag: 'ARTICLE' });
  assert.equal(pageFixture({ article, title: 'Security verification: a study', text: 'Are you a robot? is an experimental prompt.', headings: [element({ tag: 'H2', text: 'Security verification', parent: article })] }).run('inspect').kind, 'ready');
  assert.equal(pageFixture({ widgets: [element({ parent: element({ hidden: true }) })] }).run('inspect').kind, 'ready');
});

test('password and OTP pages stop actions without inspecting any form value', () => {
  for (const input of [element({ tag: 'INPUT', attributes: { type: 'password' } }), element({ tag: 'INPUT', attributes: { autocomplete: 'one-time-code' } })]) assert.equal(pageFixture({ passwords: [input] }).run('inspect').kind, 'login');
  assert.equal(pageFixture({ article: null, title: 'Sign in', loginControls: [element({ tag: 'INPUT' })] }).run('inspect').kind, 'login');
});

test('open does not refresh identical URLs or cross origins and never escapes a wall', () => {
  const fixture = pageFixture();
  assert.deepEqual(fixture.run('open', { url: PAGE }), { opened: true, url: PAGE });
  const manual = fixture.run('open', { url: 'https://different.example/article' });
  assert.equal(manual.manual, true);
  assert.equal(manual.opened, undefined);
  assert.deepEqual(fixture.navigations, []);
  assert.deepEqual(fixture.run('open', { url: 'https://publisher.example/article/456' }), { opened: true, url: 'https://publisher.example/article/456' });
  assert.deepEqual(fixture.navigations, ['https://publisher.example/article/456']);
  assert.throws(() => pageFixture({ readyState: 'loading' }).run('open', { url: PAGE }), /page-action-refused/u);
  assert.equal(pageFixture({ title: 'Security verification' }).run('open', { url: PAGE }).opened, undefined);
});

test('a tab that becomes hidden refuses all page access including an identity recheck', () => {
  for (const op of ['inspect', 'identity', 'href', 'controls']) assert.throws(() => pageFixture({ visibilityState: 'hidden' }).run(op), /page-action-refused/u);
  const missing = pageFixture();
  delete missing.document.visibilityState;
  assert.throws(() => missing.run('inspect'), /page-action-refused/u);
});

test('identity and href inspect only the current location even on a verification wall', () => {
  const fixture = pageFixture({ title: 'Security verification' });
  fixture.document.querySelector = () => { throw new Error('wall DOM must not be inspected for identity'); };
  fixture.document.querySelectorAll = fixture.document.querySelector;
  assert.deepEqual(fixture.run('identity'), { url: PAGE });
  assert.equal(fixture.run('href'), PAGE);
});

test('only a unique visible main PDF is eligible and click rechecks the exact page', () => {
  const links = paperLinks();
  const fixture = pageFixture(links);
  const controls = fixture.run('controls');
  assert.equal(controls.automaticSelector, '#pdf-0');
  assert.equal(controls.candidates[0].primaryArticlePdf, true);
  assert.equal(controls.candidates[0].primaryArticleDocument, true);
  assert.equal('href' in controls.candidates[0], false);
  assert.deepEqual(fixture.run('click', { selector: '#pdf-0', url: PAGE }), { clicked: true, url: PAGE });
  assert.equal(links.anchors[0].clicked, 1);
  assert.equal(fixture.run('click', { selector: '#pdf-0', url: `${PAGE}?changed=1` }).clicked, false);
  assert.equal(fixture.run('click', { selector: 'body', url: PAGE }).clicked, false);
  assert.equal(links.anchors[0].clicked, 1);
});

test('ambiguous or truncated controls never authorize a click', () => {
  for (const count of [2, 31]) {
    const links = paperLinks(count);
    const fixture = pageFixture(links);
    const result = fixture.run('controls');
    assert.equal(result.automaticSelector, null);
    assert.equal(result.ambiguous, true);
    assert.equal(result.truncated, count > 30);
    assert.equal(fixture.run('click', { selector: '#pdf-0', url: PAGE }).clicked, false);
    assert.equal(links.anchors[0].clicked, undefined);
  }
});

test('only one main full-text document may substitute when there is no PDF', () => {
  const links = paperLinks();
  links.anchors[0] = element({ id: 'full', tag: 'A', text: 'Read full text', parent: links.article, attributes: { href: '/fulltext/123' } });
  const fixture = pageFixture(links);
  assert.equal(fixture.run('controls').automaticSelector, '#full');
  assert.equal(fixture.run('controls').candidates[0].primaryArticlePdf, false);
  assert.equal(fixture.run('click', { selector: '#full', url: PAGE }).clicked, true);
});

test('references, supplements, recommendations, figures and whole issues are excluded', () => {
  for (const context of ['references', 'recommended', 'supplementary-material', 'figures', 'whole-issue', 'article-card']) {
    const article = element({ id: 'article' });
    const parent = element({ parent: article, attributes: { class: context } });
    const link = element({ id: 'pdf', tag: 'A', parent, text: 'Download article PDF', attributes: { href: '/paper.pdf' } });
    assert.equal(pageFixture({ article, anchors: [link] }).run('controls').candidates.length, 0, context);
  }
});

test('forms, hidden, disabled, covered and offscreen links cannot be clicked', () => {
  const variants = [
    { parent: element({ tag: 'FORM', parent: element({ tag: 'ARTICLE' }) }) },
    { parent: element({ tag: 'ARTICLE' }), hidden: true },
    { parent: element({ tag: 'ARTICLE' }), attributes: { 'aria-disabled': 'true', href: '/paper.pdf' } },
    { parent: element({ tag: 'ARTICLE' }), rect: { left: -200, right: -100 } },
  ];
  for (const variant of variants) {
    const link = element({ id: 'pdf', tag: 'A', text: 'Download article PDF', attributes: { href: '/paper.pdf' }, ...variant });
    assert.equal(pageFixture({ anchors: [link] }).run('controls').candidates.length, 0);
  }
  assert.equal(pageFixture({ ...paperLinks(), covered: true }).run('controls').candidates.length, 0);
});

test('external, new-tab, executable, private and non-document targets stay manual', () => {
  for (const attributes of [{ href: 'https://other.example/paper.pdf' }, { href: '/paper.pdf', target: '_blank' }, { href: 'javascript:alert(1)' }, { href: 'file:///paper.pdf' }, { href: 'http://localhost/paper.pdf' }, { href: '/delete-account' }, { href: 'https://reader:secret@publisher.example/paper.pdf' }]) {
    const article = element({ tag: 'ARTICLE' });
    const link = element({ id: 'pdf', tag: 'A', text: 'Download article PDF', parent: article, attributes });
    assert.equal(pageFixture({ article, anchors: [link] }).run('controls').candidates.length, 0);
  }
  assert.equal(pageFixture({ ...paperLinks(), base: element({ attributes: { target: '_blank' } }) }).run('controls').candidates.length, 0);
  assert.equal(pageFixture({ ...paperLinks(), base: element({ attributes: { href: 'https://external.example/' } }) }).run('controls').candidates.length, 0);
  assert.equal(pageFixture({ ...paperLinks(), base: element({ attributes: { href: 'http://127.0.0.1/' } }) }).run('controls').candidates.length, 0);
});

test('metadata extracts bounded article identity without PDF URLs or cookies', () => {
  const metas = Object.entries({ citation_title: 'A synthetic academic paper title', citation_author: 'Sample Researcher', citation_publication_date: '2026-01-02', citation_journal_title: 'Example Journal', citation_doi: '10.1234/example.paper', citation_pdf_url: 'https://publisher.example/secret.pdf' }).map(([name, content]) => element({ tag: 'META', attributes: { name, content } }));
  const result = pageFixture({ metas }).run('metadata', { hostname: 'sciencedirect.com' });
  assert.deepEqual(result, { articleEvidence: true, title: 'A synthetic academic paper title', author: 'Sample Researcher', year: '2026', venue: 'Example Journal', platform: 'Elsevier', doi: '10.1234/example.paper', pageUrl: PAGE });
  assert.equal('pdfUrl' in result, false);
  assert.throws(() => pageFixture({ metas }).run('metadata', { hostname: 'publisher.example/path' }), /page-action-refused/u);
});

test('contradictory metadata and ordinary page titles never establish article evidence', () => {
  const metas = ['First synthetic article title', 'Second synthetic article title'].map(content => element({ attributes: { name: 'citation_title', content } }));
  assert.equal(pageFixture({ metas }).run('metadata', { hostname: '' }).articleEvidence, false);
  assert.equal(pageFixture().run('metadata', { hostname: '' }).articleEvidence, false);
  const scholarly = { '@type': 'ScholarlyArticle', url: PAGE, headline: 'An explicit scholarly record title', identifier: '10.1234/record' };
  assert.equal(pageFixture({ scripts: [element({ text: JSON.stringify(scholarly) })] }).run('metadata', { hostname: '' }).articleEvidence, true);
  assert.equal(pageFixture({ scripts: [element({ text: JSON.stringify({ ...scholarly, url: 'https://publisher.example/another' }) })] }).run('metadata', { hostname: '' }).articleEvidence, false);
});

test('an explicitly off-page JSON-LD identifier is not evidence for the current article', () => {
  const record = { '@type': 'ScholarlyArticle', headline: 'An explicit scholarly record title', identifier: '10.1234/record' };
  for (const id of ['https://publisher.example/another', 'https://doi.org/10.1234/record', '', 'not-an-absolute-url']) {
    const scripts = [element({ text: JSON.stringify({ ...record, '@id': id }) })];
    assert.equal(pageFixture({ scripts }).run('metadata', { hostname: '' }).articleEvidence, false);
  }
  const onPage = [element({ text: JSON.stringify({ ...record, '@id': PAGE + '#article' }) })];
  assert.equal(pageFixture({ scripts: onPage }).run('metadata', { hostname: '' }).articleEvidence, true);
  const alias = [element({ text: JSON.stringify({ ...record, '@id': 'https://doi.org/10.1234/record' }) })];
  const metas = [element({ attributes: { name: 'citation_title', content: record.headline } }), element({ attributes: { name: 'citation_doi', content: record.identifier } })];
  assert.equal(pageFixture({ scripts: alias, metas }).run('metadata', { hostname: '' }).articleEvidence, true);
});

function clientFixture(commands = []) {
  const requests = [];
  const timers = [];
  const executed = [];
  const states = [];
  const fixture = { requests, timers, executed, states };
  fixture.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, options, body });
    const path = new URL(url).pathname;
    const value = path === '/pair' ? { ticket: TICKET } : path === '/next' ? { command: commands.shift() ?? null } : { ok: true };
    return new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
  };
  fixture.options = {
    fetchImpl: (...args) => fixture.fetch(...args), execute: async (op, args) => { executed.push({ op, args }); return { kind: 'ready', url: PAGE, readyState: 'complete' }; },
    onState: state => states.push(state), schedule: (callback, delay) => { const timer = { callback, delay }; timers.push(timer); return timer; }, cancel: timer => { timer.cancelled = true; }
  };
  fixture.next = async () => { const timer = timers.shift(); if (timer && !timer.cancelled) await timer.callback(); };
  return fixture;
}

test('client pairs without cookies, redirects, referrers or persisted secrets', async () => {
  const fixture = clientFixture([{ id: 'cmd-1', op: 'inspect', args: {} }]);
  const client = createPairClient(fixture.options);
  await client.connect(CODE, 'chrome-existing');
  await fixture.next();
  assert.equal(fixture.executed.length, 1);
  assert.deepEqual(fixture.requests.map(request => new URL(request.url).pathname), ['/pair', '/next', '/result']);
  assert.deepEqual(fixture.requests[0].body, { secret: SECRET, target: 'chrome-existing' });
  assert.deepEqual(Object.keys(client.state()).sort(), ['reason', 'status', 'target']);
  assert.equal(JSON.stringify(fixture.states).includes(SECRET), false);
  assert.equal(JSON.stringify(fixture.states).includes(TICKET), false);
  for (const request of fixture.requests) {
    assert.equal(request.options.credentials, 'omit');
    assert.equal(request.options.redirect, 'error');
    assert.equal(request.options.referrerPolicy, 'no-referrer');
    assert.equal(request.options.cache, 'no-store');
    assert.deepEqual(Object.keys(request.options.headers), ['Content-Type']);
  }
  await client.disconnect();
  assert.equal(client.state().status, 'disconnected');
  assert.equal(fixture.requests.at(-1).options.keepalive, true);
});

test('duplicate and unknown commands stop the client without replaying actions', async () => {
  const command = { id: 'cmd-1', op: 'inspect', args: {} };
  for (const commands of [[command, command], [{ id: 'bad', op: 'script', args: { code: 'readCookies()' } }]]) {
    const fixture = clientFixture(commands);
    const client = createPairClient(fixture.options);
    await client.connect(CODE, 'edge-existing');
    await fixture.next();
    if (client.state().status === 'connected') await fixture.next();
    assert.equal(client.state().status, 'disconnected');
    assert.ok(fixture.executed.length <= 1);
    assert.equal(fixture.requests.filter(request => new URL(request.url).pathname === '/pair').length, 1);
  }
});

test('page-action failures are sanitized and never retried', async () => {
  const fixture = clientFixture([{ id: 'cmd-1', op: 'inspect', args: {} }]);
  fixture.options.execute = async () => { throw new Error('sensitive page details'); };
  const client = createPairClient(fixture.options);
  await client.connect(CODE, 'chrome-existing');
  await fixture.next();
  const result = fixture.requests.find(request => new URL(request.url).pathname === '/result').body;
  assert.equal(result.ok, false);
  assert.equal(result.value, 'page-action-refused');
  await client.disconnect();
});

test('disconnect during an in-flight action prevents submitting a stale result', async () => {
  const fixture = clientFixture([{ id: 'cmd-1', op: 'inspect', args: {} }]);
  let release;
  let started;
  const didStart = new Promise(resolve => { started = resolve; });
  fixture.options.execute = async () => { started(); return new Promise(resolve => { release = resolve; }); };
  const client = createPairClient(fixture.options);
  await client.connect(CODE, 'chrome-existing');
  const polling = fixture.next();
  await didStart;
  await client.disconnect();
  release({ kind: 'ready', url: PAGE });
  await polling;
  assert.equal(fixture.requests.some(request => new URL(request.url).pathname === '/result'), false);
});

test('a cancelled pairing revokes a ticket arriving late rather than reusing it', async () => {
  const fixture = clientFixture();
  const original = fixture.fetch;
  let finishPair;
  fixture.fetch = async (url, options) => new URL(url).pathname === '/pair' ? new Promise(resolve => { finishPair = resolve; }) : original(url, options);
  const client = createPairClient(fixture.options);
  const pairing = client.connect(CODE, 'chrome-existing');
  await client.disconnect();
  finishPair(new Response(JSON.stringify({ ticket: TICKET }), { headers: { 'content-type': 'application/json' } }));
  await assert.rejects(pairing, /connection-refused/u);
  assert.equal(client.state().status, 'disconnected');
  assert.deepEqual(fixture.requests.map(request => new URL(request.url).pathname), ['/disconnect']);
  assert.equal(fixture.timers.length, 0);
});

test('an empty next response schedules polling but performs no page action', async () => {
  const fixture = clientFixture();
  const client = createPairClient(fixture.options);
  await client.connect(CODE, 'chrome-existing');
  await fixture.next();
  assert.equal(fixture.executed.length, 0);
  assert.equal(fixture.timers[0].delay, 500);
  await client.disconnect();
});

test('a timed-out page action stops pairing and cannot post a late result', async () => {
  const fixture = clientFixture([{ id: 'cmd-timeout', op: 'inspect', args: {} }]);
  let release;
  let actionSignal;
  fixture.options.execute = async (op, args, { signal }) => { actionSignal = signal; return new Promise(resolve => { release = resolve; }); };
  const client = createPairClient({ ...fixture.options, requestTimeoutMs: 100 });
  await client.connect(CODE, 'chrome-existing');
  const keepAlive = setTimeout(() => {}, 1000);
  try { await fixture.next(); } finally { clearTimeout(keepAlive); }
  assert.equal(actionSignal.aborted, true);
  assert.equal(client.state().status, 'disconnected');
  release({ kind: 'ready', url: PAGE });
  await Promise.resolve();
  assert.equal(fixture.requests.some(request => new URL(request.url).pathname === '/result'), false);
  assert.equal(fixture.timers.length, 0);
});

test('network errors, oversized bodies and invalid tickets end pairing without retries', async () => {
  for (const response of [() => { throw new Error('network detail'); }, () => new Response(JSON.stringify({ ticket: 'invalid' }), { headers: { 'content-type': 'application/json' } }), () => new Response('x'.repeat(140000), { headers: { 'content-type': 'application/json' } })]) {
    const fixture = clientFixture();
    let calls = 0;
    fixture.fetch = async () => { calls++; return response(); };
    const client = createPairClient(fixture.options);
    await assert.rejects(client.connect(CODE, 'chrome-existing'), /connection-refused/u);
    assert.equal(calls, 1);
    assert.equal(client.state().status, 'disconnected');
    assert.equal(fixture.timers.length, 0);
  }
});

function tabFixture() {
  const scripts = [];
  const queries = [];
  let grant = { tabId: 7, windowId: 3, origin: 'https://publisher.example', revision: 1 };
  const fixture = { scripts, queries, active: 7, page: PAGE, documentId: 'document-one', frameId: 0 };
  fixture.browser = {
    tabs: { async query(query) { queries.push(query); return [{ id: fixture.active, get url() { throw new Error('other tab URL must not be read'); } }]; } },
    scripting: { async executeScript(input) { scripts.push(input); return [{ frameId: fixture.frameId, documentId: fixture.documentId, result: input.args[0] === 'identity' ? { url: fixture.page } : { kind: 'ready', url: fixture.page, readyState: 'complete' } }]; } }
  };
  fixture.executor = createTabExecutor(fixture.browser, () => grant);
  fixture.changeGrant = change => { grant = { ...grant, ...change }; };
  return fixture;
}

test('tab executor uses only selected main document and appends a trusted tab identity', async () => {
  const fixture = tabFixture();
  assert.deepEqual(await fixture.executor('identity', {}), { tabId: '7', url: PAGE });
  await fixture.executor('inspect', {});
  assert.deepEqual(fixture.scripts.at(-1).target, { tabId: 7, documentIds: ['document-one'] });
  assert.equal(fixture.scripts.at(-1).world, 'ISOLATED');
  assert.equal(fixture.scripts.at(-1).func, academicPageAction);
  assert.ok(fixture.queries.every(query => query.windowId === 3 && query.active));
});

test('switching to another tab refuses before injecting or reading its URL', async () => {
  const fixture = tabFixture();
  fixture.active = 99;
  await assert.rejects(fixture.executor('inspect', {}), /selected-tab-changed/u);
  assert.equal(fixture.scripts.length, 0);
});

test('cross-origin navigation, missing document ids and child frames fail closed', async () => {
  for (const change of [{ page: 'https://other.example/article' }, { documentId: '' }, { frameId: 2 }]) {
    const fixture = Object.assign(tabFixture(), change);
    await assert.rejects(fixture.executor('click', { selector: '#pdf', url: PAGE }), /reauthorization-required|document-not-authorized/u);
    assert.equal(fixture.scripts.length, 1);
  }
});

test('cancellation and changed grant refuse actions without changing tabs', async () => {
  const fixture = tabFixture();
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(fixture.executor('inspect', {}, { signal: abort.signal }), { name: 'AbortError' });
  assert.equal(fixture.scripts.length, 0);
  const original = fixture.browser.scripting.executeScript;
  fixture.browser.scripting.executeScript = async input => { const value = await original(input); fixture.changeGrant({ revision: 2 }); return value; };
  await assert.rejects(fixture.executor('inspect', {}), /selected-tab-changed/u);
  assert.equal(fixture.scripts.length, 1);
});

function actionFixture() {
  const events = { clicked: null, message: null };
  const created = [];
  const messages = [];
  const focused = [];
  const fixture = { events, created, messages, focused, contexts: [], time: 1000 };
  const browser = {
    runtime: { id: 'a'.repeat(32), getURL: path => `chrome-extension://${'a'.repeat(32)}/${path}`, getContexts: async () => fixture.contexts, sendMessage: async message => { messages.push(message); return { accepted: true }; }, onMessage: { addListener: callback => { events.message = callback; }, removeListener() {} } },
    action: { onClicked: { addListener: callback => { events.clicked = callback; }, removeListener() {} }, setBadgeText: async () => {}, setTitle: async () => {} },
    windows: { create: async options => { created.push(options); return { id: 100 }; }, update: async (...args) => { focused.push(args); } }
  };
  fixture.browser = browser;
  fixture.dispose = installActionController(browser, { random: { getRandomValues: bytes => bytes.fill(1) }, now: () => fixture.time });
  fixture.tab = { id: 7, windowId: 3, url: PAGE, active: true, incognito: false };
  return fixture;
}

test('an explicit action opens a separate controller and grants a single-use tab capability', async () => {
  const fixture = actionFixture();
  await fixture.events.clicked(fixture.tab);
  assert.equal(fixture.created.length, 1);
  assert.equal(fixture.created[0].type, 'popup');
  assert.match(fixture.created[0].url, /^chrome-extension:\/\/[a-p]{32}\/popup\.html#[a-f0-9]{32}$/u);
  const nonce = fixture.created[0].url.split('#')[1];
  const sender = { id: fixture.browser.runtime.id, url: fixture.created[0].url };
  let answer;
  fixture.events.message({ type: 'academic-claim-tab', nonce }, sender, value => { answer = value; });
  assert.deepEqual(answer, { tabId: 7, windowId: 3, origin: 'https://publisher.example', revision: 1 });
  fixture.events.message({ type: 'academic-claim-tab', nonce }, sender, value => { answer = value; });
  assert.deepEqual(answer, { denied: true });
  fixture.dispose();
});

test('controller claim rejects page messages and expired gestures', async () => {
  const fixture = actionFixture();
  await fixture.events.clicked(fixture.tab);
  const nonce = fixture.created[0].url.split('#')[1];
  let answer;
  fixture.events.message({ type: 'academic-claim-tab', nonce }, { id: fixture.browser.runtime.id, url: PAGE }, value => { answer = value; });
  assert.equal(answer, undefined);
  fixture.time += 30001;
  fixture.events.message({ type: 'academic-claim-tab', nonce }, { id: fixture.browser.runtime.id, url: fixture.created[0].url }, value => { answer = value; });
  assert.deepEqual(answer, { denied: true });
});

test('a second gesture reuses the separate controller without creating another browser or profile', async () => {
  const fixture = actionFixture();
  fixture.contexts = [{ documentUrl: fixture.browser.runtime.getURL('popup.html'), windowId: 100 }];
  await fixture.events.clicked(fixture.tab);
  assert.equal(fixture.created.length, 0);
  assert.deepEqual(fixture.messages, [{ type: 'academic-tab-gesture', tabId: 7, windowId: 3, origin: 'https://publisher.example' }]);
  assert.deepEqual(fixture.focused, [[100, { focused: true }]]);
});

test('private, incognito and non-active tabs never create a controller', async () => {
  for (const change of [{ url: 'http://localhost/' }, { url: 'chrome://settings' }, { incognito: true }, { active: false }]) {
    const fixture = actionFixture();
    await fixture.events.clicked({ ...fixture.tab, ...change });
    assert.equal(fixture.created.length, 0);
    assert.equal(fixture.messages.length, 0);
  }
});

async function controllerFixture(context, { language = 'en-US', userAgent = 'Chrome/130', userAgentData = { brands: [{ brand: 'Google Chrome', version: '130' }, { brand: 'Chromium', version: '130' }] }, grant = { tabId: 7, windowId: 3, origin: 'https://publisher.example', revision: 1 } } = {}) {
  const elements = new Map();
  const events = {};
  const requests = [];
  const timers = [];
  const fixture = { elements, events, requests, timers, grant, history: [] };
  const elementFor = id => {
    if (!elements.has(id)) elements.set(id, { value: '', checked: false, disabled: false, textContent: '', listeners: {}, addEventListener(name, callback) { this.listeners[name] = callback; }, replaceChildren(...children) { this.children = children; } });
    return elements.get(id);
  };
  const document = { documentElement: { lang: '' }, getElementById: elementFor, createElement: () => ({ textContent: '' }) };
  const extensionUrl = 'chrome-extension://' + 'a'.repeat(32) + '/popup.html';
  const globals = {
    navigator: { language, userAgent, userAgentData }, location: { hash: '#' + '1'.repeat(32) },
    history: { replaceState: (...args) => fixture.history.push(args) },
    addEventListener: (name, callback) => { events[name] = callback; },
    setTimeout: (callback, delay) => { const timer = { callback, delay }; timers.push(timer); return timer; },
    clearTimeout: timer => { timer.cancelled = true; },
    fetch: async (url, options) => {
      requests.push({ url, options, body: JSON.parse(options.body) });
      return new Response(JSON.stringify(new URL(url).pathname === '/pair' ? { ticket: TICKET } : { ok: true }), { headers: { 'content-type': 'application/json' } });
    }
  };
  const descriptors = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  context.after(() => { for (const key of Object.keys(globals)) { if (descriptors[key]) Object.defineProperty(globalThis, key, descriptors[key]); else delete globalThis[key]; } });
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  fixture.browser = {
    runtime: { id: 'a'.repeat(32), getURL: () => extensionUrl, sendMessage: async message => { assert.equal(message.type, 'academic-claim-tab'); return fixture.grant; }, onMessage: { addListener: callback => { events.message = callback; } } },
    tabs: { onRemoved: { addListener: callback => { events.removed = callback; } }, query: async () => [{ id: 7 }] },
    scripting: { executeScript: async () => { throw new Error('controller fixture must not inject'); } }
  };
  fixture.submit = async () => elementFor('pair-form').listeners.submit({ preventDefault() {} });
  fixture.pair = async () => { elementFor('code').value = CODE; elementFor('consent').checked = true; await fixture.submit(); };
  fixture.flush = async () => { for (let round = 0; round < 12; round++) await Promise.resolve(); };
  await mountController(fixture.browser, document);
  fixture.document = document;
  return fixture;
}

test('controller requires explicit consent and keeps pairing codes out of its presentation', async context => {
  const fixture = await controllerFixture(context, { userAgent: 'Chrome/130', userAgentData: { brands: [{ brand: 'Microsoft Edge', version: '130' }, { brand: 'Chromium', version: '130' }] } });
  fixture.elements.get('code').value = CODE;
  await fixture.submit();
  assert.equal(fixture.requests.length, 0);
  await fixture.pair();
  assert.deepEqual(fixture.requests[0].body, { secret: SECRET, target: 'edge-existing' });
  assert.equal(fixture.elements.get('code').value, '');
  assert.equal(fixture.elements.get('connect').disabled, true);
  assert.equal(fixture.elements.get('disconnect').disabled, false);
  assert.equal(fixture.elements.get('target').textContent, 'publisher.example · tab 7');
  assert.equal([...fixture.elements.values()].some(element => element.textContent.includes(SECRET) || element.textContent.includes(TICKET)), false);
  assert.equal(fixture.history[0][2], fixture.browser.runtime.getURL('popup.html'));
  fixture.elements.get('disconnect').listeners.click();
  await fixture.flush();
  assert.equal(fixture.elements.get('consent').checked, false);
  assert.equal(fixture.requests.at(-1).url.endsWith('/disconnect'), true);
});

test('controller refuses an unsupported brand even when its UA claims Edge', async context => {
  const fixture = await controllerFixture(context, { userAgent: 'Edg/130', userAgentData: { brands: [{ brand: 'Chromium', version: '130' }] } });
  assert.equal(fixture.elements.get('connect').disabled, true);
  await fixture.pair();
  assert.equal(fixture.requests.length, 0);
  assert.equal(fixture.elements.get('code').value, '');
  assert.equal(fixture.elements.get('consent').checked, false);
  assert.match(fixture.elements.get('status').textContent, /No supported Edge\/Chrome brand/u);
});

test('controller renders all languages without changing the selected tab or issuing actions', async context => {
  const fixture = await controllerFixture(context, { language: 'zh-HK' });
  assert.equal(fixture.document.documentElement.lang, 'zh-TW');
  for (const language of ['zh-CN', 'zh-TW', 'en-US']) {
    fixture.elements.get('language').value = language;
    fixture.elements.get('language').listeners.change();
    assert.equal(fixture.document.documentElement.lang, language);
    assert.equal(fixture.elements.get('limits').children.length, 5);
    assert.ok(fixture.elements.get('consent-label').textContent.length > 20);
    assert.match(fixture.elements.get('target').textContent, /tab 7/u);
  }
  assert.equal(fixture.requests.length, 0);
});

test('controller ignores page messages and never adopts another tab gesture', async context => {
  const fixture = await controllerFixture(context);
  await fixture.pair();
  let response;
  fixture.events.message({ type: 'academic-tab-gesture', tabId: 99, windowId: 3, origin: 'https://other.example' }, { id: fixture.browser.runtime.id, tab: { id: 99 } }, value => { response = value; });
  assert.equal(response, undefined);
  assert.equal(fixture.requests.length, 1);
  fixture.events.message({ type: 'academic-tab-gesture', tabId: 99, windowId: 3, origin: 'https://other.example' }, { id: fixture.browser.runtime.id }, value => { response = value; });
  assert.deepEqual(response, { accepted: false });
  await fixture.flush();
  assert.equal(fixture.requests.at(-1).url.endsWith('/disconnect'), true);
  assert.equal(fixture.elements.get('target').textContent, 'publisher.example · tab 7');
  assert.match(fixture.elements.get('status').textContent, /original tab/u);
});

test('controller renews only its same tab and stops on target closure', async context => {
  const fixture = await controllerFixture(context);
  await fixture.pair();
  let response;
  fixture.events.message({ type: 'academic-tab-gesture', tabId: 7, windowId: 3, origin: 'https://second.example' }, { id: fixture.browser.runtime.id }, value => { response = value; });
  assert.deepEqual(response, { accepted: true });
  assert.equal(fixture.elements.get('target').textContent, 'second.example · tab 7');
  assert.equal(fixture.requests.length, 1);
  fixture.events.removed(99);
  assert.equal(fixture.requests.length, 1);
  fixture.events.removed(7);
  await fixture.flush();
  assert.equal(fixture.requests.at(-1).url.endsWith('/disconnect'), true);
  assert.equal(fixture.elements.get('connect').disabled, true);
  assert.equal(fixture.elements.get('target').textContent, '—');
});

test('closing the independent controller revokes the current ticket', async context => {
  const fixture = await controllerFixture(context);
  await fixture.pair();
  fixture.events.pagehide();
  await fixture.flush();
  assert.equal(fixture.requests.at(-1).url.endsWith('/disconnect'), true);
  assert.equal(fixture.requests.at(-1).options.keepalive, true);
  assert.equal(fixture.elements.get('connect').disabled, true);
  assert.equal(fixture.elements.get('target').textContent, '—');
});
