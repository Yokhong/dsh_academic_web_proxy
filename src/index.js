import { defineTool } from '@deepseek-ai/dsh-tools';
import { SettingsStore } from './settings.js';
import { DesktopBridge } from './desktop-bridge.js';
import { ProxyMonitor } from './monitor.js';
import { PaperDownloadMonitor } from './download-monitor.js';
import { registerAcademicTools } from './tools.js';
import { prepareWorkspaceSave } from './workspace-save.js';
import { createHandlers, installRoutes } from './routes.js';
import { resolveSettingsPath, resolveWebUrl } from './host-context.js';
import { browserToolStatus, observeBrowserTools } from './browser-tools.js';
import { browserDependency, detectBrowser } from './browser-dependency.js';

export const name = 'dsh-academic-web-proxy';
export const inject = ['tools', 'systemPrompt', 'profileContext'];

export function apply(ctx) {
  const store = new SettingsStore({ filePath: resolveSettingsPath(ctx) });
  let server;
  let fileServices;
  let browserMetadata;
  ctx.inject(['browser'], available => available.effect(() => {
    const service = available.browser;
    browserMetadata = service;
    return () => { if (browserMetadata === service) browserMetadata = undefined; };
  }));
  ctx.inject(['workingDirectory', 'sandboxPolicy', 'fs'], available => available.effect(() => {
    fileServices = available;
    return () => { if (fileServices === available) fileServices = undefined; };
  }));
  ctx.inject(['webServer'], web => web.effect(() => {
    server = web.webServer;
    return () => { server = undefined; };
  }));
  let collecting = 0;
  const downloads = new PaperDownloadMonitor({ settings: () => store.get(), allowed: () => !monitor.restricted && collecting === 0 });
  const monitor = new ProxyMonitor({ bridge: new DesktopBridge({ profileUrl: () => resolveWebUrl(server), requireProfile: true }), settings: () => store.get(), downloads });
  const ready = store.load().then(() => { monitor.configure(); downloads.configure(); });
  ready.catch(() => ctx.logger?.warn?.('dsh-academic-web-proxy: settings unavailable; automatic proxy remains stopped.'));
  let disposed = false;
  ctx.effect(() => {
    void ready.then(() => { if (!disposed) { downloads.start(); monitor.start(); } }).catch(() => {});
    return async () => { disposed = true; await Promise.all([monitor.stop(), downloads.stop()]); };
  });
  const getDependency = () => detectBrowser(ctx.get('profileContext')?.dir);
  const browserStatus = async () => {
    const tools = browserToolStatus(ctx);
    const deferred = tools.available.includes('open') && Boolean(ctx.tools.get('dsh_browser_load_tools'));
    return { ...tools, dependency: browserDependency(await getDependency(), tools, deferred) };
  };
  installRoutes(ctx, createHandlers({ store, monitor, downloads, ready, browserStatus }));
  const pauseRenamer = async () => {
    collecting++;
    await downloads.flight?.catch(() => {});
    return () => { collecting--; };
  };
  registerAcademicTools(ctx, { monitor, downloads, settings: () => store.get(), ready, defineTool, pauseRenamer, getDependency, active: () => !disposed, getBrowser: () => browserMetadata,
    prepareSave: (_ctx, exec, config, paper, current) => {
      const services = fileServices;
      return services ? prepareWorkspaceSave(services, exec, config, paper, () => current() && fileServices === services)
        : { ready: false, reason: 'workspace-services-unavailable' };
    },
  });

  observeBrowserTools(ctx, monitor, ready);

  ctx.systemPrompt.section({
    name: 'tool:dsh-academic-web-proxy', order: 155,
    text: 'Academic proxy 0.2.4: start with academic_proxy_open. Relay any browserNotice in chat, including the detected version and next step. Never install or change settings automatically. On browser-tools-ready only, continue that call once next step (no navigation yet). Use only the selected task-owned standalone Electron or managed local Edge/Chrome. Never download in a DSH sidebar, switch carriers or change global settings. Legacy unverified carriers are browse-only. Click one visible article PDF control once; never fetch its URL, replay the click or operate native dialogs. At login or verification stop immediately in the SAME tab; never solve, simulate, retry or bypass. academic_proxy_check({resume:true}) requests a genuine human answer, not permission by itself. If awaiting-manual-save, show the target and message and STOP the paper task including later papers. Do not close the dialog or infer a reply. On a later human request to continue, use academic_proxy_check({resume:true}); only the file receipt proves saving. Explicit abandonment ends this item unsaved.',
  });
}
