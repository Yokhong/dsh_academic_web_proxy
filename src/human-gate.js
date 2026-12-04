import { randomUUID } from 'node:crypto';
import { callRegistered } from './dispatch.js';

const messages = {
  'zh-CN': {
    reason: '当前任务页面需要人工登录或安全验证。',
    instructions: '请在当前任务的原标签页手动完成登录或验证；完成后确认。不要关闭、切换或重新加载该页面。',
    question: '请在原标签页完成登录或验证，再选择处理结果。取消、跳过或未回答均保持阻止。',
    unidentified: '无法确认原标签页身份，不能自动恢复操作。请选择保持阻止；仅当你决定不再处理此页面时才选择放弃。',
    complete: '已在原标签页完成，重新检查', wait: '保持阻止，稍后处理', abandon: '放弃此受阻页面',
  },
  'zh-TW': {
    reason: '目前任務頁面需要人工登入或安全驗證。',
    instructions: '請在目前任務的原分頁手動完成登入或驗證；完成後確認。不要關閉、切換或重新載入該頁面。',
    question: '請在原分頁完成登入或驗證，再選擇處理結果。取消、略過或未回答均維持阻止。',
    unidentified: '無法確認原分頁身分，不能自動恢復操作。請選擇維持阻止；僅當你決定不再處理此頁面時才選擇放棄。',
    complete: '已在原分頁完成，重新檢查', wait: '維持阻止，稍後處理', abandon: '放棄此受阻頁面',
  },
  'en-US': {
    reason: 'The current task page requires human login or security verification.',
    instructions: 'Complete login or verification manually in the original tab of this task, then confirm. Do not close, switch or reload that page.',
    question: 'Complete login or verification in the original tab, then choose the outcome. Cancellation, skipping or no answer keeps this page blocked.',
    unidentified: 'The original tab identity cannot be verified, so automation cannot resume. Keep it blocked unless you decide to abandon this page.',
    complete: 'Completed in the original tab; check again', wait: 'Keep blocked; handle later', abandon: 'Abandon this blocked page',
  },
};

const taskKey = exec => typeof exec?.agent?.id === 'string' && exec.agent.id.trim() ? exec.agent.id : null;
const validIdentity = identity => Boolean(identity && ['sessionId', 'tabId', 'url'].every(field => typeof identity[field] === 'string' && identity[field].length > 0) && identity.prefix === 'academic-native');
const sameTab = (left, right) => validIdentity(left) && validIdentity(right) && ['sessionId', 'tabId', 'prefix'].every(field => left[field] === right[field]);

export function createHumanGate(ctx, { settings, inspect, identify }) {
  const records = new Map();
  const disposedAgents = new WeakSet();
  let disposed = false;
  const release = (key, record) => {
    record.lifecycleActive = false;
    if (records.get(key) === record) records.delete(key);
    record.dispose?.();
  };
  ctx.effect?.(() => () => {
    disposed = true;
    for (const [key, record] of records) release(key, record);
  });
  const config = () => settings?.() ?? {};
  const status = exec => {
    const key = taskKey(exec);
    const record = key && records.get(key);
    if (!key) return { state: 'blocked', kind: 'challenge', reason: 'task-identity-unavailable', canResume: false, allowAbandonment: false };
    if (disposed || disposedAgents.has(exec.agent)) return { state: 'blocked', kind: record?.kind ?? 'challenge', reason: 'task-disposed', canResume: false, allowAbandonment: false };
    if (!record) return { state: 'clear', kind: null, reason: null, canResume: false, allowAbandonment: false };
    return { state: record.waiting ? 'awaiting-human' : 'blocked', kind: record.kind, reason: record.reason, canResume: validIdentity(record.identity), allowAbandonment: config().allowSkipBlockedPage === true };
  };
  const blocked = exec => ({ status: 'human-required', humanRequired: true, kind: status(exec).kind, gate: status(exec) });
  const pending = exec => status(exec).state !== 'clear' ? blocked(exec) : null;
  const available = (name, exec) => typeof ctx.tools?.get === 'function' && Boolean(ctx.tools.get(name, exec.agent, exec.toolSet));
  const readIdentity = async (exec, url) => {
    exec.signal.throwIfAborted();
    try {
      const identity = await identify(exec, url);
      exec.signal.throwIfAborted();
      return validIdentity(identity) && (!url || identity.url === url) ? { sessionId: identity.sessionId, tabId: identity.tabId, prefix: identity.prefix, url: identity.url } : null;
    } catch {
      exec.signal.throwIfAborted();
      return null;
    }
  };
  const handoff = async (exec, record) => {
    const active = () => !disposed && !disposedAgents.has(exec.agent) && records.get(taskKey(exec)) === record;
    if (!active()) return blocked(exec);
    if (record.waiting || record.binding) return blocked(exec);
    exec.signal.throwIfAborted();
    record.waiting = true;
    const stayBlocked = () => {
      record.waiting = false;
      return blocked(exec);
    };
    try {
      const wording = messages[config().language] ?? messages['zh-CN'];
      const canIdentify = validIdentity(record.identity) && sameTab(record.identity, await readIdentity(exec));
      if (validIdentity(record.identity) && !canIdentify) {
        record.reason = 'tab-changed';
        if (config().allowSkipBlockedPage !== true) return stayBlocked();
      }
      const askAvailable = available('ask_user_question', exec);
      if (!active()) return stayBlocked();
      let completed = false;
      let abandoned = false;
      if (askAvailable) {
        const questionId = `academic-human-${randomUUID()}`;
        const options = [...(canIdentify ? [{ label: wording.complete }] : []), { label: wording.wait }];
        if (config().allowSkipBlockedPage === true) options.push({ label: wording.abandon });
        const result = await callRegistered(ctx, exec, 'ask_user_question', { questions: [{ id: questionId, question: canIdentify ? wording.question : wording.unidentified, multi_select: false, options }] });
        const answer = result?.answers?.length === 1 && result.answers[0]?.id === questionId ? result.answers[0] : null;
        const explicit = result?.pending !== true && result?.cancelled !== true && result?.skipped !== true && result?.unavailable !== true && result?.challenge?.blocked !== true && result?.page?.challenge?.blocked !== true && !['pending', 'cancelled', 'canceled', 'skipped', 'unavailable'].includes(result?.status) && answer && Array.isArray(answer.selected) && answer.selected.length === 1 && !answer.custom;
        completed = Boolean(explicit && canIdentify && answer.selected[0] === wording.complete);
        abandoned = Boolean(explicit && config().allowSkipBlockedPage === true && answer.selected[0] === wording.abandon && options.some(option => option.label === wording.abandon));
      } else {
        record.reason = canIdentify ? 'human-tool-unavailable' : 'tab-identity-unavailable';
        return stayBlocked();
      }
      exec.signal.throwIfAborted();
      if (!active()) return stayBlocked();
      if (abandoned) {
        release(taskKey(exec), record);
        return { status: 'abandoned', humanRequired: false, kind: record.kind, gate: { state: 'abandoned', kind: record.kind, reason: 'explicit-human-abandonment', canResume: false, allowAbandonment: true } };
      }
      if (!completed) {
        record.reason = 'human-not-confirmed';
        return stayBlocked();
      }
      if (!sameTab(record.identity, await readIdentity(exec))) {
        record.reason = 'tab-changed';
        return stayBlocked();
      }
      const page = await inspect(exec);
      exec.signal.throwIfAborted();
      if (!page || page.kind !== 'ready' || page.readyState !== 'complete' || page.challenge?.blocked === true || typeof page.url !== 'string') {
        record.reason = 'page-still-blocked';
        if (['login', 'challenge'].includes(page?.kind)) record.kind = page.kind;
        return stayBlocked();
      }
      if (!sameTab(record.identity, await readIdentity(exec, page.url))) {
        record.reason = 'tab-changed';
        return stayBlocked();
      }
      if (!active()) return stayBlocked();
      release(taskKey(exec), record);
      return { status: 'resumed', humanRequired: false, kind: page.kind, page, gate: status(exec) };
    } catch {
      record.reason = 'human-check-failed';
      exec.signal.throwIfAborted();
      return stayBlocked();
    } finally {
      record.waiting = false;
    }
  };
  return {
    status, pending,
    async block(exec, page, identity) {
      exec.signal.throwIfAborted();
      if (pending(exec)) return blocked(exec);
      const key = taskKey(exec);
      const record = { kind: ['login', 'external'].includes(page?.kind) ? page.kind : 'challenge', reason: page?.kind === 'external' ? 'external-redirect-needs-human-review' : 'human-required', waiting: false, binding: true, identity: null, lifecycleActive: true };
      records.set(key, record);
      record.dispose = exec.agent.ctx?.effect?.(() => () => {
        if (record.lifecycleActive) {
          disposedAgents.add(exec.agent);
          if (records.get(key) === record) records.delete(key);
        }
      });
      try {
        record.identity = identity === undefined && typeof page?.url === 'string' ? await readIdentity(exec, page.url) : validIdentity(identity) && identity.url === page?.url ? { ...identity } : null;
      } finally {
        record.binding = false;
      }
      return handoff(exec, record);
    },
    async resume(exec) {
      exec.signal.throwIfAborted();
      const record = records.get(taskKey(exec));
      return record ? handoff(exec, record) : pending(exec) ?? { status: 'no-pending-gate', humanRequired: false, gate: status(exec) };
    },
  };
}
