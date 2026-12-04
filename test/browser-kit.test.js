import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { academicPageAction } from '../electron/page-action.js';

const PAGE = 'https://publisher.example/article/123';
const DESTINATION = 'https://publisher.example/pdf/paper.pdf';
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

function fixture({ url = PAGE, title = 'Synthetic scholarly article', text = '', article = element({ id: 'article', tag: 'ARTICLE' }), headings = [], widgets = [], passwords = [], loginControls = [], anchors = [], metas = [], scripts = [], base = null, readyState = 'complete', visibilityState = 'visible', covered = false } = {}) {
  const document = {
    title, body: { innerText: text }, readyState, visibilityState,
    querySelector(selector) { return selector.startsWith('base[') ? base : article; },
    querySelectorAll(selector) {
      if (selector === 'h1,h2,[role="heading"]') return headings;
      if (selector.startsWith('#challenge-running')) return widgets;
      if (selector.startsWith('input[type="password"]')) return passwords;
      if (selector.startsWith('form input')) return loginControls;
      if (selector === 'a') return anchors;
      if (selector === 'meta') return metas;
      if (selector === 'script[type="application/ld+json"]') return scripts;
      if (selector === 'iframe,frame') return [];
      if (selector.startsWith('#')) return anchors.filter(node => `#${node.id}` === selector);
      throw new Error('unexpected selector');
    },
    elementFromPoint(horizontal, vertical) {
      if (covered) return element();
      return anchors.find(node => { const bounds = node.getBoundingClientRect(); return horizontal >= bounds.left && horizontal <= bounds.right && vertical >= bounds.top && vertical <= bounds.bottom; }) || null;
    }
  };
  Object.defineProperty(document, 'cookie', { get() { throw new Error('cookies forbidden'); }, set() { throw new Error('cookies forbidden'); } });
  return { document, run(op, args = {}) {
    return plain(runInNewContext(`(${academicPageAction.toString()})(operation,input)`, { operation: op, input: args, document, location: { href: url, assign() { throw new Error('page navigation forbidden'); } }, URL, CSS: { escape: value => value }, innerWidth: 1200, innerHeight: 10000, getComputedStyle: node => ({ display: 'block', visibility: 'visible', opacity: '1', ...node.style }), fetch() { throw new Error('network forbidden'); } }));
  } };
}

function links(count = 1) {
  const article = element({ id: 'article', tag: 'ARTICLE' });
  const header = element({ parent: article, attributes: { class: 'article-actions' } });
  return { article, anchors: Array.from({ length: count }, (_, index) => element({ id: `pdf-${index}`, tag: 'A', text: 'Download article PDF', attributes: { href: '/pdf/paper.pdf' }, parent: header, rect: { top: 10 + index * 25, bottom: 30 + index * 25 } })) };
}

test('serialized page actions contain no browser connector or arbitrary navigation interface', () => {
  for (const [op, args] of [['open', { url: PAGE }], ['execute', { script: 'document.cookie' }], ['inspect', { directory: '/private' }], ['click', { selector: '#pdf', url: PAGE }], ['__proto__', {}]]) assert.throws(() => fixture().run(op, args), /page-action-refused/u);
});

test('page actions reject non-HTTPS, local, credential and port addresses', () => {
  for (const url of ['http://publisher.example/article', 'file:///C:/paper.pdf', 'about:blank', 'https://reader:secret@publisher.example/', 'https://127.0.0.1/', 'https://0x7f000001/', 'https://[::1]/', 'https://printer.local/', 'https://intranet/', 'https://127.0.0.1.nip.io/', 'https://publisher.example:8443/']) assert.throws(() => fixture({ url }).run('inspect'), /page-action-refused/u);
});

test('known English and localized walls block all content actions without touching credentials', () => {
  for (const title of ['Are you a robot?', 'Security verification', 'Security verification - ScienceDirect', '請稍候...', '人机验证', '安全驗證', 'Vérification de sécurité', 'Sicherheitsüberprüfung', 'Verificación de seguridad', 'セキュリティ確認', 'Access denied', '429 Too Many Requests']) {
    const page = fixture({ title });
    assert.equal(page.run('inspect').kind, 'challenge');
    for (const [op, args] of [['metadata', { hostname: '' }], ['controls', {}], ['prepareClick', { selector: '#pdf-0', url: PAGE }], ['click', { selector: '#pdf-0', url: PAGE, destination: DESTINATION }]]) assert.equal(page.run(op, args).challenge.blocked, true);
  }
});

test('article prose does not become a wall but prominent widgets and instructions do', () => {
  const article = element({ tag: 'ARTICLE' });
  assert.equal(fixture({ article, title: 'Security verification: a study', headings: [element({ tag: 'H2', text: 'Security verification', parent: article })] }).run('inspect').kind, 'ready');
  assert.equal(fixture({ article: null, text: 'Please complete the security check to continue' }).run('inspect').kind, 'challenge');
  assert.equal(fixture({ widgets: [element()] }).run('inspect').kind, 'challenge');
  assert.equal(fixture({ widgets: [element({ parent: element({ hidden: true }) })] }).run('inspect').kind, 'ready');
});

test('password, OTP and actual login pages require a human', () => {
  for (const attributes of [{ type: 'password' }, { autocomplete: 'one-time-code' }]) assert.equal(fixture({ passwords: [element({ tag: 'INPUT', attributes })] }).run('inspect').kind, 'login');
  assert.equal(fixture({ article: null, title: 'Sign in', loginControls: [element({ tag: 'INPUT' })] }).run('inspect').kind, 'login');
});

test('hidden and loading documents refuse action', () => {
  for (const op of ['inspect', 'identity', 'href', 'controls']) assert.throws(() => fixture({ visibilityState: 'hidden' }).run(op), /page-action-refused/u);
  assert.throws(() => fixture({ readyState: 'loading' }).run('controls'), /page-action-refused/u);
});

test('identity recheck never inspects the verification DOM', () => {
  const page = fixture({ title: 'Security verification' });
  page.document.querySelector = () => { throw new Error('DOM forbidden'); };
  page.document.querySelectorAll = page.document.querySelector;
  assert.deepEqual(page.run('identity'), { url: PAGE });
  assert.equal(page.run('href'), PAGE);
});

test('preparation exposes a target only internally and click rechecks that exact target', () => {
  const paper = links();
  const page = fixture(paper);
  const controls = page.run('controls');
  assert.equal(controls.automaticSelector, '#pdf-0');
  assert.equal(Object.hasOwn(controls.candidates[0], 'href'), false);
  assert.deepEqual(page.run('prepareClick', { selector: '#pdf-0', url: PAGE }), { prepared: true, url: PAGE, selector: '#pdf-0', destination: DESTINATION });
  assert.equal(paper.anchors[0].clicked, undefined);
  assert.equal(page.run('click', { selector: '#pdf-0', url: PAGE, destination: DESTINATION + '?changed' }).clicked, false);
  assert.equal(page.run('click', { selector: '#pdf-0', url: PAGE + '?changed', destination: DESTINATION }).clicked, false);
  assert.deepEqual(page.run('click', { selector: '#pdf-0', url: PAGE, destination: DESTINATION }), { clicked: true, url: PAGE });
  assert.equal(paper.anchors[0].clicked, 1);
});

test('ambiguous and truncated controls never prepare or click', () => {
  for (const count of [2, 31]) {
    const page = fixture(links(count));
    assert.equal(page.run('controls').automaticSelector, null);
    assert.equal(page.run('prepareClick', { selector: '#pdf-0', url: PAGE }).clicked, false);
    assert.equal(page.run('click', { selector: '#pdf-0', url: PAGE, destination: DESTINATION }).clicked, false);
  }
});

test('only a unique main fulltext document substitutes for an absent PDF', () => {
  const paper = links(0);
  paper.anchors = [element({ id: 'fulltext', tag: 'A', text: 'Read full text', parent: paper.article, attributes: { href: '/fulltext/123' } })];
  const result = fixture(paper).run('controls');
  assert.equal(result.automaticSelector, '#fulltext');
  assert.equal(result.candidates[0].primaryArticlePdf, false);
});

test('references, supplements, figures, whole issues and recommendation cards are excluded', () => {
  for (const context of ['references', 'recommended', 'supplementary-material', 'figures', 'whole-issue', 'article-card']) {
    const article = element({ id: 'article' });
    const parent = element({ parent: article, attributes: { class: context } });
    const link = element({ id: 'pdf', tag: 'A', text: 'Download article PDF', attributes: { href: '/paper.pdf' }, parent });
    assert.equal(fixture({ article, anchors: [link] }).run('controls').candidates.length, 0);
  }
});

test('forms, obscured and hidden controls do not authorize a click', () => {
  assert.equal(fixture({ ...links(), covered: true }).run('controls').candidates.length, 0);
  for (const parent of [element({ tag: 'FORM', parent: element({ tag: 'ARTICLE' }) }), element({ tag: 'ARTICLE', hidden: true })]) {
    const link = element({ id: 'pdf', tag: 'A', text: 'Download article PDF', attributes: { href: '/paper.pdf' }, parent });
    assert.equal(fixture({ anchors: [link] }).run('controls').candidates.length, 0);
  }
});

test('external, new-tab, executable and non-document destinations remain manual', () => {
  for (const attributes of [{ href: 'https://other.example/paper.pdf' }, { href: '/paper.pdf', target: '_blank' }, { href: 'javascript:alert(1)' }, { href: 'file:///paper.pdf' }, { href: '/delete-account' }, { href: 'https://reader:secret@publisher.example/paper.pdf' }]) {
    const article = element({ tag: 'ARTICLE' });
    const link = element({ id: 'pdf', tag: 'A', text: 'Download article PDF', parent: article, attributes });
    assert.equal(fixture({ article, anchors: [link] }).run('controls').candidates.length, 0);
  }
  for (const attributes of [{ target: '_blank' }, { href: 'https://external.example/' }, { href: 'http://127.0.0.1/' }]) assert.equal(fixture({ ...links(), base: element({ attributes }) }).run('controls').candidates.length, 0);
});

test('metadata projects bounded article fields rather than PDF links or cookie data', () => {
  const metas = Object.entries({ citation_title: 'A synthetic academic paper title', citation_author: 'Sample Researcher', citation_publication_date: '2026-01-02', citation_journal_title: 'Example Journal', citation_doi: '10.1234/example.paper', citation_pdf_url: 'https://publisher.example/private.pdf' }).map(([name, content]) => element({ attributes: { name, content } }));
  assert.deepEqual(fixture({ metas }).run('metadata', { hostname: 'sciencedirect.com' }), { articleEvidence: true, title: 'A synthetic academic paper title', author: 'Sample Researcher', year: '2026', venue: 'Example Journal', platform: 'Elsevier', doi: '10.1234/example.paper', pageUrl: PAGE });
});

test('contradictory and explicitly off-page scholarly records do not identify this article', () => {
  const metas = ['First article title', 'Second article title'].map(content => element({ attributes: { name: 'citation_title', content } }));
  assert.equal(fixture({ metas }).run('metadata', { hostname: '' }).articleEvidence, false);
  const record = { '@type': 'ScholarlyArticle', headline: 'An explicit scholarly record title', identifier: '10.1234/record' };
  for (const id of ['https://publisher.example/another', 'https://doi.org/10.1234/record', '', 'not-a-url']) assert.equal(fixture({ scripts: [element({ text: JSON.stringify({ ...record, '@id': id }) })] }).run('metadata', { hostname: '' }).articleEvidence, false);
  assert.equal(fixture({ scripts: [element({ text: JSON.stringify({ ...record, '@id': PAGE + '#article' }) })] }).run('metadata', { hostname: '' }).articleEvidence, true);
});
