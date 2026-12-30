import { randomUUID } from 'node:crypto';
import { browserToolStatus } from './browser-tools.js';
import { codeArguments, readCodeReceipt } from './browser-code.js';
export { isEmptyTask } from './browser-code.js';

const bound = new WeakMap();
const ended = new WeakSet();
const browserFailures = new WeakSet();
export const isBrowserFailure = error => browserFailures.has(error);

function routeFor(ctx, exec) {
  exec.signal.throwIfAborted();
  if (ended.has(exec)) throw new Error('The nested tool concluded this operation.');
  const status = browserToolStatus(ctx, exec.agent, exec.toolSet);
  const key = `${status.prefix}:${status.viaCode?.join(',') ?? 'direct'}`;
  if (bound.has(exec) && bound.get(exec) !== key) throw new Error('浏览器工具配置已改变；不会切换浏览器。');
  if (status.prefix) bound.set(exec, key);
  return status;
}

export function familyFor(ctx, exec) {
  return routeFor(ctx, exec).prefix;
}

export async function browserCall(ctx, exec, name, args) {
  const route = routeFor(ctx, exec);
  if (!route.prefix || !name.startsWith(route.prefix)) throw new Error('浏览器工具配置已改变；不会切换浏览器。');
  const operation = name.slice(route.prefix.length);
  if (!route.viaCode?.includes(operation)) return dispatch(ctx, exec, name, args);
  const result = await dispatch(ctx, exec, 'dsh_browser_code', codeArguments(operation, args));
  return readCodeReceipt(operation, result);
}

export async function dispatch(ctx, exec, name, args) {
  try { return await dispatchOne(ctx, exec, name, args); }
  catch (error) {
    if (error instanceof Error && /^(?:dsh_)?browser_/u.test(name)) browserFailures.add(error);
    throw error;
  }
}

async function dispatchOne(ctx, exec, name, args) {
  exec.signal.throwIfAborted();
  const definition = ctx.tools.get(name, exec.agent, exec.toolSet);
  if (ended.has(exec) || !definition || (exec.toolStep && !exec.toolStep.declares(definition))) throw new Error('当前任务未提供此工具；不会绕过限制。');
  const callId = `${exec.callId}:academic:${randomUUID()}`;
  const batched = typeof ctx.tools.setExecutor === 'function' || typeof ctx.tools.setRoot === 'function';
  const answer = await ctx.tools.execute(batched ? {
    calls: [{ type: 'tool-call', id: callId, name, arguments: JSON.stringify(args) }], agent: exec.agent, toolSet: exec.toolSet, toolStep: exec.toolStep, signal: exec.signal,
  } : { callId, rootCallId: exec.rootCallId, parent: exec.token, name, arguments: args, signal: exec.signal, agent: exec.agent });
  const result = batched ? answer?.results?.[0]?.result : answer;
  if (batched && (answer?.results?.length !== 1 || answer.results[0].callId !== callId || !result)) throw new Error('未收到与请求匹配的工具回执。');
  for (const context of answer?.additionalContexts ?? []) exec.deferContext?.(context);
  if (answer?.concluded === true || result?.concludesTurn === true) { ended.add(exec); exec.concludeTurn?.(); }
  if (!result || result.isError) {
    const failure = new Error(result?.content?.filter(item => item.type === 'text').map(item => item.text).join('\n') || `${name} 未成功。`);
    if (result?.error?.info?.code) failure.code = result.error.info.code;
    throw failure;
  }
  exec.signal.throwIfAborted();
  return result.value;
}

const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 1024 && !/[\u0000-\u001f\u007f]/u.test(value);

function tabReader(ctx, exec, prefix) {
  const get = suffix => ctx.tools.get(prefix + suffix, exec.agent, exec.toolSet);
  const modern = typeof ctx.tools.setExecutor === 'function' || typeof ctx.tools.setRoot === 'function';
  if (modern && get('list_tabs')) return 'list_tabs';
  if (get('session')) return 'session';
  if (!modern && get('list_tabs')) return 'list_tabs';
  // Browser 1.3 consolidated list_tabs into tabs. Only use its read-only operation.
  if (prefix === 'dsh_browser_' && get('tabs')?.parameters?.properties?.action?.enum?.includes('list')) return 'tabs';
  return null;
}

// Resolve the same task-visible entries before and after the browser's official
// loader. Its inventory alone cannot establish admission or window ownership.
export function browserRequirements(ctx, exec, prefix, click) {
  const reader = tabReader(ctx, exec, prefix);
  const dual = routeFor(ctx, exec).transport === 'dual';
  const needs = dual ? [['open'], ['code'], ...(reader ? [[reader]] : [])] : [[reader || 'session', 'session'], ['execute', 'more']];
  if (click && !dual) needs.push(['click', 'interaction']);
  const groups = [], nextStep = [], missing = [];
  for (const [suffix, group] of needs) {
    const name = prefix + suffix;
    const definition = ctx.tools.get(name, exec.agent, exec.toolSet);
    if (!definition) { if (group) groups.push(group); missing.push(name); }
    else if (exec.toolStep && !exec.toolStep.declares(definition)) nextStep.push(name);
  }
  return { groups, missing, nextStep };
}

export async function prepareBrowser(ctx, exec, click) {
  const prefix = familyFor(ctx, exec);
  if (prefix !== 'dsh_browser_' || !validId(exec.agent?.id)) return null;
  let needs = browserRequirements(ctx, exec, prefix, click);
  if (needs.groups.length) {
    const loader = ctx.tools.get('dsh_browser_load_tools', exec.agent, exec.toolSet);
    const supported = loader?.parameters?.properties?.groups?.items?.enum;
    if (loader && (!exec.toolStep || exec.toolStep.declares(loader)) && Array.isArray(supported) && needs.groups.every(group => supported.includes(group))) {
      const report = await dispatch(ctx, exec, 'dsh_browser_load_tools', { groups: needs.groups });
      familyFor(ctx, exec);
      needs = browserRequirements(ctx, exec, prefix, click);
      if (needs.missing.includes('dsh_browser_execute') && Array.isArray(report?.unavailable)
          && report.unavailable.some(row => row?.name === 'dsh_browser_execute' && typeof row.reasons === 'string'
            && row.reasons.split(/,\s*/u).includes('execute-gate-off'))) return {
        status: 'browser-tools-unavailable', saved: false, reason: 'execute-gate-off', missing: needs.missing,
        message: '浏览器的页面脚本执行权限（allowExecute）已关闭，无法读取论文页。未导航或点击；此限制与窗口选择无关。',
      };
    }
  }
  if (needs.missing.length) return {
    status: 'browser-tools-unavailable', saved: false, reason: 'browser-tools-not-admitted', missing: needs.missing,
    message: `当前任务缺少浏览器工具 ${needs.missing.join('、')}。请检查浏览器插件的工具可用性及任务权限；未导航或点击，无需切换窗口。`,
  };
  // DSH 0.3 pins the command list for the entire model step. Do not bypass
  // the snapshot. No navigation, page inspection or click has been attempted.
  if (needs.nextStep.length) return {
    status: 'browser-tools-ready', reason: 'available-next-step', saved: false, navigated: false, clicked: false,
    message: '本任务的浏览器工具已就绪，下一步才可用。尚未导航或点击；请在下一工具步骤用相同参数继续本次学术代理调用一次，不需要用户操作。',
  };
  return null;
}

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
    const reader = tabReader(ctx, exec, prefix) ?? (routeFor(ctx, exec).viaCode?.includes('session') ? 'session' : null);
    if (!reader) return null;
    const value = await browserCall(ctx, exec, prefix + reader, reader === 'tabs' ? { action: 'list' } : {});
    return decodeCurrentTab(value, exec.agent.id, prefix, expectedUrl, reader === 'session', requireWire, allowBlank);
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
