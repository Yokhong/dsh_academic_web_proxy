import { lstat, open } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import manifest from '../package.json' with { type: 'json' };

const name = 'dsh-builtin-browser';
const supported = manifest.peerDependencies[name];
const versions = supported.split(' || ');
const unknown = { installed: null, version: null, compatible: null };

// Inspect only this profile's direct browser package, never the process cwd,
// a global npm installation, or the settings and code of another plugin.
export async function detectBrowser(directory) {
  if (typeof directory !== 'string' || !isAbsolute(directory)) return unknown;
  const root = join(directory, 'node_modules', name);
  try { await lstat(root); }
  catch (error) { return error.code === 'ENOENT' ? { ...unknown, installed: false } : unknown; }
  let file;
  try {
    file = await open(join(root, 'package.json'), 'r');
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > 256 * 1024) return unknown;
    const data = JSON.parse(await file.readFile('utf8'));
    if (data?.name !== name) return unknown;
    // Do not expose arbitrary manifest text or private build identifiers.
    const match = typeof data.version === 'string' && data.version.length <= 128 &&
      /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u.exec(data.version);
    if (!match) return { ...unknown, installed: true };
    const base = match.slice(1, 4).join('.');
    const version = match[4] ? base + (/^-(?:rc|beta|alpha)\.\d{1,8}$/u.test(match[4]) ? match[4] : '-prerelease') : base;
    // This peer range consists only of exact releases and major.minor.x.
    const compatible = !match[4] && (versions.includes(base) || versions.includes(`${match[1]}.${match[2]}.x`));
    return { installed: true, version, compatible };
  } catch { return unknown; }
  finally { await file?.close().catch(() => {}); }
}

export function browserDependency(info, tools, deferred = false) {
  // An external/linked provider may supply live tools without a profile manifest.
  // A missing file in that case does not prove the browser is absent.
  const data = info.installed === false && tools.prefix ? unknown : info;
  const state = data.installed === false ? 'missing' : data.compatible === false ? 'unsupported'
    : tools.mode === 'unavailable' || (tools.mode === 'partial' && !deferred) ? 'unavailable'
      : data.compatible === null ? 'unknown' : 'supported';
  return { name, ...data, supported, state };
}

export function browserNotice(dependency, language, failure) {
  const { version, state } = dependency;
  const label = version ? `${name} v${version}` : name;
  const i = language === 'en-US' ? 2 : language === 'zh-TW' ? 1 : 0;
  if (state === 'missing') return [
    `当前 DSH 配置未安装浏览器插件 ${name}。请在「插件管理」中安装并启用兼容版本（如 2.0.0），再检查学术代理状态。`,
    `目前的 DSH 設定未安裝瀏覽器外掛 ${name}。請在「外掛管理」中安裝並啟用相容版本（如 2.0.0），再檢查學術代理狀態。`,
    `Install and enable ${name} (e.g. 2.0.0) in Plugin Manager for this DSH profile, then check academic proxy status.`,
  ][i];
  if (state === 'unsupported') return [
    `已安装 ${label}，不在学术代理支持范围内（${supported}）。请在插件管理中选择与当前 DSH 兼容的受支持版本。`,
    `已安裝 ${label}，不在學術代理支援範圍內（${supported}）。請在外掛管理中選擇與目前 DSH 相容的支援版本。`,
    `${label} is outside the supported range (${supported}). Choose a supported browser release compatible with your DSH version in Plugin Manager.`,
  ][i];
  if (failure || state === 'unavailable') return [
    `${label} 当前无法调用。${version ? '版本在支持范围内' : '未能核实版本'}，请先检查插件是否启用、任务权限和浏览器工具模式，再核对浏览器与 DSH 版本兼容性。不要重复导航或点击。`,
    `${label} 目前無法呼叫。${version ? '版本在支援範圍內' : '無法核實版本'}，請先檢查外掛是否啟用、任務權限和瀏覽器工具模式，再核對瀏覽器與 DSH 的版本相容性。請勿重複導覽或點擊。`,
    `${label} could not be called. ${version ? 'The version is supported.' : 'Version unverified.'} Check plugin enablement, task permissions, browser tool mode and DSH version compatibility. Do not repeat navigation or clicks.`,
  ][i];
  if (state === 'unknown') return [
    `无法核实 ${name} 的安装版本。请在插件管理中检查版本（支持 ${supported}）。`,
    `無法核實 ${name} 的安裝版本。請在外掛管理中檢查版本（支援 ${supported}）。`,
    `Could not verify the installed ${name} version. Check Plugin Manager (supported: ${supported}).`,
  ][i];
  return null;
}
