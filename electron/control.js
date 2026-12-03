const messages = {
  connected: '已配对 / Paired', disconnected: '已断开 / Disconnected',
  'disconnected-error': '连接已停止；请在插件端重新配对 / Connection stopped; pair again in the plugin',
  'download-blocked': '下载已阻止；如需保存请人工允许一次 / Download blocked; allow one manual save first',
  'manual-download-armed': '60 秒内允许同页一次 PDF 另存为 / One PDF Save As allowed for 60 seconds',
  'manual-save-dialog': '请确认保存对话框；这不代表已保存 / Confirm Save As; file completion is not verified',
};
const status = document.querySelector('#status');
const show = text => { status.textContent = text; };
window.academicControl.onStatus(value => show(messages[value] ?? '状态改变 / State changed'));
window.academicControl.onLocation(value => { document.querySelector('#current-origin').textContent = value; });
document.querySelector('#pair-form').addEventListener('submit', async event => {
  event.preventDefault();
  const input = document.querySelector('#pair-code');
  const code = input.value;
  input.value = '';
  const result = await window.academicControl.pair(code);
  if (!result.ok) show('配对失败或已有连接 / Pairing failed or already connected');
});
document.querySelector('#navigate-form').addEventListener('submit', async event => {
  event.preventDefault();
  const result = await window.academicControl.navigate(document.querySelector('#address').value.trim());
  show(result.ok ? '已导航；请在网页窗口核对 / Navigated; check the page window' : '地址无效、导航失败或操作进行中 / Invalid address, navigation failed, or busy');
});
document.querySelector('#disconnect').addEventListener('click', async () => {
  await window.academicControl.disconnect();
});
document.querySelector('#manual-download').addEventListener('click', async () => {
  const result = await window.academicControl.allowManualDownload();
  if (!result.ok) show('当前页面不能允许下载 / Cannot allow a download on this page');
});
