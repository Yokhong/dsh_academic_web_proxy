const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('academicControl', Object.freeze({
  pair: code => ipcRenderer.invoke('academic-proxy:control', 'pair', code),
  disconnect: () => ipcRenderer.invoke('academic-proxy:control', 'disconnect'),
  navigate: url => ipcRenderer.invoke('academic-proxy:control', 'navigate', url),
  allowManualDownload: () => ipcRenderer.invoke('academic-proxy:control', 'manual-download'),
  onStatus: callback => { if (typeof callback === 'function') ipcRenderer.on('academic-proxy:status', (_event, value) => callback(value.status)); },
  onLocation: callback => { if (typeof callback === 'function') ipcRenderer.on('academic-proxy:location', (_event, value) => callback(value.origin)); },
}));
