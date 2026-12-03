const OPERATIONS = new Map([['open', ['url']], ['inspect', []], ['identity', []], ['href', []], ['metadata', ['hostname']], ['controls', []], ['click', ['selector', 'url']]]);

export function parsePairCode(code) {
  const match = typeof code === 'string' && code.trim().match(/^AP1:([1-9]\d{0,4}):([A-Za-z0-9_-]{43})$/u);
  if (!match || Number(match[1]) > 65535) throw new Error('invalid-pair-code');
  return { origin: `http://127.0.0.1:${match[1]}`, secret: match[2] };
}

export function publicPageUrl(value) {
  if (typeof value !== 'string' || !value || value.length > 4096 || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)) return null;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase().replace(/\.$/u, '');
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.port || !host.includes('.') || /[:\[\]]/u.test(host) || /^[\d.]+$/u.test(host)) return null;
    if (/(?:^|\.)(?:localhost|local|internal|intranet|home|lan|corp|onion|invalid)$/u.test(host) || /(?:^|\.)(?:localtest\.me|lvh\.me|nip\.io|sslip\.io|localhost\.direct)$/u.test(host)) return null;
    return parsed;
  } catch { return null; }
}

export function validCommand(command) {
  if (!command || typeof command !== 'object' || Array.isArray(command) || Object.keys(command).some(key => !['id', 'op', 'args'].includes(key))) return false;
  if (typeof command.id !== 'string' || !/^[A-Za-z0-9:_-]{1,128}$/u.test(command.id) || !OPERATIONS.has(command.op)) return false;
  const fields = OPERATIONS.get(command.op);
  if (!command.args || typeof command.args !== 'object' || Array.isArray(command.args) || Object.keys(command.args).length !== fields.length) return false;
  return fields.every(key => typeof command.args[key] === 'string' && command.args[key].length <= (key === 'selector' ? 2048 : 4096));
}

export function createPairClient({ fetchImpl = globalThis.fetch, execute, onState = () => {}, intervalMs = 500, requestTimeoutMs = 15000, schedule = setTimeout, cancel = clearTimeout } = {}) {
  if (typeof fetchImpl !== 'function' || typeof execute !== 'function' || !Number.isFinite(intervalMs) || intervalMs < 100 || !Number.isFinite(requestTimeoutMs) || requestTimeoutMs < 100) throw new Error('invalid-client-options');
  let phase = 'disconnected';
  let reason = '';
  let origin = '';
  let ticket = '';
  let target = '';
  let generation = 0;
  let timer;
  let controller;
  const seen = new Set();
  const state = () => ({ status: phase, reason, target });
  const update = (next, detail = '') => { phase = next; reason = detail; try { onState(state()); } catch {} };
  const request = async (base, path, body, signal, keepalive = false) => {
    const serialized = JSON.stringify(body);
    if (new TextEncoder().encode(serialized).byteLength > 131072) throw new Error('payload-too-large');
    const timeout = AbortSignal.timeout(requestTimeoutMs);
    const response = await fetchImpl(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: serialized, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer', signal: signal ? AbortSignal.any([signal, timeout]) : timeout, keepalive });
    if (!response.ok || !/^application\/json(?:\s*;|$)/iu.test(response.headers.get('content-type') || '')) throw new Error('connection-refused');
    if (Number(response.headers.get('content-length')) > 131072 || !response.body?.getReader) throw new Error('response-too-large');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let text = '';
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 131072) { await reader.cancel(); throw new Error('response-too-large'); }
        text += decoder.decode(chunk.value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    let value;
    try { value = JSON.parse(text); } catch { throw new Error('invalid-response'); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid-response');
    return value;
  };
  const disconnect = async (detail = '') => {
    const previous = { origin, ticket };
    generation++;
    if (timer !== undefined) cancel(timer);
    timer = undefined;
    controller?.abort();
    controller = undefined;
    origin = ''; ticket = ''; target = ''; seen.clear();
    update('disconnected', detail);
    if (previous.ticket) {
      try { await request(previous.origin, '/disconnect', { ticket: previous.ticket }, undefined, true); } catch {}
    }
  };
  const poll = async current => {
    if (current !== generation || phase !== 'connected') return;
    try {
      const next = await request(origin, '/next', { ticket }, controller.signal);
      if (current !== generation) return;
      if (!Object.hasOwn(next, 'command')) throw new Error('invalid-response');
      if (next.command !== null) {
        const command = next.command;
        if (!validCommand(command) || seen.has(command.id) || seen.size >= 1000) throw new Error('invalid-command');
        seen.add(command.id);
        let value;
        let ok = true;
        const actionSignal = AbortSignal.any([controller.signal, AbortSignal.timeout(requestTimeoutMs)]);
        let abortAction;
        try {
          value = await Promise.race([
            Promise.resolve().then(() => { actionSignal.throwIfAborted(); return execute(command.op, command.args, { signal: actionSignal }); }),
            new Promise((resolve, reject) => { abortAction = () => reject(new Error('action-aborted')); actionSignal.addEventListener('abort', abortAction, { once: true }); })
          ]);
        } catch { ok = false; value = 'page-action-refused'; }
        finally { if (abortAction) actionSignal.removeEventListener('abort', abortAction); }
        if (current !== generation) return;
        if (actionSignal.aborted) { await disconnect('action-stopped'); return; }
        if (value === undefined) { ok = false; value = 'page-action-refused'; }
        const result = await request(origin, '/result', { ticket, id: command.id, ok, value }, controller.signal);
        if (result.ok !== true) throw new Error('invalid-response');
      }
      if (current === generation && phase === 'connected') timer = schedule(() => poll(current), intervalMs);
    } catch {
      if (current === generation) await disconnect('connection-stopped');
    }
  };
  const connect = async (code, requestedTarget) => {
    if (phase !== 'disconnected' || !['edge-existing', 'chrome-existing', 'electron'].includes(requestedTarget)) throw new Error('connection-not-available');
    const parsed = parsePairCode(code);
    const current = ++generation;
    controller = new AbortController();
    target = requestedTarget;
    update('connecting');
    try {
      const result = await request(parsed.origin, '/pair', { secret: parsed.secret, target }, controller.signal);
      if (current !== generation) {
        if (typeof result.ticket === 'string' && /^[A-Za-z0-9_-]{43}$/u.test(result.ticket)) {
          try { await request(parsed.origin, '/disconnect', { ticket: result.ticket }, undefined, true); } catch {}
        }
        throw new Error('connection-stopped');
      }
      if (typeof result.ticket !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(result.ticket)) throw new Error('invalid-response');
      origin = parsed.origin; ticket = result.ticket;
      update('connected');
      timer = schedule(() => poll(current), 0);
      return state();
    } catch {
      if (current === generation) await disconnect('connection-refused');
      throw new Error('connection-refused');
    }
  };
  return Object.freeze({ connect, disconnect, state });
}
