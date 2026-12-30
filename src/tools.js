import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { ProxyRules } from './proxy.js';
import { INSPECT_PAGE_SCRIPT, DOWNLOAD_CANDIDATES_SCRIPT } from './page-scripts.js';
import { extractPaperMetadata } from './paper-metadata.js';
import { browserToolStatus, resolveBrowserTool } from './browser-tools.js';

import { browserCall, identityReader, sameTab, humanAnswer, isEmptyTask, isBrowserFailure, prepareBrowser, browserRequirements } from './task-browser.js';
import { browserDependency, browserNotice } from './browser-dependency.js';
import { BrowserChallenge, BrowserCodeFailure } from './browser-code.js';
import { createHandoff } from './handoff.js';
import { prepareWorkspaceSave } from './workspace-save.js';
import { createSaveNotice, validReceipt } from './save-notice.js';
import { createWindowPolicy, excludedOpen, windowFailure } from './window-policy.js';

/** Nested calls always enter the host registry: approvals, restrictions and cancellation remain effective. */
export async function callBrowser(ctx, exec, name, args) {
  exec.signal.throwIfAborted();
  name = resolveBrowserTool(ctx, exec.agent, name, exec.toolSet);
  return browserCall(ctx, exec, name, args);
}

export function registerAcademicTools(ctx, { monitor, downloads, settings, defineTool, ready, pauseRenamer = async () => () => {}, prepareSave = prepareWorkspaceSave, active = () => true, getBrowser = () => undefined, getDependency }) {
  const dependencyFor = async exec => {
    const info = await getDependency();
    const tools = browserToolStatus(ctx, exec.agent, exec.toolSet);
    const deferred = tools.available.includes('open') && Boolean(ctx.tools.get('dsh_browser_load_tools', exec.agent, exec.toolSet));
    return browserDependency(info, tools, deferred);
  };
  const register = options => ctx.tools.register(defineTool({
    timeoutMs: 60_000, isConcurrencySafe: () => false,
    output: { schema: { type: 'json' }, render: (_args, value) => [{ type: 'text', text: (value?.browserNotice ? value.browserNotice + '\n' : '') + JSON.stringify(value, null, 2) }] },
    ...options,
    async execute(args, exec) {
      await ready;
      if (!active()) throw new Error('插件已停用。');
      const status = options.name === 'academic_proxy_status';
      const pending = gate.pending(exec) || notice.pending(exec);
      const dependency = getDependency && await dependencyFor(exec);
      exec.signal?.throwIfAborted();
      if (!active()) throw new Error('插件已停用。');
      const report = result => {
        if (!dependency) return result;
        const reason = result.reason ?? (result.windowPolicy?.mode === 'unavailable' ? result.windowPolicy.reason : null);
        const failure = ['browser-operation-unverified', 'browser-tools-unavailable'].includes(result.status)
          || ['browser-open-not-admitted', 'browser-contract-unverified', 'carrier-proof-unavailable', 'physical-carrier-unverified', 'legacy-carrier-unverified'].includes(reason);
        const hint = browserNotice(dependency, settings().language, failure);
        if (!status && !hint) return result;
        return { ...result, browserDependency: dependency, ...(hint ? { browserNotice: hint } : {}) };
      };
      // A real human handoff or pending file check always takes precedence.
      if (!status && !pending && ['missing', 'unsupported'].includes(dependency?.state)) {
        return report({ status: 'browser-dependency-' + dependency.state, saved: false, opened: false, clicked: false });
      }
      try { return report(await options.execute(args, exec)); }
      catch (error) {
        exec.signal?.throwIfAborted();
        if (error instanceof BrowserChallenge) return blocked(exec, { kind: 'challenge' }, true);
        if (error instanceof BrowserCodeFailure || (dependency && isBrowserFailure(error))) {
          const hold = gate.pending(exec) || notice.pending(exec);
          if (hold) return report(hold);
          return report({ status: 'browser-operation-unverified', saved: false,
            ...(error instanceof BrowserCodeFailure ? { message: error.message } : {}) });
        }
        throw error;
      }
    },
  }));
  // browser_execute 0.3.1 serializes every non-string return value to JSON.
  const executeJson = async (exec, script, message) => {
    const result = await callBrowser(ctx, exec, 'browser_execute', { script });
    if (result?.ok !== true || typeof result.value !== 'string') throw new Error(message);
    try { return JSON.parse(result.value); } catch { throw new Error(message); }
  };
  const inspect = async exec => {
    const message = '未能读取当前页面，请先使用 dsh_browser_snapshot / browser_snapshot 检查浏览器。';
    const page = await executeJson(exec, INSPECT_PAGE_SCRIPT, message);
    if (!page || typeof page.url !== 'string' || !['ready', 'login', 'challenge'].includes(page.kind)) throw new Error(message);
    return page;
  };
  const track = async (exec, page, source) => {
    if (!monitor.trackCurrent || page.kind !== 'ready' || monitor.status().automaticMonitoring?.taskScoped === false) return;
    const marker = randomUUID();
    const script = `(() => { if (location.href !== ${JSON.stringify(page.url)}) return false; Object.defineProperty(globalThis, Symbol.for('dsh-academic-web-proxy:page-marker'), { value: ${JSON.stringify(marker)}, configurable: true }); return true; })()`;
    const marked = await executeJson(exec, script, '当前页面已改变，无法绑定原标签。');
    if (marked === true) await monitor.trackCurrent(marker, page, source).catch(() => {});
  };
  const windows = createWindowPolicy(ctx, getBrowser, exec => browserToolStatus(ctx, exec?.agent, exec?.toolSet).prefix);
  const undriveable = new WeakMap();
  function checkOpenOutput(exec, value) {
    const reason = excludedOpen(value);
    if (reason && exec.agent) undriveable.set(exec.agent, reason);
    return reason;
  }
  const readIdentity = identityReader(ctx);
  const identify = async (exec, url, allowBlank = false) => {
    const route = windows.selection(exec);
    if (route.mode === 'unavailable') return null;
    return windows.tab(exec, await readIdentity(exec, url, route.mode === 'independent-window', allowBlank));
  };
  async function verifyWindow(exec, { opening = false, allowLegacy = false, prepare = false, click = false } = {}) {
    if (undriveable.has(exec.agent)) return windowFailure(undriveable.get(exec.agent));
    const route = windows.selection(exec);
    if (route.mode === 'unavailable' || (route.mode === 'legacy-browse-only' && !allowLegacy)) return windowFailure(route.reason);
    if (route.mode === 'legacy-browse-only') return null;
    if (prepare) {
      const pending = await prepareBrowser(ctx, exec, click);
      if (pending) return pending;
      if (!active() || windows.selection(exec).mode !== 'independent-window') return windowFailure('carrier-changed');
    }
    try {
      if (!await identify(exec, undefined, opening)) return windowFailure('task-window-unverified');
    } catch (error) {
      exec.signal.throwIfAborted();
      if (!isEmptyTask(error)) throw error;
      if (!opening) return windowFailure(prepare ? 'task-window-not-open' : 'task-window-lost');
    }
    return windows.selection(exec).mode === 'independent-window' ? null : windowFailure('carrier-changed');
  }
  const openArgs = (route, url, newTab) => ({ url, ...(newTab !== undefined ? { newTab } : {}), ...(route.mode === 'independent-window' ? { surface: 'builtin' } : {}) });
  const gate = createHandoff({ identify, inspect, answer: (exec, options) => humanAnswer(ctx, exec, { ...options, sameWindowOnly: windows.selection(exec).mode === 'independent-window' }), options: settings });
  const notice = createSaveNotice(ctx, active);
  const attempts = new WeakMap();
  const manual = reason => ({ status: 'manual-save', saved: false, reason });
  const digest = value => createHash('sha256').update(value).digest('hex');
  const reserve = (exec, url, doi) => {
    if (!exec.agent || gate.pending(exec)) return false;
    let seen = attempts.get(exec.agent);
    if (!seen) { seen = new Set(); attempts.set(exec.agent, seen); }
    const keys = [digest('url:' + url.split('#', 1)[0])];
    if (doi) keys.push(digest('doi:' + doi.toLowerCase()));
    if (seen.size + keys.length > 1000 || keys.some(key => seen.has(key))) return false;
    keys.forEach(key => seen.add(key)); return true;
  };
  // Redirect URLs may contain transient authentication data. A handoff needs
  // the original tab, not a copy of that URL in the tool receipt.
  const blocked = async (exec, page, fromReceipt = false) => ({
    ...await gate.block(exec, page, fromReceipt), page: { kind: page.kind }, browser: monitor.status(),
  });
  const carrierGate = value => value?.challenge?.blocked === true || value?.humanRequired === true;
  async function automatic(exec, page, selection) {
    const config = settings(), rules = new ProxyRules(config);
    if (!config.enabled || !config.autoDownloadEnabled) return manual('auto-download-off');
    if (page.kind !== 'ready') return blocked(exec, page);
    const hostname = rules.originalHostname(page.url);
    if (!hostname || new URL(page.url).port || rules.decide(page.url).action === 'redirect') return manual('article-not-confirmed');
    const tab = await identify(exec, page.url);
    if (!tab) return manual('tab-unverified');
    const state = JSON.stringify(config);
    const current = () => active() && !gate.pending(exec) && !monitor.restricted && JSON.stringify(settings()) === state;
    for (let sample = 0; page.readyState === 'loading' && sample < 12; sample++) {
      await delay(250, undefined, { signal: exec.signal });
      if (!current() || !sameTab(tab, await identify(exec, page.url))) return manual('tab-changed');
      const next = await inspect(exec);
      if (next.kind !== 'ready') return blocked(exec, next);
      if (next.url !== page.url) return manual('tab-changed');
      page = next;
    }
    if (!['interactive', 'complete'].includes(page.readyState)) return manual('article-not-confirmed');
    const paperScript = `(${extractPaperMetadata.toString()})(${JSON.stringify(hostname)},true)`;
    const paper = await executeJson(exec, paperScript, '无法核对论文信息。');
    if (!paper?.articleEvidence || paper.pageUrl !== page.url || !(paper.doi || paper.title?.length >= 12)) return manual('article-not-confirmed');
    const candidates = async () => {
      const result = await executeJson(exec, DOWNLOAD_CANDIDATES_SCRIPT, '无法核对正文 PDF 控件。');
      if (result?.url !== page.url || result.truncated || !Array.isArray(result.candidates)) return null;
      const primary = result.candidates.filter(item => item?.primary === true && !item.frame && typeof item.selector === 'string' && item.selector);
      const matching = selection ? primary.filter(item => item.selector === selection) : primary;
      return matching.length === 1 && result.candidates.filter(item => item?.selector === matching[0].selector).length === 1 ? matching[0] : null;
    };
    const chosen = await candidates();
    if (!chosen) return manual('primary-control-not-unique');
    const release = await pauseRenamer();
    let hold;
    try {
      const save = await prepareSave(ctx, exec, config, paper, current);
      if (!save.ready) return manual(save.reason || 'workspace-unavailable');
      const latest = await inspect(exec);
      if (latest.kind !== 'ready') return blocked(exec, latest);
      if (latest.url !== page.url || !sameTab(tab, await identify(exec, page.url))) return manual('tab-changed');
      const freshPaper = await executeJson(exec, paperScript, '无法核对论文信息。');
      if (!freshPaper?.articleEvidence || freshPaper.pageUrl !== paper.pageUrl || freshPaper.title !== paper.title || freshPaper.doi !== paper.doi || (await candidates())?.selector !== chosen.selector) return manual('article-or-control-changed');
      if (!current() || !sameTab(tab, await identify(exec, page.url)) || !current()) return manual('task-or-settings-changed');
      if (notice.pending(exec)) return notice.pending(exec);
      if (!reserve(exec, page.url, paper.doi)) return manual('already-attempted');
      hold = notice.arm(exec, config, save.recheck);
      const clicked = await callBrowser(ctx, exec, 'browser_click', { target: { by: 'css', value: chosen.selector } });
      if (carrierGate(clicked)) { notice.clear(exec, hold); return blocked(exec, { kind: 'challenge', url: clicked.url || page.url }, true); }
      hold.clicked = clicked?.clicked === true;
      if (hold.clicked) {
        if (await verifyWindow(exec)) throw new Error('Window changed after click.');
        const after = await inspect(exec);
        if (after.kind !== 'ready') { notice.clear(exec, hold); return blocked(exec, after); }
        const receipt = await save.collect();
        if (validReceipt(receipt, config.autoDownloadFolder)) { notice.clear(exec, hold); return receipt; }
        notice.pause(exec, hold, receipt?.reason || 'not-verified');
      } else notice.pause(exec, hold, 'click-unconfirmed');
    } catch (error) {
      if (!hold) throw error;
      if (error instanceof BrowserChallenge) { notice.clear(exec, hold); throw error; }
      notice.pause(exec, hold, hold.clicked ? 'after-click-unverified' : 'click-unconfirmed');
      exec.signal.throwIfAborted();
    } finally { release(); }
    return notice.ask(exec);
  }
  register({
    name: 'academic_proxy_status',
    description: 'Check browser installation, version, academic proxy readiness and pending handoffs without opening a window. Relay any browserNotice in chat. First-use verification and deferred tool groups are normal.',
    parameters: {}, isConcurrencySafe: () => true,
    async execute(_args, exec) {
      const config = settings();
      const saveHold = notice.pending(exec);
      const { mode, carrier, reason = null } = windows.selection(exec);
      const toolCompatibility = browserToolStatus(ctx, exec?.agent, exec?.toolSet);
      const windowPolicy = { mode, selectedCarrier: carrier, reason, sidebarDownloads: false, taskWindowVerified: false };
      if (mode === 'independent-window' && toolCompatibility.prefix === 'dsh_browser_') {
        windowPolicy.taskWindowVerified = windows.liveSession(exec);
        windowPolicy.verification = windowPolicy.taskWindowVerified ? 'live-session' : 'on-use';
        if (ctx.tools.get('dsh_browser_load_tools', exec?.agent, exec?.toolSet)) {
          toolCompatibility.onDemandGroups = browserRequirements(ctx, exec, toolCompatibility.prefix, config.autoDownloadEnabled === true).groups;
        }
      }
      return { enabled: config.enabled, configured: Boolean(config.loginUrlScheme || config.proxiedUrlScheme), ...monitor.status(), toolCompatibility, windowPolicy, ...(typeof config.autoDownloadEnabled === 'boolean' ? { autoDownloadEnabled: config.autoDownloadEnabled, humanRequired: Boolean(gate.pending(exec) || saveHold?.humanRequired), saveConfirmation: saveHold?.status ?? 'idle', identityMethod: 'registered-task-tab' } : {}) };
    },
  });
  register({
    name: 'academic_proxy_open',
    timeoutMs: 300_000,
    description: 'Open an article in the selected task-owned Electron or managed Edge/Chrome. No warm-up page needed. Only browser-tools-ready means no navigation yet: continue once next step with identical arguments. Never retry a login, challenge or PDF click.',
    parameters: { url: { type: 'string', required: true }, newTab: { type: 'boolean' }, autoDownload: { type: 'boolean', description: 'Set false for browse-only. Cannot override disabled collection.' } },
    async execute(args, exec) {
      if (gate.pending(exec)) return gate.pending(exec);
      if (notice.pending(exec)) return notice.pending(exec);
      const parsed = new URL(args.url);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('仅支持无内嵌凭证的 HTTP(S) 学术网页。');
      const rules = new ProxyRules(settings());
      const decision = rules.decide(parsed.href);
      const target = decision.action === 'redirect' ? decision.target : parsed.href;
      const route = windows.selection(exec);
      const browseOnly = args.autoDownload === false || settings().autoDownloadEnabled === false;
      const unavailable = await verifyWindow(exec, { opening: true, allowLegacy: browseOnly, prepare: true, click: !browseOnly });
      if (unavailable) return { ...unavailable, opened: false };
      let page, superseded = false;
      try { page = await callBrowser(ctx, exec, 'browser_open', openArgs(route, target, args.newTab === true)); }
      catch (error) {
        exec.signal.throwIfAborted();
        if (error.code !== 'BROWSER_NAVIGATION_SUPERSEDED'
            && (error.code || !/^(?:Error: )*browser: navigation document was superseded\.?$/iu.test(error.message))) throw error;
        superseded = true;
      }
      const excluded = checkOpenOutput(exec, page);
      if (excluded) return { ...windowFailure(excluded), opened: true, humanRequired: carrierGate(page) };
      if (carrierGate(page)) return blocked(exec, { kind: 'challenge', url: page.url }, true);
      const afterOpen = await verifyWindow(exec, { allowLegacy: true });
      if (afterOpen) return { ...afterOpen, opened: !superseded };
      if (typeof settings().autoDownloadEnabled === 'boolean' || superseded) {
        const view = await inspect(exec);
        if (view.kind !== 'ready') return blocked(exec, view);
        const alternative = new ProxyRules({ ...settings(), loginUrlScheme: '' }).decide(parsed.href);
        const expected = [parsed.href, target, alternative.target].filter(Boolean).map(url => url.split('#', 1)[0]);
        const verified = expected.includes(view.url.split('#', 1)[0]);
        if (superseded && (!verified || !await identify(exec, view.url))) return { ...manual('navigation-unconfirmed'), opened: false };
        await monitor.tick();
        const result = { proxied: rules.isProxied(view.url), opened: true, page: view, saved: false, window: route.carrier ?? 'legacy-unverified' };
        if (args.autoDownload === false || !settings().autoDownloadEnabled || !verified) return { ...result, reason: !verified ? 'landing-not-confirmed' : 'browse-only' };
        return { ...result, ...await automatic(exec, view) };
      }
      // Bind the exact current task page, including an external SSO redirect.
      if (monitor.trackCurrent && (decision.action === 'redirect' || rules.isRelated(target))) await track(exec, await inspect(exec), decision.source);
      await monitor.tick();
      return { proxied: decision.action === 'redirect' || rules.isProxied(target), reason: decision.reason ?? 'configured-proxy', page, status: monitor.status() };
    },
  });
  register({
    name: 'academic_proxy_check',
    timeoutMs: 300_000,
    description: 'Check a pending human handoff or save confirmation. On a blocked page stop automation in the same tab. A pending save only checks files after a real reply; never replay the click.',
    parameters: { resume: { type: 'boolean', description: 'Request real human feedback for the pending page; this flag is not confirmation.' } },
    async execute(args, exec) {
      if (gate.pending(exec)) return args.resume === true ? gate.resume(exec) : gate.pending(exec);
      if (notice.pending(exec)) return args.resume === true ? notice.ask(exec) : notice.pending(exec);
      const unavailable = await verifyWindow(exec, { allowLegacy: true, prepare: true });
      if (unavailable) return unavailable;
      const page = await inspect(exec);
      await track(exec, page);
      await monitor.tick();
      if (page.kind !== 'ready') return blocked(exec, page);
      return { page, humanRequired: ['login', 'challenge'].includes(page.kind), status: monitor.status() };
    },
  });
  register({
    name: 'academic_proxy_download',
    timeoutMs: 300_000,
    description: 'Find visible PDF/download controls on the current proxied article page and click a real control through browser_click. With inspectOnly=true list candidates; if several tie, choose a returned selector. Does not fetch/guess PDF URLs or claim a file is saved merely because a click succeeded.',
    parameters: { inspectOnly: { type: 'boolean' }, selector: { type: 'string' } },
    async execute(args, exec) {
      if (gate.pending(exec)) return gate.pending(exec);
      if (notice.pending(exec)) return notice.pending(exec);
      const unavailable = await verifyWindow(exec, { prepare: true, click: !args.inspectOnly });
      if (unavailable) return unavailable;
      const page = await inspect(exec);
      if (page.kind !== 'ready') {
        await track(exec, page);
        await monitor.tick();
        return blocked(exec, page);
      }
      const decision = new ProxyRules(settings()).decide(page.url);
      if (decision.action === 'redirect') {
        const beforeRedirect = await verifyWindow(exec);
        if (beforeRedirect) return beforeRedirect;
        const output = await callBrowser(ctx, exec, 'browser_open', openArgs(windows.selection(exec), decision.target));
        const excluded = checkOpenOutput(exec, output);
        if (excluded) return { ...windowFailure(excluded), humanRequired: carrierGate(output) };
        if (carrierGate(output)) return blocked(exec, { kind: 'challenge', url: output.url }, true);
        const afterRedirect = await verifyWindow(exec);
        if (afterRedirect) return afterRedirect;
        if (monitor.trackCurrent || typeof settings().autoDownloadEnabled === 'boolean') {
          const landing = await inspect(exec);
          if (landing.kind !== 'ready') return blocked(exec, landing);
          await track(exec, landing, decision.source);
        }
        await monitor.tick();
        return { status: 'proxy-opened', message: '已打开代理页面。请检查登录状态及论文标题，再调用下载工具。' };
      }
      if (!args.inspectOnly && settings().autoDownloadEnabled) return automatic(exec, page, args.selector);
      const needsTab = !args.inspectOnly;
      const originalTab = needsTab ? await identify(exec, page.url) : null;
      if (needsTab && !originalTab) return manual('tab-unverified');
      let metadataCaptured = false;
      if (downloads?.enabled()) {
        await downloads.tick();
        const hostname = new ProxyRules(settings()).originalHostname(page.url);
        const metadata = await executeJson(exec, `(${extractPaperMetadata.toString()})(${JSON.stringify(hostname)})`, '无法读取论文元数据，请检查当前页面。');
        if (metadata?.pageUrl !== page.url) throw new Error('页面已改变，请重新检查论文与下载控件。');
        metadataCaptured = downloads.remember(metadata);
      }
      const found = await executeJson(exec, DOWNLOAD_CANDIDATES_SCRIPT, '无法读取下载控件，请使用 dsh_browser_a11y / browser_a11y 检查页面。');
      if (!found || !Array.isArray(found.candidates) || typeof found.url !== 'string') throw new Error('无法读取下载控件，请使用 dsh_browser_a11y / browser_a11y 检查页面。');
      const { candidates, framesPresent, url } = found;
      if (url !== page.url) throw new Error('页面已改变，请重新检查登录状态与下载控件。');
      if (args.inspectOnly) return { status: 'candidates', candidates, framesPresent, ...(downloads?.enabled() ? { metadataCaptured, renaming: downloads.status() } : {}) };
      const chosen = args.selector ? candidates.find(candidate => candidate.selector === args.selector) : candidates[0];
      if (!chosen || args.selector && candidates.filter(item => item.selector === args.selector).length !== 1 || !args.selector && (found.truncated || candidates[1]?.score === chosen.score)) {
        return { status: candidates.length ? 'choose-control' : 'no-control-found', candidates, framesPresent, message: '请用 dsh_browser_a11y / browser_a11y 核对页面上的真实 PDF/下载按键。若有多个候选，请传入本次返回的 selector；跨域 iframe 使用浏览器工具定位。' };
      }
      // Check page identity immediately before the ordinary browser_click dispatch.
      const latest = await inspect(exec);
      if (latest.kind !== 'ready') return blocked(exec, latest);
      if (latest.url !== page.url) throw new Error('页面已改变，请重新检查论文与下载控件。');
      const current = await callBrowser(ctx, exec, 'browser_execute', { script: 'location.href' });
      if (current?.ok !== true || current.value !== url) throw new Error('页面已改变，请重新检查下载控件。');
      if (needsTab && !sameTab(originalTab, await identify(exec, page.url))) return manual('tab-changed');
      if (!reserve(exec, page.url)) return manual('already-attempted');
      const clicked = await callBrowser(ctx, exec, 'browser_click', { target: { by: 'css', value: chosen.selector } });
      if (carrierGate(clicked)) return blocked(exec, { kind: 'challenge', url: clicked.url || url }, true);
      if (clicked?.clicked !== true) throw new Error('浏览器未能点击该下载控件，请重新检查页面。');
      if (typeof settings().autoDownloadEnabled === 'boolean') { const changed = await verifyWindow(exec); if (changed) return { ...changed, clicked: true }; const after = await inspect(exec); if (after.kind !== 'ready') return blocked(exec, after); }
      return { status: 'clicked', label: chosen.label, ...(downloads?.enabled() ? { metadataCaptured, renaming: downloads.status() } : {}), message: '已点击页面上的真实下载按键。请检查浏览器下载记录或弹出的 PDF 标签页；此状态不代表文件已保存成功，也不代表已经重命名。' };
    },
  });
}
