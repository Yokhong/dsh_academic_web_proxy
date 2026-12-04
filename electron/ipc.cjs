const { argumentsFor } = require('./surface.cjs');
const { UUID } = require('./download.cjs');

function attachParentChannel(channel, surface, { onClosed = () => {} } = {}) {
  const seen = new Set();
  let closed = false;
  let busy = false;
  const send = value => {
    if (closed || channel.connected === false) return;
    try { channel.send(value, error => { if (error) void stop(); }); } catch { void stop(); }
  };
  const stop = async () => {
    if (closed) return;
    closed = true;
    channel.removeListener('message', receive);
    channel.removeListener('disconnect', stop);
    await surface.dispose();
    onClosed();
  };
  const receive = async message => {
    if (closed) return;
    let args;
    try {
      if (!message || typeof message !== 'object' || Array.isArray(message) || Object.keys(message).sort().join(',') !== 'args,id,op,type,v' || message.v !== 1 || message.type !== 'call' || typeof message.id !== 'string' || !UUID.test(message.id) || seen.has(message.id) || seen.size >= 10000 || busy || Buffer.byteLength(JSON.stringify(message), 'utf8') > 16384) throw new Error('invalid-protocol');
      args = argumentsFor(message.op, message.args);
    } catch { await stop(); return; }
    seen.add(message.id);
    busy = true;
    try {
      const value = await surface.execute(message.op, args);
      if (Buffer.byteLength(JSON.stringify(value) ?? '', 'utf8') > 131072) throw new Error('oversized-result');
      send({ v: 1, type: 'reply', id: message.id, ok: true, value });
    } catch {
      send({ v: 1, type: 'reply', id: message.id, ok: false, code: 'operation-refused' });
    } finally { busy = false; }
  };
  if (typeof channel.send !== 'function' || channel.connected === false) throw new Error('parent-channel-required');
  channel.on('message', receive);
  channel.on('disconnect', stop);
  return {
    ready() { send({ v: 1, type: 'ready' }); },
    closed() { send({ v: 1, type: 'closed' }); void stop(); },
    dispose: stop
  };
}

module.exports = { attachParentChannel };
