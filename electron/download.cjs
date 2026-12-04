const fs = require('node:fs');
const path = require('node:path');

const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[1-5][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/iu;
const MAX_PDF_BYTES = 64 * 1024 * 1024;

function directoryIdentity(directory, empty = false) {
  if (typeof directory !== 'string' || !path.isAbsolute(directory) || path.resolve(directory) !== directory || !/^\.academic-electron-[a-f\d-]{36}$/iu.test(path.basename(directory)) || !UUID.test(path.basename(directory).slice(19))) throw new Error('download-directory-refused');
  if (fs.realpathSync(directory) !== directory) throw new Error('download-directory-refused');
  let cursor = directory;
  while (true) {
    const info = fs.lstatSync(cursor);
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('download-directory-refused');
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  const identity = fs.lstatSync(directory);
  if (empty && fs.readdirSync(directory).length) throw new Error('download-directory-refused');
  return { dev: identity.dev, ino: identity.ino };
}

function createDownloadManager({ page, pageSession, publicHttps, now = Date.now, schedule = setTimeout, cancelTimer = clearTimeout, clickTimeout = 3000, transferTimeout = 120000, cancelTimeout = 2000 }) {
  let current = null;
  let disposed = false;
  const transactions = new Set();
  const sameDirectory = transfer => {
    const identity = directoryIdentity(transfer.directory);
    if (identity.dev !== transfer.identity.dev || identity.ino !== transfer.identity.ino) throw new Error('download-directory-changed');
  };
  const stop = (state = 'cancelled') => {
    if (!current || ['completed', 'failed', 'cancelled'].includes(current.state)) return;
    current.state = state;
    cancelTimer(current.timer);
    try { current.item?.cancel(); } catch {}
  };
  const expire = () => {
    if (current && ['armed', 'active'].includes(current.state) && now() > current.deadline) stop('failed');
  };
  const verifiedFile = transfer => {
    sameDirectory(transfer);
    const file = path.join(transfer.directory, 'document.pdf');
    const info = fs.lstatSync(file);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size < 14 || info.size > MAX_PDF_BYTES) return false;
    const descriptor = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
      const opened = fs.fstatSync(descriptor);
      if (opened.dev !== info.dev || opened.ino !== info.ino || opened.size !== info.size) return false;
      const header = Buffer.alloc(8);
      const tail = Buffer.alloc(Math.min(info.size, 2048));
      fs.readSync(descriptor, header, 0, header.length, 0);
      fs.readSync(descriptor, tail, 0, tail.length, info.size - tail.length);
      return /^%PDF-1\.[0-9]|^%PDF-2\.0/u.test(header.toString('ascii')) && /%%EOF\s*$/u.test(tail.toString('latin1'));
    } finally { fs.closeSync(descriptor); }
  };
  const refuse = (event, item) => { event.preventDefault(); try { item.cancel(); } catch {} };
  const willDownload = (event, item, contents) => {
    expire();
    const transfer = current;
    try {
      const chain = item.getURLChain();
      const total = item.getTotalBytes();
      if (disposed || !transfer || transfer.state !== 'armed' || !transfer.clicking || contents !== page || page.getURL() !== transfer.url || !Array.isArray(chain) || !chain.length || chain.length > 16 || chain[0] !== transfer.destination || !chain.every(publicHttps) || item.getURL() !== chain.at(-1) || item.getMimeType().toLowerCase() !== 'application/pdf' || !Number.isSafeInteger(total) || total < 0 || total > MAX_PDF_BYTES) {
        refuse(event, item);
        if (transfer?.clicking || transfer?.state === 'active') stop('failed');
        return;
      }
      sameDirectory(transfer);
      if (fs.readdirSync(transfer.directory).length) throw new Error('download-directory-refused');
      transfer.state = 'active';
      transfer.item = item;
      transfer.clicking = false;
      cancelTimer(transfer.timer);
      transfer.deadline = now() + transferTimeout;
      transfer.timer = schedule(() => stop('failed'), transferTimeout);
      item.setSavePath(path.join(transfer.directory, 'document.pdf'));
      item.on('updated', (_event, state) => {
        if (current !== transfer || transfer.state !== 'active') return;
        try {
          sameDirectory(transfer);
          const received = item.getReceivedBytes();
          if (state !== 'progressing' || !Number.isSafeInteger(received) || received < 0 || received > MAX_PDF_BYTES || item.getTotalBytes() > MAX_PDF_BYTES) stop('failed');
        } catch { stop('failed'); }
      });
      item.once('done', (_event, state) => {
        transfer.itemDone = true;
        if (current !== transfer || transfer.state !== 'active') return;
        cancelTimer(transfer.timer);
        try {
          transfer.nativeDone = state === 'completed' && verifiedFile(transfer);
          if (!transfer.nativeDone) transfer.state = 'failed';
          else if (transfer.clickConfirmed) transfer.state = 'completed';
        } catch { transfer.state = 'failed'; }
      });
    } catch { refuse(event, item); stop('failed'); }
  };
  pageSession.on('will-download', willDownload);
  return {
    arm({ id, directory, url }) {
      expire();
      if (disposed || current && (!['failed', 'cancelled', 'completed'].includes(current.state) || current.item && !current.itemDone) || transactions.has(id) || transactions.size >= 1000 || !UUID.test(id) || !publicHttps(url) || page.getURL() !== url) throw new Error('download-refused');
      const identity = directoryIdentity(directory, true);
      current = { id, directory, identity, url, state: 'armed', clicking: false, deadline: now() + 30000 };
      transactions.add(id);
      current.timer = schedule(() => stop('failed'), 30000);
      return { armed: true };
    },
    beginClick(url, destination) {
      expire();
      if (!current || current.state !== 'armed') return false;
      if (current.clickIssued || url !== current.url || page.getURL() !== url || !publicHttps(destination)) { stop('failed'); throw new Error('download-refused'); }
      try { sameDirectory(current); } catch (error) { stop('failed'); throw error; }
      current.destination = destination;
      current.clickIssued = true;
      current.clicking = true;
      current.deadline = now() + clickTimeout;
      cancelTimer(current.timer);
      current.timer = schedule(() => stop('failed'), clickTimeout);
      return true;
    },
    clicked(success) {
      if (!success) { stop('failed'); return; }
      if (!current || !['armed', 'active'].includes(current.state)) return;
      current.clickConfirmed = true;
      if (current.nativeDone) current.state = 'completed';
    },
    changed(url, committed) {
      if (!current || !['armed', 'active'].includes(current.state)) return;
      if (!committed && current.clicking && url === current.destination) return;
      stop('cancelled');
    },
    state({ id }) { expire(); if (!current || current.id !== id) throw new Error('download-refused'); return { state: current.state }; },
    async cancel({ id }) {
      if (!current || current.id !== id) throw new Error('download-refused');
      const transfer = current;
      if (!transfer.item || transfer.itemDone) { stop('cancelled'); return { cancelled: true }; }
      await new Promise((resolve, reject) => {
        let timer;
        const finished = () => { clearTimeout(timer); transfer.item.removeListener('done', finished); resolve(); };
        transfer.item.once('done', finished);
        timer = setTimeout(() => { transfer.item.removeListener('done', finished); reject(new Error('download-cancel-unconfirmed')); }, cancelTimeout);
        stop('cancelled');
        if (transfer.itemDone) finished();
      });
      return { cancelled: true };
    },
    dispose() { disposed = true; stop('cancelled'); }
  };
}

module.exports = { createDownloadManager, directoryIdentity, UUID, MAX_PDF_BYTES };
