const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createElectronSurface } = require('./surface.cjs');

async function main(electron) {
  const { app } = electron;
  const unsafeSwitches = ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk', 'no-sandbox', 'disable-gpu-sandbox', 'no-zygote-sandbox', 'disable-web-security', 'ignore-certificate-errors', 'user-data-dir', 'allow-file-access-from-files', 'js-flags'];
  if (!process.versions.electron || unsafeSwitches.some(name => app.commandLine.hasSwitch(name)) || process.env.ELECTRON_DISABLE_SANDBOX || process.env.NODE_OPTIONS) throw new Error('Use a supported official Electron runtime without unsafe launch flags.');
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'academic-proxy-electron-'));
  app.on('will-quit', () => { try { fs.rmSync(temporary, { recursive: true, force: true }); } catch {} });
  app.setName('Academic Proxy Isolated Browser');
  app.setPath('userData', temporary);
  app.setPath('sessionData', temporary);
  app.setPath('crashDumps', temporary);
  app.setAppLogsPath(temporary);
  app.enableSandbox();
  app.on('certificate-error', (event, _contents, _url, _error, _certificate, callback) => { event.preventDefault(); callback(false); });
  app.on('login', (event, _contents, _details, _authInfo, callback) => { event.preventDefault(); callback(); });
  await app.whenReady();
  const { academicPageAction } = await import(pathToFileURL(path.join(__dirname, '../browser-kit/page-agent.js')));
  const surface = createElectronSurface(electron, { pageAction: academicPageAction });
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
  return surface;
}

if (require.main === module) main(require('electron')).catch(() => { process.stderr.write('Academic Proxy could not start securely. No pairing credentials were logged.\n'); require('electron').app.quit(); });
module.exports = { main };
