const names = new Map([['builtin-electron', 'electron'], ['chrome', 'chrome'], ['edge', 'edge']]);
const nativeName = value => names.get(value);
const sidebar = value => ['desktop-sidebar', 'web-panel-manual', 'sidebar', 'panel'].includes(value);

export function windowFailure(reason) {
  if (reason === 'task-window-not-open') return { status: 'window-unavailable', saved: false, reason, message: '本任务尚无浏览器会话。请用 academic_proxy_open 打开论文；不必更改浏览器设置。' };
  if (reason === 'task-window-unverified') return { status: 'window-unavailable', saved: false, reason, message: '无法核实活动标签属于当前任务的独立窗口。已停止操作，不会切换窗口或重复点击。请核对当前任务及标签，而不是重复选择浏览器。' };
  const hint = {
    'task-window-lost': '操作已发出，但随后无法确认原任务会话。请检查原窗口，不要再次打开论文或点击下载。',
    'browser-open-not-admitted': '当前任务没有打开浏览器的工具权限。请检查任务的工具限制和浏览器插件状态。',
    'browser-contract-unverified': '当前浏览器的打开接口不兼容。请检查浏览器插件版本。',
    'carrier-proof-unavailable': '浏览器未提供核对独立窗口所需的接口。请检查浏览器插件是否已加载且版本兼容。',
    'carrier-changed': '本次操作期间浏览器服务或窗口选择已改变。请先确认原任务的窗口。',
    'legacy-carrier-unverified': '旧版浏览器不能证明窗口归属，只能使用 autoDownload: false 浏览。',
    'physical-carrier-unverified': '浏览器未能确认实际窗口类型。请检查浏览器插件的运行状态。',
  }[reason];
  const message = hint || '本任务不能使用侧栏或个人窗口。请在 DSH 设置 → 浏览器选择独立 Electron 或 DSH 管理的 Edge / Chrome。若旧任务已绑定其他窗口，请使用新任务。';
  return { status: 'window-unavailable', saved: false, reason, message: `${message} 已停止操作，未确认保存；不要重复点击。` };
}

export function createWindowPolicy(ctx, getBrowser, family) {
  const selected = new WeakMap();
  // Status only: no tab URL, no authority to navigate, resume or click. All
  // actions still read a fresh scoped handle from the admitted browser tool.
  const verified = new WeakMap();
  function liveSession(exec) {
    const proof = verified.get(exec?.agent);
    if (!proof) return null;
    const state = selection(exec);
    try {
      return proof.owner === exec.agent.id && proof.service === state.service && proof.carrier === state.carrier
        && state.service.exists(proof.session) === true && nativeName(state.service.carrierNameForSession(proof.session)) === proof.carrier;
    } catch { return false; }
  }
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
    verified.delete(exec.agent);
    if (!identity || !exec?.agent?.id) return null;
    const state = selection(exec);
    if (state.mode === 'legacy-browse-only') return identity;
    if (state.mode !== 'independent-window') return null;
    const session = 'dsh-session:v1:' + encodeURIComponent(JSON.stringify([exec.agent.id, identity.sessionId]));
    try {
      if (state.service.exists(session) !== true || nativeName(state.service.carrierNameForSession(session)) !== state.carrier) return null;
      verified.set(exec.agent, { owner: exec.agent.id, service: state.service, carrier: state.carrier, session });
      return { ...identity, carrier: state.carrier };
    } catch { return null; }
  }
  return { selection, tab, liveSession };
}

export function excludedOpen(value) {
  return sidebar(value?.carrier) ? 'sidebar-unsupported' : value?.carrier === 'launched-user-profile' ? 'personal-window-not-controllable' : null;
}
