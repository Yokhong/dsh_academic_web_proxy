const manual = (reason, extra = {}) => ({ status: 'manual-required', reason, saved: false, ...extra });
const sameTab = (before, after) => before && after && before.prefix === after.prefix && before.sessionId === after.sessionId && before.tabId === after.tabId && before.url === after.url;
const snapshot = config => JSON.stringify([config.browserTarget, config.enabled, config.autoDownloadEnabled, config.autoDownloadFolder, config.downloadDirectory, config.renameEnabled, config.namingFields, config.useDefaultHostnames, config.customHostnames, config.loginUrlScheme, config.proxiedUrlScheme]);

export function createAutoCollector({ ctx, settings, monitor, gate, identify, inspect, readArticle, listControls, transportCurrent = () => true, click, prepareSave }) {
  const attempts = new WeakMap();
  return async function collect(exec, page, rules, expectedDoi = '') {
    const config = settings();
    const originalHost = rules.originalHostname(page.url);
    if (!config.enabled || !config.autoDownloadEnabled) return { status: 'disabled', saved: false };
    if (!originalHost || new URL(page.url).port || rules.decide(page.url).action === 'redirect') return manual('publisher-page-not-confirmed');
    if (page.readyState !== 'complete') return manual('page-not-settled');
    const task = exec.agent;
    if (!task?.id) return manual('task-unavailable');
    const identity = await identify(exec, page.url);
    if (!identity) return manual('tab-unverified');
    const policy = snapshot(config);
    const isCurrent = () => !exec.signal.aborted && !monitor.disposed && !monitor.restricted && !gate.pending(exec) && transportCurrent(exec) && snapshot(settings()) === policy;
    if (!isCurrent()) return manual('settings-or-task-changed');
    const readMetadata = () => readArticle(exec, originalHost, page.url);
    const metadata = await readMetadata();
    if (metadata?.pageUrl !== page.url || metadata.articleEvidence !== true || (!metadata.title && !metadata.doi) || (expectedDoi && expectedDoi !== String(metadata.doi || '').toLowerCase())) return manual('article-identity-not-confirmed');
    const readControls = () => listControls(exec, page.url);
    function select(found) {
      if (found?.url !== page.url || found.truncated !== false || found.ambiguous !== false || typeof found.automaticSelector !== 'string' || !found.automaticSelector || !Array.isArray(found.candidates)) return null;
      const eligible = found.candidates.filter(item => item.automatic === true && item.primaryArticlePdf === true && !item.frame);
      return eligible.length === 1 && eligible[0].selector === found.automaticSelector ? eligible[0] : null;
    }
    const chosen = select(await readControls());
    if (!chosen) return manual('no-unique-primary-pdf');
    let seen = attempts.get(task);
    if (!seen) attempts.set(task, seen = new Set());
    const key = metadata.doi ? String(metadata.doi).toLowerCase() : page.url;
    if (seen.has(key)) return manual('already-attempted-no-replay');
    if (seen.size >= 500) return manual('task-collection-limit');
    if (!isCurrent()) return manual('settings-or-task-changed');
    const handle = await prepareSave(ctx, exec, config, metadata, { isCurrent });
    try {
      if (!handle?.ready) return manual('workspace-unavailable', { receipt: handle?.receipt ?? null });
      const latest = await inspect(exec);
      if (latest.kind !== 'ready') return gate.block(exec, latest);
      if (latest.url !== page.url || latest.readyState !== 'complete') return manual('page-changed');
      const again = await readMetadata();
      if (again?.pageUrl !== page.url || again.articleEvidence !== true || again.title !== metadata.title || again.doi !== metadata.doi) return manual('article-changed');
      const current = select(await readControls());
      if (!current || current.selector !== chosen.selector || current.label !== chosen.label || !sameTab(identity, await identify(exec, page.url))) return manual('control-or-tab-changed');
      const last = await inspect(exec);
      if (last.kind !== 'ready') return gate.block(exec, last);
      if (last.url !== page.url || last.readyState !== 'complete' || !handle.ready || !isCurrent() || seen.has(key)) return manual('page-or-policy-changed');
      seen.add(key);
      const clicked = await click(exec, chosen.selector, page.url, metadata);
      if (clicked?.challenge?.blocked === true) return gate.block(exec, { kind: 'challenge', url: clicked.url });
      if (clicked?.clicked !== true) return manual(clicked?.reason || 'click-not-confirmed');
      const afterClick = await inspect(exec);
      if (afterClick.kind !== 'ready') return gate.block(exec, afterClick);
      const receipt = await handle.collect();
      return { status: receipt.status, clicked: true, saved: receipt.status === 'saved' && receipt.saved === true, receipt };
    } finally { handle?.cancel?.(); }
  };
}
