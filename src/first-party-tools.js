import { createHumanGate } from './human-gate.js';
import { createAutoCollector } from './auto-collect.js';
import { prepareWorkspaceDownload } from './workspace-download.js';
import { articleTarget, publicUrl } from './academic-target.js';

const manual = (reason, extras = {}) => ({ status: 'manual-required', reason, saved: false, ...extras });
const pageSummary = page => ({ kind: page.kind, readyState: page.readyState, ...(page.kind === 'ready' ? { hostname: publicUrl(page.url).hostname } : {}) });
const gateSummary = outcome => outcome?.page ? { ...outcome, page: pageSummary(outcome.page) } : outcome;
const withoutHash = url => url.split('#')[0];
class PageBlocked extends Error {
  constructor(value) { super('Human verification required.'); this.page = { kind: value.challenge.kind === 'login' ? 'login' : 'challenge', url: publicUrl(value.url).href }; }
}

export function registerFirstPartyTools(ctx, { settings, ready, host, monitor, downloads, defineTool, duringCollection = fn => fn(), prepareSave = prepareWorkspaceDownload }) {
  const target = 'electron';
  const pins = new WeakMap();
  const requests = new WeakMap();
  const attempts = new WeakMap();
  const register = options => ctx.tools.register(defineTool({ timeoutMs: 60_000, isConcurrencySafe: () => false,
    output: { schema: { type: 'json' }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }] }, ...options,
    async execute(args, exec) { try { return await options.execute(args, exec); } catch (error) { if (!(error instanceof PageBlocked)) throw error; return block(exec, error.page); } } }));
  const current = exec => {
    const pin = pins.get(exec);
    if (!pin || exec.signal.aborted || monitor.disposed || !settings().enabled) return false;
    const connection = host.state(exec, target);
    return connection.status === 'connected' && connection.sessionId === pin.sessionId;
  };
  function bind(exec) {
    const state = host.state(exec, target);
    if (state.status !== 'connected' || typeof state.sessionId !== 'string' || !state.sessionId) return null;
    const pin = { target, sessionId: state.sessionId };
    pins.set(exec, pin);
    return pin;
  }
  async function act(exec, op, args = {}) {
    if (!current(exec)) throw new Error('The selected browser is no longer authorized for this task.');
    const value = await host.act(exec, target, op, args);
    if (!current(exec)) throw new Error('Browser or task changed. The action will not be repeated.');
    if (value?.challenge?.blocked === true && op !== 'identity') throw new PageBlocked(value);
    return value;
  }
  async function inspect(exec) {
    const plan = request(exec, pins.get(exec));
    const identity = plan && await identify(exec);
    if (!identity || identity.empty) throw new Error('No authorized academic page is available.');
    if (!inScope(plan, identity.url)) return { kind: 'external', url: identity.url, readyState: 'complete' };
    const value = await act(exec, 'inspect');
    if (!value || !['ready', 'login', 'challenge'].includes(value.kind) || !['loading','interactive','complete'].includes(value.readyState)) throw new Error('The authorized tab cannot be checked. Inspect it manually.');
    if (!inScope(plan, value.url)) throw new Error('Page changed during inspection. Continue manually.');
    return { kind: value.kind, url: publicUrl(value.url).href, readyState: value.readyState };
  }
  async function identify(exec, expectedUrl) {
    const value = await act(exec, 'identity');
    if (!value || typeof value.tabId !== 'string' || !value.tabId || value.tabId.length > 160 || (expectedUrl && value.url !== expectedUrl)) return null;
    if (value.empty === true && value.url === null && !expectedUrl) return { prefix: 'academic-native', sessionId: pins.get(exec).sessionId, tabId: value.tabId, url: null, empty: true };
    return { prefix: 'academic-native', sessionId: pins.get(exec).sessionId, tabId: value.tabId, url: publicUrl(value.url).href };
  }
  const gate = createHumanGate(ctx, { settings, inspect, identify });
  const block = async (exec, page) => gateSummary(await gate.block(exec, page));
  async function readArticle(exec, hostname, url) {
    const value = await act(exec, 'metadata', { hostname });
    if (!value || value.pageUrl !== url) throw new Error('The article changed before metadata could be confirmed.');
    return value;
  }
  async function listControls(exec, url) {
    const value = await act(exec, 'controls');
    if (!value || value.url !== url || !Array.isArray(value.candidates) || value.candidates.length > 64) throw new Error('PDF controls cannot be confirmed on the same page.');
    return value;
  }
  const click = (exec, selector, url, article = {}) => {
    if (!current(exec)) throw new Error('The selected browser is no longer authorized for this task.');
    let seen = attempts.get(exec.agent);
    if (!seen) attempts.set(exec.agent, seen = new Set());
    const keys = [withoutHash(url), ...(article.doi ? [String(article.doi).toLowerCase()] : [])];
    if (keys.some(key => seen.has(key)) || seen.size + keys.length > 1000) return { clicked: false, reason: 'already-attempted-no-replay' };
    for (const key of keys) seen.add(key);
    return act(exec, 'click', { selector, url });
  };
  const collect = createAutoCollector({ ctx, settings, monitor, gate, identify, inspect, readArticle, listControls, transportCurrent: current, click, prepareSave,
    prepareTransfer: (exec, args) => host.prepareTransfer(exec, target, args) });
  const safeCandidates = found => found.candidates.filter(item => item && typeof item.selector === 'string' && typeof item.label === 'string').map(item => ({ selector: item.selector, label: item.label.slice(0, 160), primaryArticlePdf: item.primaryArticlePdf === true }));
  function task(exec) {
    exec?.signal?.throwIfAborted();
    if (!exec?.signal || !exec.agent?.id || exec.agent.session?.id !== exec.agent.id || monitor.disposed) throw new Error('A current DSH task and session are required.');
  }
  function request(exec, pin) {
    const value = requests.get(exec.agent);
    return value && pin && value.sessionId === pin.sessionId && value.target === pin.target ? value : null;
  }
  function inScope(plan, url) {
    const origin = publicUrl(url).origin;
    return plan.origins.has(origin) || Boolean(plan.doi && plan.rules.originalHostname(url));
  }
  async function articleAllowed(exec, page, plan) {
    const hostname = plan?.rules.originalHostname(page.url);
    if (!hostname || plan.rules.decide(page.url).action === 'redirect') return false;
    if (plan.landings.has(withoutHash(page.url))) return true;
    if (!plan.doi) return false;
    const metadata = await readArticle(exec, hostname, page.url);
    return metadata.articleEvidence === true && metadata.doi?.toLowerCase() === plan.doi;
  }
  async function beginAction(exec, args = {}) {
    await ready; task(exec);
    const pin = bind(exec);
    const held = gate.pending(exec);
    if (held) {
      const result = args.resume === true ? gateSummary(await gate.resume(exec)) : held;
      if (result.status === 'abandoned') requests.delete(exec.agent);
      return { stop: result };
    }
    if (!settings().enabled) return { stop: { status: 'disabled', saved: false } };
    return { target, pin };
  }
  register({ name: 'academic_proxy_status', description: 'Report the bundled Electron window state for this task without starting it or reading a page.', parameters: {}, isConcurrencySafe: () => true,
    async execute(_args, exec) { await ready; task(exec); const config = settings(), state = host.state(exec, target);
      const { enabled, ready: renameReady, mode, pending } = downloads.status();
      return { enabled: config.enabled, configured: Boolean(config.loginUrlScheme || config.proxiedUrlScheme), browser: { target, state: state.status, firstParty: true, automation: state.status === 'connected', ...(state.code ? { code: state.code } : {}) }, gate: gate.status(exec), autoDownloadEnabled: config.autoDownloadEnabled, renaming: { enabled, ready: renameReady, mode, pending } }; } });
  register({ name: 'academic_proxy_open', timeoutMs: 120_000, description: 'Open an approved academic HTTPS page in this task’s bundled Electron window. Only this operation can start a window; no pairing or alternate browser.',
    parameters: { url: { type: 'string', required: true }, newTab: { type: 'boolean' }, autoDownload: { type: 'boolean' } },
    async execute(args, exec) {
      const action = await beginAction(exec); if (action.stop) return action.stop;
      const plan = articleTarget(settings(), args.url);
      if (args.newTab === true) return manual('only-the-authorized-tab-can-be-used', { opened: false });
      let pin = action.pin;
      if (!pin) {
        const state = await host.ensure(exec, target);
        if (state.status !== 'connected' || !(pin = bind(exec)) || pin.sessionId !== state.sessionId) return { status: state.status, target, opened: false, saved: false, ...(state.code ? { code: state.code } : {}) };
      }
      const previous = request(exec, pin);
      const entry = { ...pin, ...plan, origins: new Set([...plan.landings].map(url => publicUrl(url).origin)) };
      const before = await identify(exec);
      if (!before) return manual('window-identity-unavailable', { opened: false });
      if (!before.empty && previous) {
        const prior = await inspect(exec);
        if (prior.kind !== 'ready') return block(exec, prior);
      } else if (!before.empty && !inScope(entry, before.url)) return manual('unexpected-window-location', { opened: false });
      const onLanding = !before.empty && withoutHash(before.url) !== withoutHash(plan.url) && Boolean(plan.rules.originalHostname(before.url)) && plan.rules.decide(before.url).action !== 'redirect' && (plan.landings.has(withoutHash(before.url)) || Boolean(plan.doi));
      requests.set(exec.agent, entry);
      let landed = before.url;
      if (!onLanding) {
        try {
          const opened = await act(exec, 'open', { url: plan.url });
          if (typeof opened?.url !== 'string' || (opened.opened !== true && opened.manual !== true)) { requests.delete(exec.agent); return manual('navigation-not-confirmed', { opened: false }); }
          landed = publicUrl(opened.url).href;
          if (!inScope(entry, landed)) return block(exec, { kind: 'external', url: landed });
          if (opened.manual === true && withoutHash(landed) === withoutHash(plan.url)) { requests.delete(exec.agent); return manual('navigation-not-confirmed', { opened: false }); }
        } catch (error) { if (!(error instanceof PageBlocked)) requests.delete(exec.agent); throw error; }
      }
      const page = await inspect(exec);
      if (page.kind !== 'ready') return block(exec, page);
       const observed = withoutHash(page.url);
       if (withoutHash(landed) !== observed || (observed !== withoutHash(plan.url) && !await articleAllowed(exec, page, entry))) {
         requests.delete(exec.agent);
         return manual('landing-page-not-confirmed', { opened: false });
       }
      const result = { status: 'opened', opened: true, target, proxied: plan.proxied, page: pageSummary(page), saved: false };
      if (args.autoDownload === false || !settings().autoDownloadEnabled) return result;
      if (!await articleAllowed(exec, page, entry)) return { ...result, collection: manual('landing-page-not-confirmed') };
      const collection = await duringCollection(() => collect(exec, page, plan.rules, plan.doi));
      return collection.gate ? gateSummary(collection) : { ...result, saved: collection.saved, collection };
    } });
  register({ name: 'academic_proxy_check', description: 'Check only the authorized tab; stop and ask the human on login or CAPTCHA. resume:true requests a real response, not automatic consent.',
    parameters: { resume: { type: 'boolean' } }, async execute(args, exec) {
      const { target, pin, stop } = await beginAction(exec, args); if (stop) return stop;
      if (!pin) return manual('window-not-connected', { target });
      if (!request(exec, pin)) return manual('open-an-academic-page-first');
      const page = await inspect(exec); return page.kind === 'ready' ? { status: 'checked', page: pageSummary(page), humanRequired: false } : block(exec, page);
    } });
  register({ name: 'academic_proxy_download', description: 'Use only the current article’s real visible PDF control. A click is not a saved file. Never fetch or guess a PDF URL.',
    parameters: { inspectOnly: { type: 'boolean' }, selector: { type: 'string' } }, async execute(args, exec) {
      const { target, pin, stop } = await beginAction(exec); if (stop) return stop;
      if (!pin) return manual('window-not-connected', { target });
      const plan = request(exec, pin); if (!plan) return manual('open-an-academic-page-first');
      const page = await inspect(exec); if (page.kind !== 'ready') return block(exec, page);
      if (!await articleAllowed(exec, page, plan) || page.readyState !== 'complete') return manual('article-or-landing-not-confirmed');
      if (!args.inspectOnly && !args.selector && settings().autoDownloadEnabled) return gateSummary(await duringCollection(() => collect(exec, page, plan.rules, plan.doi)));
      const article = await readArticle(exec, plan.rules.originalHostname(page.url), page.url);
      if (article.articleEvidence !== true || (!article.doi && !article.title)) return manual('article-identity-not-confirmed');
      const found = await listControls(exec, page.url), candidates = safeCandidates(found);
      if (args.inspectOnly || !args.selector) return { status: 'candidates', candidates, framesPresent: found.framesPresent === true, saved: false };
      const matches = candidates.filter(item => item.selector === args.selector && item.primaryArticlePdf);
       if (matches.length !== 1 || found.truncated !== false || found.ambiguous !== false || found.automaticSelector !== args.selector) return manual('choose-a-confirmed-primary-pdf');
      const latest = await inspect(exec); if (latest.kind !== 'ready') return block(exec, latest);
      if (latest.url !== page.url || latest.readyState !== 'complete' || !await identify(exec, page.url)) return manual('page-or-tab-changed');
       if (downloads.enabled()) { await downloads.tick(); if (!current(exec)) return manual('task-or-settings-changed'); downloads.remember(article); }
       const clicked = await click(exec, args.selector, page.url, article);
       if (clicked?.clicked !== true) return manual(clicked?.reason || 'click-not-confirmed');
      const after = await inspect(exec);
      return after.kind === 'ready' ? { status: 'clicked', clicked: true, saved: false } : block(exec, after);
    } });
}
