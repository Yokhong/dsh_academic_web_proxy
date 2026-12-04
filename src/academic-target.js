import { isIP } from 'node:net';
import { ProxyRules } from './proxy.js';

export function publicUrl(input) {
  const invalid = () => new Error('Use an HTTPS academic page on a public hostname without credentials or a custom port.');
  if (typeof input !== 'string' || input.length > 4096 || !/^https:\/\//i.test(input) || /[\\\s\p{Cc}\p{Cf}\p{Cs}]/u.test(input)) throw invalid();
  let url;
  try { url = new URL(input); } catch { throw invalid(); }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.username || url.password || url.port || isIP(host) || !/^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z][a-z\d-]+$/i.test(host) || /(?:^|\.)(?:localhost|local|localdomain|internal|intranet|lan|home|home\.arpa|corp|onion|invalid|localtest\.me|lvh\.me|nip\.io|sslip\.io|localhost\.direct)$/i.test(host)) throw invalid();
  url.hostname = host;
  return url;
}

export function articleTarget(settings, input) {
  const source = publicUrl(input), rules = new ProxyRules(settings);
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
