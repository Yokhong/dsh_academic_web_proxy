import { defineTool } from '@deepseek-ai/dsh-tools';
import { SettingsStore } from './settings.js';
import { PaperDownloadMonitor } from './download-monitor.js';
import { registerFirstPartyTools } from './first-party-tools.js';
import { createNativeHub } from './native-hub.js';
import { createPanelRequests, pickTarget } from './native-surfaces.js';
import { createHandlers, installRoutes } from './routes.js';
import { resolveSettingsPath } from './host-context.js';

export const name = 'dsh-academic-web-proxy';
export const inject = ['tools', 'systemPrompt', 'profileContext'];

export function apply(ctx) {
  const store = new SettingsStore({ filePath: resolveSettingsPath(ctx) });
  const hub = createNativeHub();
  const panels = createPanelRequests();
  let collectionHolds = 0;
  let disposed = false;
  const settings = () => store.get();
  const downloads = new PaperDownloadMonitor({ settings, allowed: () => !disposed && collectionHolds === 0 });
  let fingerprint;
  const monitor = {
    get disposed() { return disposed; }, get restricted() { return disposed || !settings().enabled; },
    configure() {
      const value = settings();
      const next = JSON.stringify([value.enabled, pickTarget(value), value.loginUrlScheme, value.proxiedUrlScheme, value.useDefaultHostnames, value.customHostnames]);
      if (fingerprint !== undefined && next !== fingerprint) { hub.revokeAll(); panels.clear(); }
      fingerprint = next;
    },
    status() { const value = settings(); return { mode: value.enabled ? 'first-party' : 'disabled', target: pickTarget(value), firstParty: true, pending: [], renaming: downloads.status() }; },
    async tick() {}, async present() { return { presented: false, reason: 'use-the-original-authorized-tab' }; },
  };
  const ready = store.load().then(() => { monitor.configure(); downloads.configure(); });
  ready.catch(() => ctx.logger?.warn?.('dsh-academic-web-proxy: settings unavailable.'));
  ctx.effect(() => {
    void ready.then(() => { if (!disposed) downloads.start(); }).catch(() => {});
    return async () => { disposed = true; panels.dispose(); await Promise.all([hub.dispose(), downloads.stop()]); };
  });
  installRoutes(ctx, createHandlers({ store, monitor, downloads, ready, hub, panels }));
  const duringCollection = async operation => {
    collectionHolds++;
    try { await downloads.flight; return await operation(); }
    finally { collectionHolds--; }
  };
  registerFirstPartyTools(ctx, { monitor, downloads, settings, ready, hub, panels, defineTool, duringCollection });

  ctx.systemPrompt.section({
    name: 'tool:dsh-academic-web-proxy', order: 155,
    text: 'Academic proxy: use only the four academic_proxy tools and the user-selected first-party surface. A request ID is not an opened page. For pairing-required, give the public request ID to the user, who redeems it in plugin Settings and connects the chosen browser themselves. Never request, view, copy, or enter the private pairing code in chat or automate Settings. For manual-surface the user opens that request in the plugin panel; no page read or click is available. Never use another browser, switch profiles, create a replacement profile or replay a denied or uncertain action. On login or CAPTCHA stop in that original tab. Never enter credentials, simulate input, solve, retry or bypass a challenge. check({resume:true}) asks a real human and is not itself confirmation. For browse-only pass autoDownload:false. Inspect or click only actual article PDF controls; never direct-fetch or guess links. Report a workspace save only on a verified saved receipt, not on a click or viewer opening.',
  });
}
