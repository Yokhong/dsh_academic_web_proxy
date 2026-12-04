const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createElectronSurface } = require('./surface.cjs');
const { attachParentChannel } = require('./ipc.cjs');

async function main(electron) {
  const { app } = electron;
  const unsafeSwitches = ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk', 'no-sandbox', 'disable-gpu-sandbox', 'no-zygote-sandbox', 'disable-web-security', 'ignore-certificate-errors', 'user-data-dir', 'allow-file-access-from-files', 'js-flags'];
  if (typeof process.send !== 'function' || !process.connected || !process.versions.electron || !Array.isArray(process.argv) || process.argv.some(argument => unsafeSwitches.includes(argument.replace(/^--?/, '').split('=', 1)[0])) || process.env.ELECTRON_DISABLE_SANDBOX || process.env.NODE_OPTIONS || process.env.ELECTRON_RUN_AS_NODE) throw new Error('secure-start-refused');
  if (app.commandLine.hasSwitch('allow-file-access-from-files')) app.commandLine.removeSwitch('allow-file-access-from-files');
  if (unsafeSwitches.some(name => app.commandLine.hasSwitch(name))) throw new Error('secure-start-refused');
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'academic-proxy-electron-'));
  let channel;
  app.on('will-quit', () => {
    try { fs.rmSync(temporary, { recursive: true, force: true }); } catch {}
    channel?.closed();
  });
  app.setName('Academic Proxy Isolated Browser');
  app.setPath('userData', temporary);
  app.setPath('sessionData', temporary);
  app.setPath('crashDumps', temporary);
  app.setAppLogsPath(temporary);
  app.enableSandbox();
  app.on('certificate-error', (event, _contents, _url, _error, _certificate, callback) => { event.preventDefault(); callback(false); });
  app.on('login', (event, _contents, _details, _authInfo, callback) => { event.preventDefault(); callback(); });
  await app.whenReady();
  if (!process.connected) { app.quit(); throw new Error('parent-channel-required'); }
  const { academicPageAction } = await import(pathToFileURL(path.join(__dirname, 'page-action.js')));
  const surface = createElectronSurface(electron, { pageAction: academicPageAction, onClosed: () => app.quit() });
  channel = attachParentChannel(process, surface, { onClosed: () => app.quit() });
  let quitting = false, cleaning = false;
  app.on('before-quit', event => {
    if (quitting) return;
    event.preventDefault();
    if (cleaning) return;
    cleaning = true;
    void surface.dispose().finally(() => { quitting = true; app.quit(); });
  });
  app.on('window-all-closed', () => app.quit());
  await surface.ready;
  channel.ready();
  return surface;
}

if (process.type === 'browser' && process.versions.electron) {
  const electron = require('electron');
  main(electron).catch(() => electron.app.exit(1));
}
module.exports = { main };
