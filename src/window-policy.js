const names = new Map([['builtin-electron', 'electron'], ['chrome', 'chrome'], ['edge', 'edge']]);
const nativeName = value => names.get(value);
const sidebar = value => ['desktop-sidebar', 'web-panel-manual', 'sidebar', 'panel'].includes(value);

export function windowFailure(reason) {
  return { status: 'window-unavailable', saved: false, reason, message: '已停止浏览器操作，未确认保存。请在 DSH 设置 → 浏览器选择独立 Electron 或本机 Edge / Chrome（DSH 管理的独立配置）。若本任务原来绑定侧栏或个人窗口，请在新任务中使用所选独立窗口；不要重复点击。' };
}

export function createWindowPolicy(ctx, getBrowser, family) {
  const selected = new WeakMap();
  const refused = reason => ({ mode: 'unavailable', reason, carrier: null });
  function probe(exec) {
    const prefix = family(exec);
    const definition = prefix && ctx.tools.get(prefix + 'open', exec?.agent, exec?.toolSet);
    if (!definition) return refused('browser-open-not-admitted');
    const schema = definition.parameters?.properties;
    const service = getBrowser();
    if (schema?.url?.type !== 'string' || schema?.newTab?.type !== 'boolean') return refused('browser-contract-unverified');
    if (!schema.surface && typeof service?.carrierNameForSession !== 'function' && !service?.openPanel) return { mode: 'legacy-browse-only', reason: 'legacy-carrier-unverified', carrier: null };
    if (!schema.surface?.enum?.includes('builtin') || typeof service?.carrierNameForSession !== 'function' || typeof service?.exists !== 'function') return refused('carrier-proof-unavailable');
    const physical = service.carrierNameForSession();
    const carrier = nativeName(physical);
    if (!carrier) return refused(sidebar(physical) ? 'sidebar-unsupported' : 'physical-carrier-unverified');
    return { mode: 'independent-window', carrier, service };
  }
  function selection(exec) {
    try {
      const next = probe(exec), previous = selected.get(exec);
      if (previous && (previous.mode !== next.mode || previous.service !== next.service || previous.carrier !== next.carrier)) return refused('carrier-changed');
      if (exec && next.mode !== 'unavailable') selected.set(exec, next);
      return next;
    } catch { return refused('carrier-proof-unavailable'); }
  }
  function tab(exec, identity) {
    if (!identity || !exec?.agent?.id) return null;
    const state = selection(exec);
    if (state.mode === 'legacy-browse-only') return identity;
    if (state.mode !== 'independent-window') return null;
    const session = 'dsh-session:v1:' + encodeURIComponent(JSON.stringify([exec.agent.id, identity.sessionId]));
    try {
      if (state.service.exists(session) !== true || nativeName(state.service.carrierNameForSession(session)) !== state.carrier) return null;
      return { ...identity, carrier: state.carrier };
    } catch { return null; }
  }
  return { selection, tab };
}

export function excludedOpen(value) {
  return sidebar(value?.carrier) ? 'sidebar-unsupported' : value?.carrier === 'launched-user-profile' ? 'personal-window-not-controllable' : null;
}
