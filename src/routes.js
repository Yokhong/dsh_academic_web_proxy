import { DEFAULT_HOSTNAMES } from './default-hostnames.js';
import { isPanel, pickTarget } from './native-surfaces.js';

const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers });

export function createHandlers({ store, monitor, downloads, ready, browserStatus, hub, panels }) {
  const status = () => ({ ...monitor.status(), ...(browserStatus ? { toolCompatibility: browserStatus() } : {}) });
  const snapshot = () => ({ settings: store.get(), revision: store.revision, defaultHostnames: [...DEFAULT_HOSTNAMES], status: status() });
  const handle = fn => async request => {
    try { await ready; return await fn(request); }
    catch (error) {
      const status = error.statusCode ?? (error.code?.startsWith('SETTINGS_') ? 503 : 400);
      return json({ error: status === 503 ? '配置存储不可用；请检查插件配置文件和文件权限。' : error.message }, status);
    }
  };
  const surfaceAction = operation => handle(async request => {
    if (request.method !== 'POST') return json({ error: 'POST required.' }, 405);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return json({ error: 'JSON required.' }, 415);
    const origin = request.headers.get('origin'), site = request.headers.get('sec-fetch-site');
    if (origin && origin !== new URL(request.url).origin || site && !['same-origin','none'].includes(site)) return json({ error: 'Same-origin settings action required.' }, 403);
    const text = await request.text();
    if (text.length > 1024) return json({ error: 'Request too large.' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'Invalid settings action.' }, 400); }
    const config = store.get();
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['requestId','target','revision','sessionId'].includes(key)) || typeof body.requestId !== 'string' || !/^[a-f0-9]{32}$/.test(body.requestId)) return json({ error: 'Invalid request ID.' }, 400);
    if (!config.enabled || body.target !== pickTarget(config) || body.revision !== store.revision) return json({ error: 'Settings changed; reload and request again.' }, 409);
    if (body.sessionId !== undefined && (typeof body.sessionId !== 'string' || body.sessionId.length > 160)) return json({ error: 'Invalid session.' }, 400);
    try {
      if (operation === 'sidebar-link' && isPanel(body.target)) return json(panels.take(body.requestId, body.target, body.sessionId));
      if (operation === 'pairing' && !isPanel(body.target)) {
        const result = await hub.issue(body.requestId, body.target);
        if (store.revision !== body.revision || !store.get().enabled || pickTarget(store.get()) !== body.target) { hub.disconnect(body.requestId, body.target); return json({ error: 'Settings changed; request again.' }, 409); }
        if (!result || typeof result.code !== 'string') return json({ error: 'Pairing unavailable.' }, 409);
        return json({ code: result.code, ...(typeof result.url === 'string' ? {url:result.url} : {}) });
      }
      if (operation === 'disconnect' && !isPanel(body.target)) { await hub.disconnect(body.requestId, body.target); return json({ disconnected: true }); }
    } catch { return json({ error: 'Request expired, revoked, or does not match this surface.' }, 409); }
    return json({ error: 'Action unavailable on this surface.' }, 400);
  });
  return {
    ...(hub && panels ? { pairing: surfaceAction('pairing'), disconnect: surfaceAction('disconnect'), 'sidebar-link': surfaceAction('sidebar-link') } : {}),
    settings: handle(async request => {
      if (request.method === 'GET') return json(snapshot());
      const text = await request.text();
      if (text.length > 256_000) return json({ error: '配置内容过大。' }, 413);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: '需要 application/json。' }, 415);
      const body = JSON.parse(text);
      if (!body || typeof body !== 'object' || Array.isArray(body) || !Number.isSafeInteger(body.revision) || body.revision < 0) return json({ error: '缺少有效 revision，请重新载入配置。' }, 400);
      if (!Object.hasOwn(body, 'settings') || !body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) return json({ error: 'settings 必须为非空值的 JSON 对象。' }, 400);
      await store.save(body.settings, { revision: body.revision });
      monitor.configure();
      downloads?.configure();
      void Promise.resolve().then(() => downloads?.tick()).catch(() => {});
      void Promise.resolve().then(() => monitor.tick()).catch(() => {});
      return json(snapshot());
    }),
    status: handle(async () => json(status())),
    present: handle(async request => {
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: '需要 application/json。' }, 415);
      const text = await request.text();
      if (text.length > 1024) return json({ error: '请求过大。' }, 413);
      const { id } = JSON.parse(text);
      if (!Number.isSafeInteger(id) || id < 1) return json({ error: '无效页面编号。' }, 400);
      return json(await monitor.present(id));
    }),
  };
}

/** Host-owned API transport applies authentication and Host/Origin validation first. */
export function installRoutes(ctx, handlers) {
  ctx.inject(['connection'], host => {
    for (const [name, methods] of [['settings', ['GET', 'POST']], ['status', ['GET']], ['present', ['POST']], ['pairing', ['POST']], ['disconnect', ['POST']], ['sidebar-link', ['POST']]]) {
      if (!handlers[name]) continue;
      host.connection.fetch.register({ path: `/api/dsh-academic-web-proxy/${name}`, methods, requestBody: 'buffered', fetch: handlers[name] });
    }
  });
}
