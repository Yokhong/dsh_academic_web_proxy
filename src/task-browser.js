import { randomUUID } from 'node:crypto';
import { browserToolStatus } from './browser-tools.js';

const bound = new WeakMap();
const ended = new WeakSet();

export function familyFor(ctx, exec) {
  exec.signal.throwIfAborted();
  if (ended.has(exec)) throw new Error('The nested tool concluded this operation.');
  const family = browserToolStatus(ctx, exec.agent).prefix;
  if (bound.has(exec) && bound.get(exec) !== family) throw new Error('浏览器工具配置已改变；不会切换浏览器。');
  if (family) bound.set(exec, family);
  return family;
}

export async function dispatch(ctx, exec, name, args) {
  exec.signal.throwIfAborted();
  if (ended.has(exec) || !ctx.tools.get(name, exec.agent, exec.toolSet)) throw new Error('当前任务未提供此工具；不会绕过限制。');
  const callId = `${exec.callId}:academic:${randomUUID()}`;
  const batched = typeof ctx.tools.setExecutor === 'function' || typeof ctx.tools.setRoot === 'function';
  const answer = await ctx.tools.execute(batched ? {
    calls: [{ type: 'tool-call', id: callId, name, arguments: JSON.stringify(args) }], agent: exec.agent, toolSet: exec.toolSet, signal: exec.signal,
  } : { callId, rootCallId: exec.rootCallId, parent: exec.token, name, arguments: args, signal: exec.signal, agent: exec.agent });
  const result = batched ? answer?.results?.[0]?.result : answer;
  if (batched && (answer?.results?.length !== 1 || answer.results[0].callId !== callId || !result)) throw new Error('未收到与请求匹配的工具回执。');
  for (const context of answer?.additionalContexts ?? []) exec.deferContext?.(context);
  if (answer?.concluded === true || result?.concludesTurn === true) { ended.add(exec); exec.concludeTurn?.(); }
  if (!result || result.isError) throw new Error(result?.content?.filter(item => item.type === 'text').map(item => item.text).join('\n') || `${name} 未成功。`);
  exec.signal.throwIfAborted();
  return result.value;
}

const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 1024 && !/[\u0000-\u001f\u007f]/u.test(value);
const wire = 'dsh-tab:v1:';
export function decodeCurrentTab(value, owner, prefix, expectedUrl, fromSession = false, requireWire = false, allowBlank = false) {
  if (!validId(owner) || !Array.isArray(value?.tabs) || value.tabs.length > 1024) return null;
  const active = value.tabs.filter(tab => tab?.active === true);
  if (active.length !== 1) return null;
  const { id, url } = active[0];
  if (typeof id !== 'string' || id.length > 16000 || typeof url !== 'string' || (expectedUrl && url !== expectedUrl)) return null;
  if (!(allowBlank && (url === '' || url === 'about:blank'))) {
    let parsed;
    try { parsed = new URL(url); } catch { return null; }
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password || url.length > 8192) return null;
  }
  if (id.startsWith(wire)) {
    let parts;
    try { parts = JSON.parse(decodeURIComponent(id.slice(wire.length))); } catch { return null; }
    if (!Array.isArray(parts) || parts.length !== 3 || !parts.every(validId) || parts[0] !== owner || id !== wire + encodeURIComponent(JSON.stringify(parts))) return null;
    if (fromSession && value.session !== 'dsh-session:v1:' + encodeURIComponent(JSON.stringify(parts.slice(0, 2)))) return null;
    return { prefix, sessionId: parts[1], tabId: parts[2], url };
  }
  if (requireWire || id.startsWith('dsh-tab:') || !fromSession || !validId(value.session) || value.session.startsWith('dsh-session:') || !validId(id)) return null;
  return { prefix, sessionId: value.session, tabId: id, url };
}

export function identityReader(ctx) {
  return async (exec, expectedUrl, requireWire = false, allowBlank = false) => {
    const prefix = familyFor(ctx, exec);
    if (!prefix || !validId(exec.agent?.id)) return null;
    const has = suffix => Boolean(ctx.tools.get(prefix + suffix, exec.agent, exec.toolSet));
    const modern = typeof ctx.tools.setExecutor === 'function' || typeof ctx.tools.setRoot === 'function';
    const useSession = !(modern && has('list_tabs')) && has('session');
    if (!useSession && !has('list_tabs')) return null;
    const value = await dispatch(ctx, exec, prefix + (useSession ? 'session' : 'list_tabs'), {});
    return decodeCurrentTab(value, exec.agent.id, prefix, expectedUrl, useSession, requireWire, allowBlank);
  };
}

export const sameTab = (first, second) => Boolean(first && second && first.prefix === second.prefix && first.sessionId === second.sessionId && first.tabId === second.tabId && first.carrier === second.carrier);

export async function humanAnswer(ctx, exec, { allowAbandonment, kind, sameWindowOnly = false }) {
  const prefix = familyFor(ctx, exec);
  const native = prefix && `${prefix}request_takeover`;
  const prompt = kind === 'login' ? '请在原标签页完成机构登录。' : '请亲自在原标签页完成人机验证。';
  const question = ctx.tools.get('ask_user_question', exec.agent, exec.toolSet);
  const negative = result => !result || result.cancelled || result.skipped || result.expired || result.pending || result.unavailable || ['cancelled', 'skipped', 'expired', 'pending', 'unavailable'].includes(result.status);
  if (!sameWindowOnly && (!allowAbandonment || !question) && native && ctx.tools.get(native, exec.agent, exec.toolSet)) {
    const value = await dispatch(ctx, exec, native, { reason: prompt, instructions: '完成后请确认；取消或跳过确认不会授予访问。' });
    if (value?.outcome === 'done' && !negative(value)) return 'done';
    return 'pending';
  }
  if (!question) return 'pending';
  const id = `academic-${randomUUID()}`;
  const done = '已在原标签页完成';
  const abandon = '放弃这篇论文，不继续访问';
  const options = [{ label: done, description: '插件将检查同一标签页，不会重试验证或下载。' }, { label: '尚未完成', description: '保持暂停。' }];
  if (allowAbandonment) options.push({ label: abandon, description: '结束这一项，不获得访问权限。' });
  const value = await dispatch(ctx, exec, 'ask_user_question', { questions: [{ id, question: prompt + '现在是什么状态？', options, multi_select: false }] });
  if (!Array.isArray(value?.answers) || value.answers.length !== 1 || negative(value)) return 'pending';
  const answer = value.answers[0];
  if (negative(answer) || answer.id !== id || answer.custom || !Array.isArray(answer.selected) || answer.selected.length !== 1) return 'pending';
  return answer.selected[0] === done ? 'done' : allowAbandonment && answer.selected[0] === abandon ? 'abandon' : 'pending';
}
