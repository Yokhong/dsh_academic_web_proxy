import { randomUUID } from 'node:crypto';
import { dispatch } from './task-browser.js';

const copy = {
  'zh-CN': {
    header: '保存论文', title: '尚未核实工作区里的 PDF，本任务已暂停。',
    instruction: folder => `如果“另存为”窗口已出现，请保存到当前工作区的「${folder}」，使用新文件名，不要覆盖旧文件。若只看到 PDF 阅读器，请在当前阅读器中保存。不要再点论文页下载按钮。`,
    uncertain: '上一次点击的结果不明确，不要再点下载。仅在已有文件或已打开的保存窗口中确认；不要继续访问受阻页面。',
    mismatch: '仍未找到唯一、完整且与论文匹配的新 PDF。请确认目标文件夹和保存结果，或明确放弃这篇论文。',
    noCard: '当前未收到有效的确认卡答复。请在对话中保留此提示并暂停；需要继续时可请求重新显示确认卡。',
    question: '现在是什么状态？', done: '已保存，请核验', later: '稍后处理，保持暂停', drop: '放弃这次保存',
    verify: '只核验目标目录中的新文件，不再点击或下载。', wait: '不继续本任务中的论文操作。', end: '以未保存结束这一项，允许处理下一项。',
  },
  'zh-TW': {
    header: '儲存論文', title: '尚未核對工作區裡的 PDF，本任務已暫停。',
    instruction: folder => `若「另存新檔」視窗已出現，請存到目前工作區的「${folder}」，使用新檔名，不要覆寫舊檔。若只看到 PDF 閱讀器，請在目前的閱讀器中儲存。不要再按論文頁的下載按鈕。`,
    uncertain: '上次點擊的結果不明，請勿再按下載。只確認已有檔案或已開啟的儲存視窗，不要繼續存取受阻網頁。',
    mismatch: '仍找不到唯一、完整且符合論文的新增 PDF。請確認目標資料夾和儲存結果，或明確放棄本篇。',
    noCard: '目前尚未收到有效的確認卡答覆。請在對話中保留提示並暫停；需要繼續時可要求重新顯示確認卡。',
    question: '目前的狀態是？', done: '已儲存，請核對', later: '稍後處理，維持暫停', drop: '放棄這次儲存',
    verify: '只核對目標資料夾中的新檔，不再點擊或下載。', wait: '不繼續本任務中的論文操作。', end: '以未儲存結束本項，可處理下一項。',
  },
  'en-US': {
    header: 'Save paper', title: 'No workspace PDF has been verified. This task is paused.',
    instruction: folder => `If Save As is open, save under “${folder}” in the current workspace using a new filename. If you only see a PDF viewer, save from that viewer. Do not click the article’s download button again.`,
    uncertain: 'The click outcome is unclear. Do not click again. Only confirm an existing file or an already-open save prompt; do not proceed on a blocked page.',
    mismatch: 'No unique, complete new PDF matching the paper was verified. Check the target folder and save result, or explicitly abandon this save.',
    noCard: 'No valid confirmation card reply was received. Show this notice in chat and pause. Request the card again when ready.',
    question: 'What is the save status?', done: 'Saved — verify the file', later: 'Later — keep paused', drop: 'Abandon this save',
    verify: 'Only verify the new file in the target folder. No further click or download.', wait: 'Keep this task’s paper operations paused.', end: 'End this item as unsaved and allow the next item.',
  },
};

// Only local, known diagnostic labels are displayed, never raw filesystem errors.
const details = new Map([
  ['no-completed-matching-file', ['未发现新增的 PDF。', '未發現新增的 PDF。', 'No new PDF was found.']],
  ['pdf-incomplete', ['下载尚未完成或文件仍在变化。', '下載尚未完成或檔案仍在變更。', 'The file is incomplete or still changing.']],
  ['pdf-invalid', ['文件不完整或不是可解析的 PDF。', '檔案不完整或不是可解析的 PDF。', 'The PDF is incomplete or unreadable.']],
  ['pdf-encrypted', ['无法核验加密 PDF。', '無法核對加密 PDF。', 'An encrypted PDF cannot be verified.']],
  ['pdf-too-large', ['PDF 超过 64 MiB。', 'PDF 超過 64 MiB。', 'The PDF exceeds 64 MiB.']],
  ['file-changed', ['核验期间文件发生变化。', '核對期間檔案發生變更。', 'The file changed during verification.']],
  ['ambiguous-new-files', ['检测到多份新增 PDF，无法唯一确定。', '偵測到多份新增 PDF，無法唯一確定。', 'Several new PDFs were found.']],
  ['paper-identity-missing', ['已发现 PDF，但无法从元数据或首页确认论文身份。', '已找到 PDF，但無法從中繼資料或首頁確認論文身分。', 'A PDF was found but its metadata and first page do not establish identity.']],
  ['paper-not-matched', ['已发现 PDF，但标题或 DOI 未能与目标论文匹配。', '已找到 PDF，但標題或 DOI 未能與目標論文相符。', 'A PDF was found but the title or DOI did not match the article.']],
]);

export function validReceipt(value, folder) {
  if (typeof folder !== 'string' || !folder || value?.status !== 'saved' || value.saved !== true || !Number.isSafeInteger(value.bytes) || value.bytes < 16 || value.bytes > 64 * 1024 * 1024 || typeof value.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(value.sha256)) return false;
  const prefix = folder.replaceAll('\\', '/') + '/';
  return typeof value.relativePath === 'string' && value.relativePath.startsWith(prefix) && /^[^./\\][^/\\]*\.pdf$/iu.test(value.relativePath.slice(prefix.length));
}

const negative = value => !value || ['cancelled', 'canceled', 'skipped', 'expired', 'pending', 'unavailable', 'timeout', 'timed-out'].some(key => value[key] === true || value.status === key || value.outcome === key);

export function createSaveNotice(ctx, active) {
  const holds = new Map(), bound = new WeakSet();
  const lookup = exec => holds.get(exec?.agent?.id);
  const owns = (exec, hold) => hold && hold.agent === exec.agent && hold.session === exec.agent.session && lookup(exec) === hold;
  const clear = (exec, hold) => { if (owns(exec, hold)) holds.delete(exec.agent.id); };
  function view(exec) {
    const hold = lookup(exec);
    if (!hold) return null;
    if (!owns(exec, hold)) return { status: 'save-pending', saved: false, humanRequired: true, reason: 'task-owner-unverified' };
    if (hold.observing) return { status: 'save-in-progress', saved: false, humanRequired: false };
    const text = hold.text;
    const instructions = hold.clicked && hold.reason !== 'after-click-unverified' ? text.instruction(hold.folder) : `${text.uncertain} ${hold.folder}`;
    const detail = details.get(hold.reason)?.[text === copy['en-US'] ? 2 : text === copy['zh-TW'] ? 1 : 0];
    const message = [text.title, detail || (hold.mismatch ? text.mismatch : ''), instructions, hold.cardUnavailable ? text.noCard : ''].filter(Boolean).join(' ');
    return { status: 'awaiting-manual-save', kind: 'pdf-save', humanRequired: true, saved: false, clicked: hold.clicked, targetFolder: hold.folder, reason: hold.reason, message };
  }
  function arm(exec, config, recheck) {
    if (!active() || !exec.agent?.id || lookup(exec)) throw new Error('Another save is pending; no download was dispatched.');
    const hold = { agent: exec.agent, session: exec.agent.session, folder: config.autoDownloadFolder, text: copy[config.language] ?? copy['zh-CN'], recheck, observing: true, busy: false, clicked: false };
    holds.set(exec.agent.id, hold);
    const owner = exec.agent, key = owner.id;
    if (owner.ctx?.effect && !bound.has(owner)) {
      bound.add(owner);
      owner.ctx.effect(() => () => { if (holds.get(key)?.agent === owner) holds.delete(key); });
    }
    return hold;
  }
  function pause(exec, hold, reason) { if (owns(exec, hold)) { hold.observing = false; hold.reason = reason; } return view(exec); }
  async function ask(exec) {
    const hold = lookup(exec);
    if (!owns(exec, hold) || hold.busy || hold.observing || !active()) return view(exec);
    hold.busy = true; hold.cardUnavailable = false;
    try {
      if (!ctx.tools.get('ask_user_question', exec.agent, exec.toolSet)) { hold.cardUnavailable = true; return view(exec); }
      const id = `paper-save-${randomUUID()}`, text = hold.text;
      const options = [{ label: text.done, description: text.verify }, { label: text.later, description: text.wait }, { label: text.drop, description: text.end }];
      const result = await dispatch(ctx, exec, 'ask_user_question', { questions: [{ id, header: text.header, question: `${view(exec).message} ${text.question}`, options, multi_select: false }] });
      if (!active() || !owns(exec, hold) || negative(result) || !Array.isArray(result.answers) || result.answers.length !== 1) return view(exec);
      const answer = result.answers[0];
      if (negative(answer) || answer.id !== id || answer.custom || !Array.isArray(answer.selected) || answer.selected.length !== 1) return view(exec);
      if (answer.selected[0] === text.drop) { clear(exec, hold); return { status: 'save-abandoned', humanRequired: false, saved: false }; }
      if (answer.selected[0] !== text.done) return view(exec);
      const receipt = await hold.recheck?.(exec);
      if (active() && owns(exec, hold) && validReceipt(receipt, hold.folder)) { clear(exec, hold); return { ...receipt, method: 'human-confirmed-file', humanRequired: false }; }
      hold.mismatch = true;
      hold.reason = receipt?.saved === false && details.has(receipt.reason) ? receipt.reason : 'manual-file-not-verified';
      return view(exec);
    } catch { hold.cardUnavailable = true; exec.signal.throwIfAborted(); return view(exec); }
    finally { hold.busy = false; }
  }
  return { pending: view, arm, pause, clear, ask };
}
