# Upgrade and rollback / 升级与回退

[中文](../README.md) · [English](../README.en.md) · [Compatibility](COMPATIBILITY.md) · [Privacy](PRIVACY.md)

## A separate implementation / 独立变体

This Electron-only source keeps local package version `0.3.0`. It does not replace previously delivered directories, the existing GitHub `v0.3.0` tag or published npm bytes. Use a separately approved installation of the reviewed artifact. Do not install two implementations of these same four tools into one profile.

本变体独立保存；旧版文件和远端发行内容不改动。替换当前安装属于另一次明确操作，不因文档生成而自动发生。正式远端分发必须选择未使用的版本/标签，不能覆盖既有版本。

## Settings preserved / 保留的设置

The version-1 settings envelope and revision checks remain. Loading old data fills missing preferences in memory without rewriting the file. A successful later save writes the normalized settings. Older clients omitting new preferences do not reset the already saved values; stale revisions are rejected rather than silently replacing newer changes.

旧机构主机、登录/已代理 URL 模板、启用状态、界面语言、命名开关与字段、旧下载目录都保留。新载体固定为内置 Electron：历史 `browserTarget` 值迁移为 `electron`，不触发旧浏览器或旧配对流程。

| Preference / 偏好 | Default or migration / 默认与迁移 |
| --- | --- |
| `browserTarget` | Fixed to `electron`; not a selectable browser / 固定内置 Electron |
| `autoDownloadEnabled` | `true` when absent / 缺省开启 |
| `autoDownloadFolder` | `download_reference`, relative to the current task workspace / 当前任务工作区相对目录 |
| `allowSkipBlockedPage` | `false` when absent / 缺省关闭放弃选项 |
| `renameEnabled`, `namingFields` | Preserve existing values / 保留旧值 |
| `downloadDirectory` | Preserve the old independent renaming source; not managed-download staging / 保留旧改名来源，不作受管暂存 |

## What changes in use / 使用变化

- Only Windows x64 is supported by this bundle. The official Electron 45.6.1 runtime is supplied with it; no global Electron installation, extension, pairing code or third-party DSH browser plugin is needed.
- 只有明确的 `academic_proxy_open` 请求可以创建任务窗口；状态查询、检查和下载不会启动。窗口关闭或启动失败后，该任务不重开或换浏览器，须由用户发起新任务。
- Each task uses an isolated browser context. Existing personal-browser cookies, saved passwords and institutional sessions are not imported. A new window may therefore need the human to log in again.
- 登录或验证必须在原任务窗口由本人完成。若工具仍报告等待人工，再使用 `academic_proxy_check({ resume: true })` 请求正式确认；确认不重放先前的导航或点击。
- Managed collection no longer searches a configured external folder. It uses the current click's native download completion and private task-authorized staging, then validates the PDF before producing a workspace receipt.
- `downloadDirectory` 只服务旧版可选独立重命名监测，不改变 Electron 的下载流程。原文件夹为空不阻止新的受管保存。

An initial human handoff can already complete confirmation. Do not request another resume after the hold has cleared. Skip, cancellation, timeout or a changed window never counts as verification success. If enabled, abandonment is a separate explicit human decision to end the whole operation, not a recommended workaround.

## Before switching / 切换前

1. Privately back up the current settings and identify the exact old artifact for rollback. Do not attach settings, credentials or real papers to a public issue.
2. Check the new artifact's hashes, Windows x64 requirement, bundled runtime licenses and final validation record.
3. Install only after explicit approval; confirm proxy rules and naming preferences in Settings before opening a page.
4. Use an authorized test page first. Preserve any unresolved live-test limitation rather than treating offline tests as acceptance.

## Rollback / 回退

Close the task-owned window and stop outstanding operations before a separately approved rollback. Restore the original artifact and, when required, the matching private settings backup. Very old versions may reject newer fields; do not repeatedly rewrite the file to make an old version accept it.

已保存的论文、已经发生的文件重命名和浏览器内人工操作不会因回退自动撤销。不要批量移动或删除文件作为升级清理。安全保存失败后的暂存残留应按明确提示和当前文件权限处理。
