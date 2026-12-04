export function openContract(surface = true) {
  return { parameters: { type: 'object', properties: { url: { type: 'string' }, newTab: { type: 'boolean' }, ...(surface ? { surface: { type: 'string', enum: ['panel', 'builtin'] } } : {}) } } };
}

export function windowTabs(owner, url, session = 'test-session', tab = 'test-tab') {
  return { tabs: [{ active: true, url, id: 'dsh-tab:v1:' + encodeURIComponent(JSON.stringify([owner, session, tab])) }] };
}

export function physicalWindow(owner, session = 'test-session', carrier = 'builtin-electron') {
  const identity = 'dsh-session:v1:' + encodeURIComponent(JSON.stringify([owner, session]));
  return { carrierNameForSession: key => key === undefined || key === identity ? carrier : undefined, exists: key => key === identity };
}
