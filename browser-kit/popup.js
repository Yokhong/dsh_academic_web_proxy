import { academicPageAction } from './page-agent.js';
import { createPairClient, publicPageUrl, validCommand } from './client.js';

export function browserTargetFromBrands(userAgentData) {
  const brands = userAgentData?.brands;
  if (!Array.isArray(brands) || brands.length < 1 || brands.length > 8) return null;
  const targets = [];
  for (const entry of brands) {
    const brand = entry?.brand;
    if (typeof brand !== 'string' || brand.length > 80) return null;
    if (brand === 'Microsoft Edge') targets.push('edge-existing');
    else if (brand === 'Google Chrome') targets.push('chrome-existing');
    else if (brand !== 'Chromium' && brand.replace(/[^a-z]/giu, '').toLowerCase() !== 'notabrand') return null;
  }
  return targets.length === 1 ? targets[0] : null;
}

export function createTabExecutor(browser, getGrant) {
  if (!browser?.scripting || typeof getGrant !== 'function') throw new Error('tab-not-authorized');
  return async (op, args, { signal } = {}) => {
    if (!validCommand({ id: 'page', op, args })) throw new Error('page-action-refused');
    signal?.throwIfAborted();
    const grant = getGrant();
    if (!grant || !Number.isInteger(grant.tabId) || !Number.isInteger(grant.windowId) || !publicPageUrl(grant.origin)) throw new Error('tab-not-authorized');
    const check = async () => {
      signal?.throwIfAborted();
      const active = await browser.tabs.query({ active: true, windowId: grant.windowId });
      const current = getGrant();
      if (active.length !== 1 || active[0].id !== grant.tabId || !current || current.tabId !== grant.tabId || current.windowId !== grant.windowId || current.origin !== grant.origin || current.revision !== grant.revision) throw new Error('selected-tab-changed');
      signal?.throwIfAborted();
    };
    await check();
    const first = await browser.scripting.executeScript({ target: { tabId: grant.tabId, frameIds: [0] }, world: 'ISOLATED', injectImmediately: true, func: academicPageAction, args: ['identity', {}] });
    await check();
    if (first.length !== 1 || first[0].frameId !== 0 || typeof first[0].documentId !== 'string' || !first[0].documentId || first[0].error) throw new Error('document-not-authorized');
    const page = publicPageUrl(first[0].result?.url);
    if (!page || page.origin !== grant.origin) throw new Error('reauthorization-required');
    if (op === 'identity') return { tabId: String(grant.tabId), url: page.href };
    if (op === 'href') return page.href;
    const results = await browser.scripting.executeScript({ target: { tabId: grant.tabId, documentIds: [first[0].documentId] }, world: 'ISOLATED', injectImmediately: true, func: academicPageAction, args: [op, args] });
    await check();
    if (results.length !== 1 || results[0].frameId !== 0 || results[0].documentId !== first[0].documentId || results[0].error || results[0].result === undefined) throw new Error('document-changed');
    return results[0].result;
  };
}

export function installActionController(browser, { random = globalThis.crypto, now = Date.now } = {}) {
  const grants = new Map();
  const pageUrl = browser.runtime.getURL('popup.html');
  let opening = false;
  const notifyFailure = tabId => {
    void browser.action.setBadgeText({ tabId, text: '!' }).catch(() => {});
    void browser.action.setTitle({ tabId, title: 'Select a public HTTP(S) academic tab; no private, local or incognito pages.' }).catch(() => {});
  };
  const clicked = async tab => {
    const parsed = publicPageUrl(tab?.url);
    if (!parsed || !tab.active || tab.incognito || !Number.isInteger(tab.id) || !Number.isInteger(tab.windowId) || opening) { if (Number.isInteger(tab?.id)) notifyFailure(tab.id); return; }
    opening = true;
    try {
      const contexts = (await browser.runtime.getContexts({ contextTypes: ['TAB', 'POPUP'] })).filter(context => context.documentUrl?.split('#')[0] === pageUrl);
      if (contexts.length > 1) throw new Error('multiple-controllers');
      if (contexts.length === 1) {
        await browser.runtime.sendMessage({ type: 'academic-tab-gesture', tabId: tab.id, windowId: tab.windowId, origin: parsed.origin });
        await browser.windows.update(contexts[0].windowId, { focused: true });
      } else {
        for (const [nonce, grant] of grants) if (grant.expires <= now()) grants.delete(nonce);
        const nonce = [...random.getRandomValues(new Uint8Array(16))].map(value => value.toString(16).padStart(2, '0')).join('');
        grants.set(nonce, { tabId: tab.id, windowId: tab.windowId, origin: parsed.origin, expires: now() + 30000 });
        try { await browser.windows.create({ type: 'popup', url: `${pageUrl}#${nonce}`, width: 510, height: 760 }); }
        catch { grants.delete(nonce); throw new Error('controller-unavailable'); }
      }
      await browser.action.setBadgeText({ tabId: tab.id, text: '' });
    } catch { notifyFailure(tab.id); }
    finally { opening = false; }
  };
  const message = (payload, sender, respond) => {
    if (payload?.type !== 'academic-claim-tab' || sender.id !== browser.runtime.id || typeof payload.nonce !== 'string' || !/^[a-f0-9]{32}$/u.test(payload.nonce) || sender.url !== `${pageUrl}#${payload.nonce}`) return;
    const grant = grants.get(payload.nonce);
    grants.delete(payload.nonce);
    if (!grant || grant.expires <= now()) { respond({ denied: true }); return; }
    respond({ tabId: grant.tabId, windowId: grant.windowId, origin: grant.origin, revision: 1 });
  };
  browser.action.onClicked.addListener(clicked);
  browser.runtime.onMessage.addListener(message);
  return () => { grants.clear(); browser.action.onClicked.removeListener(clicked); browser.runtime.onMessage.removeListener(message); };
}

const TEXT = {
  'zh-CN': {
    unsupported: '无法确认受支持的 Edge／Chrome 品牌。没有配对或猜测浏览器类型；请用 Microsoft Edge 或 Google Chrome 的受支持版本重新授权。',
    heading: '学术标签授权', language: '语言', intro: '这是随插件提供的第一方连接器。只授权刚才由你选中的标签；此控制窗口必须保持打开。', target: '所选标签', code: '从 DSH 当前任务设置页复制一次性配对码', consent: '我同意本任务读取此标签的论文元数据，并按固定安全操作检查页面及点击唯一主论文控件；不授权 Cookie、密码或其他标签。', connect: '同意并配对', disconnect: '断开授权', limitsHeading: '使用边界', limits: ['请先在目标标签手动打开论文，再点浏览器扩展图标。切换原窗口的活动标签会拒绝操作，不会改选其他标签。', '登录、验证码、访问拒绝均停止自动操作。请仅在原标签手工处理；扩展不会填写、求解或跳过。', '跨站导航后必须再次在同一目标标签点击扩展图标。不能自动操作跨源、新标签、表单、补充材料或不唯一的控件。', '原生 PDF 查看器及浏览器“另存为”对话框由你操作。点击不代表文件已保存；本扩展不读取或保存 PDF 文件。', '关闭此独立窗口、点击断开、浏览器退出或连接出错会结束连接；配对码和票据仅驻留内存，不写入存储或日志。'], ready: '请核对所选标签并明确同意后配对。', connected: '已配对；仅当前所选标签可被本任务使用。', connecting: '正在配对…', disconnected: '已断开；需要新的配对码才能重新连接。', failed: '连接已停止或被拒绝。未重试；请核对 DSH 及所选标签后重新授权。', denied: '未取得标签授权。关闭窗口，在公开学术标签点击扩展图标重开。', other: '此窗口仍绑定原标签。要更换标签，请先断开并关闭此窗口，再在新标签点击扩展图标。', renewed: '同一标签的授权已更新；仍需在 DSH 明确完成人工交接。', closed: '所选标签已关闭；连接已断开。'
  },
  'zh-TW': {
    unsupported: '無法確認受支援的 Edge／Chrome 品牌。沒有配對或猜測瀏覽器類型；請使用 Microsoft Edge 或 Google Chrome 的受支援版本重新授權。',
    heading: '學術分頁授權', language: '語言', intro: '這是隨外掛提供的第一方連接器。只授權剛才由你選中的分頁；此控制視窗必須保持開啟。', target: '所選分頁', code: '從 DSH 目前任務設定頁複製一次性配對碼', consent: '我同意本任務讀取此分頁的論文中繼資料，並按固定安全操作檢查頁面及點擊唯一主論文控制項；不授權 Cookie、密碼或其他分頁。', connect: '同意並配對', disconnect: '中斷授權', limitsHeading: '使用邊界', limits: ['請先在目標分頁手動開啟論文，再點瀏覽器擴充功能圖示。切換原視窗的作用中分頁會拒絕操作，不會改選其他分頁。', '登入、驗證碼、存取拒絕均停止自動操作。請僅在原分頁手動處理；擴充功能不會填寫、求解或略過。', '跨站導覽後必須再次在同一目標分頁點擊擴充功能圖示。不能自動操作跨來源、新分頁、表單、補充資料或不唯一的控制項。', '原生 PDF 檢視器及瀏覽器「另存新檔」對話框由你操作。點擊不代表檔案已儲存；本擴充功能不讀取或儲存 PDF 檔案。', '關閉此獨立視窗、點擊中斷、瀏覽器退出或連線出錯會結束連線；配對碼和票據僅駐留記憶體，不寫入儲存或記錄。'], ready: '請核對所選分頁並明確同意後配對。', connected: '已配對；僅目前所選分頁可被本任務使用。', connecting: '正在配對…', disconnected: '已中斷；需要新的配對碼才能重新連線。', failed: '連線已停止或遭拒絕。未重試；請核對 DSH 及所選分頁後重新授權。', denied: '未取得分頁授權。關閉視窗，在公開學術分頁點擊擴充功能圖示重開。', other: '此視窗仍綁定原分頁。要更換分頁，請先中斷並關閉此視窗，再於新分頁點擊擴充功能圖示。', renewed: '同一分頁的授權已更新；仍需在 DSH 明確完成人工交接。', closed: '所選分頁已關閉；連線已中斷。'
  },
  'en-US': {
    unsupported: 'No supported Edge/Chrome brand was declared. No pairing or browser guessing occurred. Authorize again in a supported Microsoft Edge or Google Chrome version.',
    heading: 'Authorize one academic tab', language: 'Language', intro: 'This first-party companion is included with the plugin. It binds only the tab you selected. Keep this separate controller window open.', target: 'Selected tab', code: 'One-time pairing code from the current DSH task settings', consent: 'I authorize this task to read article metadata and use fixed safe page checks and a unique primary-article control in this tab only; not cookies, passwords, or other tabs.', connect: 'Agree and pair', disconnect: 'Disconnect', limitsHeading: 'Boundaries', limits: ['Open the article manually in the target tab, then click the extension icon. Switching the active tab in its original window refuses actions; it never selects another tab.', 'Login, CAPTCHA, verification and access-denied pages stop automation. Handle them manually in the original tab. This extension never fills, solves or skips them.', 'After cross-site navigation, click the extension icon again in the same target tab. Cross-origin, new-tab, form, supplemental and ambiguous controls are not automated.', 'Use the native PDF viewer and Save As dialog yourself. A click is not proof of a saved file. This extension does not read or save PDF files.', 'Closing this window, disconnecting, exiting the browser or a connection error ends pairing. Codes and tickets stay in memory only, not storage or logs.'], ready: 'Verify the selected tab and give explicit consent before pairing.', connected: 'Paired. Only the selected tab is available to this task.', connecting: 'Pairing…', disconnected: 'Disconnected. A fresh code is required to pair again.', failed: 'Connection stopped or was refused. Nothing was retried; verify DSH and the selected tab before authorizing again.', denied: 'No tab authorization. Close this window and click the extension icon on a public academic tab.', other: 'This controller remains bound to its original tab. Disconnect and close it before clicking the extension icon in another tab.', renewed: 'Authorization renewed for the same tab. Complete the human handoff explicitly in DSH.', closed: 'The selected tab was closed. Disconnected.'
  }
};

export async function mountController(browser, document) {
  const element = id => document.getElementById(id);
  let language = navigator.language?.startsWith('zh-TW') || navigator.language?.startsWith('zh-HK') ? 'zh-TW' : navigator.language?.startsWith('zh') ? 'zh-CN' : 'en-US';
  let statusKey = 'denied';
  let grant = null;
  let client;
  const render = () => {
    const text = TEXT[language];
    document.documentElement.lang = language;
    for (const [id, key] of [['heading', 'heading'], ['language-label', 'language'], ['intro', 'intro'], ['target-label', 'target'], ['code-label', 'code'], ['consent-label', 'consent'], ['connect', 'connect'], ['disconnect', 'disconnect'], ['limits-heading', 'limitsHeading']]) element(id).textContent = text[key];
    element('status').textContent = text[statusKey];
    element('target').textContent = grant ? `${new URL(grant.origin).hostname} · tab ${grant.tabId}` : '—';
    element('limits').replaceChildren(...text.limits.map(value => { const item = document.createElement('li'); item.textContent = value; return item; }));
    const state = client?.state().status || 'disconnected';
    element('connect').disabled = !grant || !browserTargetFromBrands(navigator.userAgentData) || state !== 'disconnected';
    element('disconnect').disabled = state === 'disconnected';
    element('code').disabled = state !== 'disconnected';
    element('consent').disabled = state !== 'disconnected';
  };
  element('language').value = language;
  element('language').addEventListener('change', () => { language = Object.hasOwn(TEXT, element('language').value) ? element('language').value : 'en-US'; render(); });
  const nonce = location.hash.slice(1);
  if (/^[a-f0-9]{32}$/u.test(nonce)) {
    try {
      const result = await browser.runtime.sendMessage({ type: 'academic-claim-tab', nonce });
      if (result && Number.isInteger(result.tabId) && Number.isInteger(result.windowId) && publicPageUrl(result.origin)) { grant = result; statusKey = browserTargetFromBrands(navigator.userAgentData) ? 'ready' : 'unsupported'; }
    } catch {}
  }
  history.replaceState(null, '', browser.runtime.getURL('popup.html'));
  client = createPairClient({ execute: createTabExecutor(browser, () => grant), onState: state => { statusKey = state.reason ? 'failed' : state.status; render(); } });
  element('pair-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!grant || !element('consent').checked || client.state().status !== 'disconnected') return;
    const target = browserTargetFromBrands(navigator.userAgentData);
    if (!target) { element('code').value = ''; element('consent').checked = false; statusKey = 'unsupported'; render(); return; }
    const code = element('code').value;
    element('code').value = '';
    try { await client.connect(code, target); } catch { statusKey = 'failed'; render(); }
  });
  element('disconnect').addEventListener('click', () => { element('consent').checked = false; void client.disconnect(); });
  browser.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== browser.runtime.id || sender.tab || message?.type !== 'academic-tab-gesture') return;
    if (!grant || message.tabId !== grant.tabId || message.windowId !== grant.windowId || !publicPageUrl(message.origin)) {
      void client.disconnect().then(() => { statusKey = 'other'; render(); });
      respond({ accepted: false }); return;
    }
    grant = { ...grant, origin: message.origin, revision: grant.revision + 1 };
    statusKey = 'renewed'; render(); respond({ accepted: true });
  });
  browser.tabs.onRemoved.addListener(tabId => {
    if (grant?.tabId !== tabId) return;
    grant = null;
    void client.disconnect().then(() => { statusKey = 'closed'; render(); });
  });
  globalThis.addEventListener('pagehide', () => { grant = null; void client.disconnect(); }, { once: true });
  render();
}

if (globalThis.chrome?.runtime?.id) {
  if (typeof document === 'undefined') installActionController(globalThis.chrome);
  else void mountController(globalThis.chrome, document);
}
