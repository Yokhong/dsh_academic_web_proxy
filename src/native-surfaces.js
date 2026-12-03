import { randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { ProxyRules } from './proxy.js';

export const targets = Object.freeze(['dsh', 'sidebar', 'electron', 'edge-existing', 'chrome-existing']);
export const isPanel = target => target === 'dsh' || target === 'sidebar';
export function pickTarget(settings) {
  const value = settings.browserTarget === undefined ? 'dsh' : settings.browserTarget;
  if (!targets.includes(value)) throw new Error('Unsupported browser selection. No fallback.');
  return value;
}
export function publicUrl(input) {
  const invalid = () => new Error('Use an HTTP(S) academic page on a public hostname, without credentials or a custom port.');
  if (typeof input !== 'string' || input.length > 8192 || !/^https?:\/\//i.test(input) || /[\\\s\x00-\x1f\x7f]/u.test(input)) throw invalid();
  let url;
  try { url = new URL(input); } catch { throw invalid(); }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.username || url.password || url.port || isIP(host) || !/^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z][a-z\d-]+$/i.test(host) || /(?:^|\.)(?:localhost|local|localdomain|internal|intranet|lan|home|home\.arpa|corp|onion|invalid|localtest\.me|lvh\.me|nip\.io|sslip\.io|localhost\.direct)$/i.test(host)) throw invalid();
  url.hostname = host;
  return url;
}
export function articleTarget(settings, input) {
  const source = publicUrl(input);
  const rules = new ProxyRules(settings);
  const publisher = rules.originalHostname(source.href);
  let doi = '';
  if (['doi.org', 'dx.doi.org'].includes(source.hostname)) {
    try { doi = decodeURIComponent(source.pathname.slice(1)).toLowerCase(); } catch {}
    if (!/^10\.\d{4,9}\/[^\s\x00-\x1f]+$/u.test(doi)) doi = '';
  }
  if (!publisher && !doi) throw new Error('This page is not a configured publisher or DOI. No browser was opened.');
  const decision = rules.decide(source.href);
  if (decision.reason === 'https-downgrade') throw new Error('Refusing an HTTPS downgrade.');
  const destination = publicUrl(decision.action === 'redirect' ? decision.target : source.href);
  const landings = new Set([source.href.split('#')[0], destination.href.split('#')[0]]);
  if (settings.loginUrlScheme && settings.proxiedUrlScheme) {
    const direct = new ProxyRules({ ...settings, loginUrlScheme: '' }).decide(source.href);
    if (direct.action === 'redirect') landings.add(publicUrl(direct.target).href.split('#')[0]);
  }
  return { url: destination.href, source: source.href, publisher, doi, rules, landings, proxied: decision.action === 'redirect' || rules.isProxied(source.href) };
}

export function createPanelRequests({ now = Date.now } = {}) {
  const rows = new Map();
  let disposed = false;
  const remove = row => { if (rows.get(row.id) !== row) return; rows.delete(row.id); row.dispose?.(); };
  const prune = () => { for (const row of rows.values()) {
    try { row.owner.ctx.fiber.assertActive(); } catch { remove(row); continue; }
    if (row.signal.aborted || row.owner.session !== row.session || now() >= row.expiresAt) remove(row);
  } };
  return {
    open(exec, target, url) {
      exec.signal.throwIfAborted();
      if (disposed || !isPanel(target) || !exec.agent?.id || exec.agent.session?.id !== exec.agent.id || typeof exec.agent.ctx?.effect !== 'function' || typeof exec.agent.ctx?.fiber?.assertActive !== 'function') throw new Error('An active task is required.');
      exec.agent.ctx.fiber.assertActive();
      prune();
      for (const row of rows.values()) if (row.owner === exec.agent) remove(row);
      if (rows.size >= 64) throw new Error('Too many pending browser requests.');
      const row = { id: randomBytes(16).toString('hex'), owner: exec.agent, session: exec.agent.session, signal: exec.signal, target, url: publicUrl(url).href, expiresAt: now() + 120_000 };
      rows.set(row.id, row);
      try { row.dispose = exec.agent.ctx.effect(() => () => { if (rows.get(row.id) === row) rows.delete(row.id); }); } catch (error) { remove(row); throw error; }
      return { status: 'manual-surface', target, requestId: row.id, expiresInSeconds: 120, opened: false, saved: false };
    },
    take(id, target, sessionId) {
      prune();
      const row = rows.get(id);
      if (disposed || !row || row.target !== target || (target === 'sidebar' && sessionId !== row.owner.id) || (sessionId !== undefined && sessionId !== row.owner.id)) throw new Error('Request unavailable for this conversation or surface.');
      remove(row);
      return { url: row.url, target };
    },
    clear() { for (const row of rows.values()) remove(row); },
    dispose() { disposed = true; this.clear(); },
  };
}
