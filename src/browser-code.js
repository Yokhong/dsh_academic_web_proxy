// One documented browser operation per task-local cell. No page data is used
// as worker source, no persistent bindings, no navigation and no retries here.
async function invoke(tools, operation, args) {
  try {
    if (operation === 'session') {
      const { session, tabs } = await tools.dsh_browser_session({});
      if (!Array.isArray(tabs) || tabs.length > 1024) return null;
      return { session, tabs: tabs.filter(tab => tab?.active === true).map(({ id, url, active }) => ({ id, url, active })) };
    }
    const result = operation === 'execute' ? await tools.dsh_browser_execute(args) : await tools.dsh_browser_click(args);
    if (result?.challenge?.blocked === true || result?.humanRequired === true) return { humanRequired: true };
    if (operation === 'click') return { clicked: result?.clicked === true && result.ok !== false };
    if (result?.ok !== true || result.truncated || typeof result.value !== 'string') return { ok: false };
    return { ok: true, value: result.value };
  } catch (error) {
    // The host's independent trace, not printed exception text, supplies the
    // diagnostic for the exact empty-task and challenge checks below.
    return { failure: error?.name === 'ToolCallError' ? error.code ?? 'unknown' : 'unknown' };
  }
}

export function codeArguments(operation, args) {
  if (operation === 'session') args = {};
  else if (operation === 'execute' && typeof args?.script === 'string') args = { script: args.script };
  else if (operation === 'click' && args?.target?.by === 'css' && typeof args.target.value === 'string' && args.target.value) {
    args = { target: { by: 'css', value: args.target.value } };
  } else throw new Error('不支持的浏览器操作。');
  return { code: `await (${invoke.toString()})(tools,${JSON.stringify(operation)},${JSON.stringify(args)})` };
}

export class BrowserChallenge extends Error {}
export class BrowserCodeFailure extends Error {}

export function readCodeReceipt(operation, result) {
  const invalid = () => new BrowserCodeFailure('未收到匹配的浏览器操作回执。请检查当前任务窗口，不要重复导航或点击。');
  const trace = result?.trace;
  if (result?.calls !== 1 || !Array.isArray(trace) || trace.length !== 1 || trace[0]?.tool !== 'dsh_browser_' + operation) throw invalid();
  const [call] = trace;
  if (call.status === 'error' && operation !== 'session' && /^the page is blocked by [^\r\n]+; inspect or request takeover instead of continuing automation$/u.test(call.error)) {
    throw new BrowserChallenge();
  }
  if (result.ok !== true || typeof result.output !== 'string' || result.output.length > 12000) throw invalid();
  let value;
  try { value = JSON.parse(result.output); } catch { throw invalid(); }
  if (call.status === 'error') {
    if (operation === 'session' && value?.failure === 'BROWSER_TOOL_FAILED' && typeof call.error === 'string') {
      // Only the exact empty-task diagnostic is safe to surface. Other errors
      // can include page data or local paths and never authorize a first open.
      const error = Object.assign(new Error(call.error), { code: value.failure });
      if (isEmptyTask(error)) throw error;
    }
    throw new BrowserCodeFailure('浏览器未允许或未完成此操作。请检查任务权限和浏览器设置，不要重复点击。');
  }
  if (call.status !== 'ok' || call.error !== undefined || !value || typeof value !== 'object' || Array.isArray(value) || value.failure) throw invalid();
  if (value.humanRequired === true) throw new BrowserChallenge();
  if (operation === 'execute' && (value.ok !== true || typeof value.value !== 'string')) throw invalid();
  if (operation === 'click' && typeof value.clicked !== 'boolean') throw invalid();
  return value;
}

// Browser 1.3+ can append one diagnostic line. A denial, busy session,
// missing tool or malformed result is never an empty task.
export function isEmptyTask(error) {
  if (error?.code && error.code !== 'BROWSER_TOOL_FAILED') return false;
  const lines = String(error?.message ?? '').split(/\r?\n/u);
  if (!/^(?:Error: )*dsh-builtin-browser: nothing is open in this task yet — call dsh_browser_open first\. Reading tools never start a browser\.$/u.test(lines[0])) return false;
  if (lines.length === 1) return true;
  if (lines.length !== 2 || !lines[1].startsWith('errorEvidence=')) return false;
  try {
    const evidence = JSON.parse(lines[1].slice('errorEvidence='.length));
    return evidence?.retryable === true && Object.keys(evidence).every(key => key === 'retryable' || key === 'recovery')
      && (evidence.recovery === undefined || typeof evidence.recovery === 'string');
  } catch { return false; }
}
