const http = require('node:http');

const LIMIT = 256 * 1024;
const TOKEN = /^[A-Za-z0-9_-]{43}$/u;
const OPERATIONS = new Set(['open', 'identity', 'inspect', 'href', 'metadata', 'controls', 'click']);

function parseCode(code) {
  if (typeof code !== 'string') throw new Error('invalid-code');
  const match = /^AP1:([1-9]\d{0,4}):([A-Za-z0-9_-]{43})$/u.exec(code.trim());
  if (!match || Number(match[1]) > 65535) throw new Error('invalid-code');
  return { port: Number(match[1]), secret: match[2] };
}

function bounded(value, depth = 0) {
  if (depth > 12) throw new Error('invalid-response');
  if (value && typeof value === 'object') {
    for (const entry of Object.values(value)) bounded(entry, depth + 1);
  }
  return value;
}

function requestLoopback(port, route, payload, signal) {
  return new Promise((resolve, reject) => {
    if (!Number.isInteger(port) || port < 1 || port > 65535) return reject(new Error('invalid-port'));
    if (!['/pair', '/next', '/result', '/disconnect'].includes(route)) return reject(new Error('invalid-route'));
    const body = JSON.stringify(bounded(payload));
    if (Buffer.byteLength(body) > LIMIT) return reject(new Error('response-too-large'));
    let settled = false, deadline;
    const finish = (error, value) => {
      if (settled) return;
      settled = true; clearTimeout(deadline);
      if (error) reject(error); else resolve(value);
    };
    const request = http.request({ hostname: '127.0.0.1', port, path: route, method: 'POST', agent: false, signal, maxHeaderSize: 8192,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, response => {
      if (response.statusCode !== 200 || (response.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
        finish(new Error('connection-refused')); response.destroy(); return;
      }
      let length = 0;
      const chunks = [];
      response.on('data', chunk => {
        length += chunk.length;
        if (length > LIMIT) { finish(new Error('response-too-large')); response.destroy(); }
        else chunks.push(chunk);
      });
      response.on('end', () => {
        try { finish(null, bounded(JSON.parse(Buffer.concat(chunks).toString('utf8')))); }
        catch { finish(new Error('invalid-response')); }
      });
      response.on('error', () => finish(new Error('connection-failed')));
      response.on('aborted', () => finish(new Error('connection-failed')));
    });
    deadline = setTimeout(() => { finish(new Error('connection-timeout')); request.destroy(); }, 5000);
    request.on('error', () => finish(new Error('connection-failed')));
    request.end(body);
  });
}

class PairingClient {
  constructor({ execute, request = requestLoopback, changed = () => {}, schedule = setTimeout, unschedule = clearTimeout }) {
    this.execute = execute;
    this.request = request;
    this.changed = changed;
    this.schedule = schedule;
    this.unschedule = unschedule;
    this.connection = null;
    this.connecting = false;
    this.generation = 0;
    this.timer = null;
  }

  async connect(code) {
    if (this.connection || this.connecting) throw new Error('already-connected');
    const { port, secret } = parseCode(code);
    this.connecting = true;
    const generation = ++this.generation;
    const abort = new AbortController();
    this.pendingAbort = abort;
    try {
      const response = await this.request(port, '/pair', { secret, target: 'electron' }, abort.signal);
      if (!TOKEN.test(response?.ticket ?? '')) throw new Error('pairing-failed');
      if (generation !== this.generation) {
        try { await this.request(port, '/disconnect', { ticket: response.ticket }, AbortSignal.timeout(5000)); } catch {}
        throw new Error('pairing-failed');
      }
      this.connection = { port, ticket: response.ticket, abort, seen: new Set(), generation };
      this.changed('connected');
      this.queue();
      return { connected: true };
    } finally {
      this.connecting = false;
      if (this.pendingAbort === abort) this.pendingAbort = null;
    }
  }

  queue() {
    if (!this.connection || this.timer !== null) return;
    this.timer = this.schedule(() => { this.timer = null; void this.poll(); }, 500);
  }

  async poll() {
    const connection = this.connection;
    if (!connection) return;
    if (this.polling) { this.queue(); return; }
    this.polling = true;
    try {
      const response = await this.request(connection.port, '/next', { ticket: connection.ticket }, connection.abort.signal);
      if (this.connection !== connection) return;
      const command = response?.command;
      if (command !== null) {
        if (!command || typeof command.id !== 'string' || !/^[A-Za-z0-9:_-]{1,128}$/u.test(command.id) || !OPERATIONS.has(command.op)
          || !command.args || typeof command.args !== 'object' || Array.isArray(command.args) || connection.seen.has(command.id) || connection.seen.size >= 512) throw new Error('invalid-command');
        connection.seen.add(command.id);
        let value, ok = true;
        try { value = bounded(await this.execute(command.op, command.args)); }
        catch { ok = false; value = 'operation-failed'; }
        if (this.connection !== connection) return;
        const acknowledgement = await this.request(connection.port, '/result', { ticket: connection.ticket, id: command.id, ok, value }, connection.abort.signal);
        if (acknowledgement?.ok !== true) throw new Error('invalid-acknowledgement');
      }
      if (this.connection === connection) this.queue();
    } catch {
      if (this.connection === connection) { await this.disconnect(); this.changed('disconnected-error'); }
    } finally { this.polling = false; }
  }

  async disconnect() {
    ++this.generation;
    this.pendingAbort?.abort();
    if (this.timer !== null) { this.unschedule(this.timer); this.timer = null; }
    const connection = this.connection;
    this.connection = null;
    connection?.abort.abort();
    this.changed('disconnected');
    if (connection) {
      try { await this.request(connection.port, '/disconnect', { ticket: connection.ticket }, AbortSignal.timeout(5000)); } catch {}
    }
  }
}

module.exports = { PairingClient, parseCode, requestLoopback, OPERATIONS };
