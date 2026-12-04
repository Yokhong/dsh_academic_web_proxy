import { defineTool } from '@deepseek-ai/dsh-tools';
import { SettingsStore } from './settings.js';
import { PaperDownloadMonitor } from './download-monitor.js';
import { registerFirstPartyTools } from './first-party-tools.js';
import { createElectronHost } from './electron-host.js';
import { createHandlers, installRoutes } from './routes.js';
import { resolveSettingsPath } from './host-context.js';

export const name = 'dsh-academic-web-proxy';
export const inject = ['tools', 'systemPrompt', 'profileContext'];

export function apply(ctx) {
  const store = new SettingsStore({ filePath: resolveSettingsPath(ctx) });
  const host = createElectronHost();
  let collectionHolds = 0;
  let disposed = false;
  const settings = () => store.get();
  const downloads = new PaperDownloadMonitor({ settings, allowed: () => !disposed && collectionHolds === 0 });
  let fingerprint;
  const monitor = {
    get disposed() { return disposed; }, get restricted() { return disposed || !settings().enabled; },
    configure() {
      const value = settings();
      const next = JSON.stringify([value.enabled, value.loginUrlScheme, value.proxiedUrlScheme, value.useDefaultHostnames, value.customHostnames]);
      if (fingerprint !== undefined && next !== fingerprint) host.revokeAll();
      fingerprint = next;
    },
    status() { return { mode: settings().enabled ? 'electron-only' : 'disabled', target: 'electron', firstParty: true, pending: [], renaming: downloads.status() }; },
  };
  const ready = store.load().then(() => { monitor.configure(); downloads.configure(); });
  ready.catch(() => ctx.logger?.warn?.('dsh-academic-web-proxy: settings unavailable.'));
  ctx.effect(() => {
    void ready.then(() => { if (!disposed) downloads.start(); }).catch(() => {});
    return async () => { disposed = true; await Promise.all([host.dispose(), downloads.stop()]); };
  });
  installRoutes(ctx, createHandlers({ store, monitor, downloads, ready }));
  const duringCollection = async operation => {
    collectionHolds++;
    try { await downloads.flight; return await operation(); }
    finally { collectionHolds--; }
  };
  registerFirstPartyTools(ctx, { monitor, downloads, settings, ready, host, defineTool, duringCollection });

  ctx.systemPrompt.section({
    name: 'tool:dsh-academic-web-proxy', order: 155,
    text: 'For an explicitly requested academic article use only the four academic_proxy tools. Open starts the bundled Electron window for this task; no pairing, external browser or personal profile is used. A running window is not a confirmed article. For browsing only set autoDownload:false. Never retry a denied or uncertain action or replace the window. At login or verification stop and ask the human to finish in the original window. Never enter credentials, simulate input, solve or bypass a challenge. check({resume:true}) requests a real human answer; it is not consent. Inspect or click only the actual visible primary PDF control. Never guess or fetch a PDF URL. Report saved only from a verified workspace receipt, not from a click or viewer.',
  });
}
