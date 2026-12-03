import { randomUUID } from 'node:crypto';

const concluded = new WeakSet();

export async function callRegistered(ctx, exec, name, args) {
  exec.signal.throwIfAborted();
  if (!exec.agent || concluded.has(exec)) throw new Error('An active, unconcluded task is required.');
  if (!ctx.tools.get(name, exec.agent, exec.toolSet)) throw new Error(`Tool unavailable in this task: ${name}`);
  const callId = `${exec.callId}:academic:${randomUUID()}`;
  const batch = typeof ctx.tools.setExecutor === 'function' || typeof ctx.tools.setRoot === 'function';
  const answer = await ctx.tools.execute(batch ? {
    calls: [{ type: 'tool-call', id: callId, name, arguments: JSON.stringify(args) }],
    agent: exec.agent, toolSet: exec.toolSet, signal: exec.signal,
  } : {
    callId, rootCallId: exec.rootCallId, parent: exec.token,
    agent: exec.agent, signal: exec.signal, name, arguments: args,
  });
  if (batch && (answer?.results?.length !== 1 || answer.results[0]?.callId !== callId)) throw new Error('No matching result from the task executor; not retrying.');
  const result = batch ? answer.results[0].result : answer;
  for (const context of (batch ? answer.additionalContexts : result?.additionalContexts) || []) exec.deferContext?.(context);
  if (batch ? answer.concluded : result?.concludesTurn) { concluded.add(exec); exec.concludeTurn?.(); }
  exec.signal.throwIfAborted();
  if (result?.isError) throw new Error(result.content?.filter(block => block.type === 'text').map(block => block.text).join('\n') || result.error?.message || `${name} 未成功。`);
  if (!result || !Object.hasOwn(result, 'value')) throw new Error('Missing tool result; not retrying.');
  return result.value;
}
