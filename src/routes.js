import { DEFAULT_HOSTNAMES } from './default-hostnames.js';

const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers });

export function createHandlers({ store, monitor, downloads, ready }) {
  const status = () => monitor.status();
  const snapshot = () => ({ settings: store.get(), revision: store.revision, defaultHostnames: [...DEFAULT_HOSTNAMES], status: status() });
  const handle = fn => async request => {
    try { await ready; return await fn(request); }
    catch (error) {
      const status = error.statusCode ?? (error.code?.startsWith('SETTINGS_') ? 503 : 400);
      return json({ error: status === 503 ? '配置存储不可用；请检查插件配置文件和文件权限。' : error.message }, status);
    }
  };
  return {
    settings: handle(async request => {
      if (request.method === 'GET') return json(snapshot());
      if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
      if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return json({ error: '需要 application/json。' }, 415);
      const origin = request.headers.get('origin'), site = request.headers.get('sec-fetch-site');
      if (origin && origin !== new URL(request.url).origin || site && !['same-origin', 'none'].includes(site)) return json({ error: '需要同源设置请求。' }, 403);
      const text = await request.text();
      if (text.length > 256_000) return json({ error: '配置内容过大。' }, 413);
      let body;
      try { body = JSON.parse(text); } catch { return json({ error: '配置请求必须为有效 JSON。' }, 400); }
      if (!body || typeof body !== 'object' || Array.isArray(body) || !Number.isSafeInteger(body.revision) || body.revision < 0) return json({ error: '缺少有效 revision，请重新载入配置。' }, 400);
      if (!Object.hasOwn(body, 'settings') || !body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) return json({ error: 'settings 必须为非空值的 JSON 对象。' }, 400);
      await store.save(body.settings, { revision: body.revision });
      monitor.configure?.();
      downloads?.configure();
      return json(snapshot());
    }),
    status: handle(async request => request.method === 'GET' ? json(status()) : json({ error: 'Method not allowed.' }, 405)),
  };
}

/** Host-owned API transport applies authentication and Host/Origin validation first. */
export function installRoutes(ctx, handlers) {
  ctx.inject(['connection'], host => {
    for (const [name, methods] of [['settings', ['GET', 'POST']], ['status', ['GET']]]) {
      if (!handlers[name]) continue;
      host.connection.fetch.register({ path: `/api/dsh-academic-web-proxy/${name}`, methods, requestBody: 'buffered', fetch: handlers[name] });
    }
  });
}
