import { sameTab } from './task-browser.js';

// Only for binding an already blocked browser receipt. This projection cannot
// authorize an article visit, a download, or a change to a different tab.
function matchesReceipt(receipt, tab) {
  if (!tab || !receipt || receipt === tab.url) return Boolean(tab);
  if (!tab.carrier || tab.prefix !== 'dsh_browser_') return false;
  try {
    const projected = new URL(tab.url);
    projected.hash = '';
    for (const key of [...projected.searchParams.keys()]) projected.searchParams.set(key, '[redacted]');
    return projected.href === receipt;
  } catch { return false; }
}

export function createHandoff({ identify, inspect, answer, options }) {
  const holds = new Map();
  const view = hold => ({ status: 'human-required', humanRequired: true, saved: false, kind: hold.kind,
    ...(hold.tab ? { message: '请亲自在原标签页完成登录或人机验证，然后要求继续。' }
      : { reason: 'original-tab-unverified', message: '无法核实原标签，任务保持暂停。请勿重复登录、导航或点击下载。' }) });
  function pending(exec) { const hold = holds.get(exec?.agent?.id); return hold ? view(hold) : null; }
  async function block(exec, page, fromReceipt = false) {
    const key = exec.agent?.id;
    if (!key) throw new Error('无法绑定到当前任务；不继续操作。');
    if (holds.has(key)) return view(holds.get(key));
    const hold = { agent: exec.agent, kind: page.kind, tab: null, busy: false };
    holds.set(key, hold);
    exec.agent.ctx?.effect?.(() => () => { if (holds.get(key) === hold) holds.delete(key); });
    const tab = await identify(exec, fromReceipt ? undefined : page.url || undefined);
    if (tab && (!fromReceipt || matchesReceipt(page.url, tab))) {
      const { prefix, sessionId, tabId, carrier } = tab;
      hold.tab = { prefix, sessionId, tabId, carrier };
    }
    return view(hold);
  }
  async function resume(exec) {
    const key = exec.agent?.id, hold = holds.get(key);
    if (!hold || hold.agent !== exec.agent || hold.busy) return pending(exec);
    hold.busy = true;
    try {
      if (!hold.tab || !sameTab(hold.tab, await identify(exec))) return view(hold);
      const decision = await answer(exec, { kind: hold.kind, allowAbandonment: options().allowSkipBlockedPage === true });
      if (decision === 'abandon' && options().allowSkipBlockedPage === true) {
        holds.delete(key); return { status: 'abandoned', humanRequired: false, saved: false, accessGranted: false };
      }
      if (decision !== 'done' || !sameTab(hold.tab, await identify(exec))) return view(hold);
      const page = await inspect(exec);
      if (page.kind !== 'ready' || !sameTab(hold.tab, await identify(exec, page.url))) return view(hold);
      holds.delete(key);
      return { status: 'resumed', page, humanRequired: false, saved: false, message: '已核对原标签；本次交接到此结束，未重复导航或点击。' };
    } finally { hold.busy = false; }
  }
  return { pending, block, resume };
}
