import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { browserDependency, browserNotice, detectBrowser } from '../src/browser-dependency.js';
import { registerAcademicTools } from '../src/tools.js';
import { DEFAULT_SETTINGS } from '../src/settings.js';
import { openContract, physicalWindow } from './fixtures/window.js';

const name = 'dsh-builtin-browser';
const compatible = { installed: true, version: '2.0.0', compatible: true };
const missing = { installed: false, version: null, compatible: null };
const unsupported = { installed: true, version: '1.3.0', compatible: false };
const absent = { mode: 'unavailable', prefix: null };
const live = { mode: 'registered', prefix: 'dsh_browser_' };

async function profile(t) {
  const root = await mkdtemp(join(tmpdir(), 'academic-dependency-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'node_modules', name);
  const write = async data => {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'package.json'), data);
    return detectBrowser(root);
  };
  return { root, write };
}

test('read only the active profile and refresh after an install or version change', async t => {
  const { root, write } = await profile(t);
  assert.deepEqual(await detectBrowser(root), missing);
  for (const version of ['0.3.0', '0.3.21', '0.4.15', '1.2.1', '1.2.2', '1.3.1', '2.0.0']) {
    assert.deepEqual(await write(JSON.stringify({ name, version })), { ...compatible, version });
  }
  for (const version of ['0.4.0', '1.3.0', '2.0.0-rc.1', '2.1.0']) {
    assert.deepEqual(await write(JSON.stringify({ name, version })), { ...unsupported, version });
  }
  assert.deepEqual(await write(JSON.stringify({ name, version: '2.0.0+private.build' })), compatible);
});

test('broken, wrong, oversized and private manifests never expose paths, data or fabricated versions', async t => {
  const { write } = await profile(t);
  for (const data of ['{', '{"name":"another","version":"2.0.0"}', ' '.repeat(262145), JSON.stringify({ name, version: 'private build' })]) {
    const info = await write(data);
    assert.equal(info.version, null); assert.equal(info.compatible, null);
    assert.notEqual(info.installed, false);
    assert.equal(browserDependency(info, live).state, 'unknown');
  }
  const dev = await write(JSON.stringify({ name, version: '2.0.0-private.build' }));
  assert.equal(dev.version, '2.0.0-prerelease');
  assert.equal((await detectBrowser('relative')).installed, null);
});

test('missing metadata with live tools, deferred groups, disabled tools and unsupported releases differ', () => {
  assert.equal(browserDependency(missing, live).state, 'unknown');
  assert.equal(browserDependency(compatible, { ...live, mode: 'partial' }, true).state, 'supported');
  assert.equal(browserDependency(compatible, absent).state, 'unavailable');
  assert.equal(browserDependency(unsupported, absent).state, 'unsupported');
  assert.equal(browserNotice(browserDependency(compatible, live), 'en-US'), null);
  for (const [locale, install, version, access] of [['zh-CN', /未安装/, /支持范围/, /任务权限/], ['zh-TW', /未安裝/, /支援範圍/, /任務權限/], ['en-US', /Install and enable/, /supported range/, /task permissions/]]) {
    assert.match(browserNotice(browserDependency(missing, absent), locale), install);
    assert.match(browserNotice(browserDependency(unsupported, absent), locale), version);
    assert.match(browserNotice(browserDependency(compatible, live), locale, true), access);
  }
});

function fixture(info, direct = false) {
  const defs = new Map(), calls = [], agent = { id: 'task-a' };
  const service = physicalWindow(agent.id);
  const tools = new Map(direct ? [['dsh_browser_open', openContract()], ['dsh_browser_execute', {}], ['dsh_browser_click', {}], ['dsh_browser_session', {}]] : []);
  const ctx = { tools: { get: key => tools.get(key), register: def => defs.set(def.name, def),
    async execute({ name }) { calls.push(name); throw new Error('private provider details'); } } };
  registerAcademicTools(ctx, { defineTool: x => x, settings: () => DEFAULT_SETTINGS, monitor: { status: () => ({}) },
    getBrowser: () => service, getDependency: async () => info });
  const run = op => defs.get('academic_proxy_' + op).execute({ url: 'https://example.org/article' }, { agent, signal: new AbortController().signal });
  return { run, defs, calls };
}

test('all four tools print install guidance or the incompatible version before any browser action', async () => {
  for (const [info, state, message] of [[missing, 'missing', /未安装.*dsh-builtin-browser.*插件管理/], [unsupported, 'unsupported', /v1\.3\.0.*支持范围.*2\.0\.0/]]) {
    const { run, defs, calls } = fixture(info, info === unsupported);
    for (const op of ['status', 'open', 'check', 'download']) {
      const result = await run(op);
      assert.equal(result.browserDependency.state, state);
      assert.match(result.browserNotice, message);
      assert.ok(defs.get('academic_proxy_' + op).output.render({}, result)[0].text.startsWith(result.browserNotice));
      if (op !== 'status') { assert.equal(result.opened, false); assert.equal(result.clicked, false); }
    }
    assert.deepEqual(calls, []);
  }
});

test('supported but disabled or denied: give a version-aware hint without leaking or retrying', async () => {
  for (const direct of [true, false]) {
    const { run, calls } = fixture(compatible, direct);
    const result = await run('open');
    assert.match(result.browserNotice, /v2\.0\.0.*任务权限.*版本兼容性/);
    assert.doesNotMatch(JSON.stringify(result), /private provider|未安装/);
    assert.deepEqual(calls, direct ? ['dsh_browser_session'] : []);
  }
});
