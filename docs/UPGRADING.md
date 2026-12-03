# Upgrade to the first-party implementation / 升级至自有浏览器实现

[中文](../README.md) · [English](../README.en.md) · [Compatibility](COMPATIBILITY.md) · [Privacy](PRIVACY.md)

## Before installing / 安装前

Privately back up the intended profile's plugin settings and retain the matching prior package. Install only a reviewed archive through the host's normal plugin management flow. This guide does not install anything, authorize a remote publication, or claim that this source is npm `latest`.

升级前私下备份设置并保留对应旧包。此实现不要求安装、启用或补丁修改第三方 DSH 浏览器插件，也不自动卸载你为其他用途安装的插件。不要覆盖此前已经交付的归档或移动已有发布标签。

## Settings remain version 1 / 配置封套仍为版本 1

The envelope remains `{ version: 1, revision, settings }`; `version` is not the package version. Valid 0.1/0.2 proxy rules, hostname lists, language, source directory, rename switch and selected filename fields remain intact. Loading fills missing defaults in memory without rewriting the original file. A later valid save persists them with revision checks.

旧配置仍有效；加载不静默重写。旧客户端省略的新偏好应保留已保存值，过期 revision 不得覆盖他人修改。损坏或缺少 settings 对象不等于“重置为默认值”。保留备份后再处理损坏文件。

| Preference / 偏好 | Missing-field default / 缺失时默认 | Review after upgrade / 升级后确认 |
| --- | --- | --- |
| `browserTarget` | `dsh` | Manual plugin view, not an inherited third-party browser connection / 手动面板，不继承旧浏览器连接 |
| `autoDownloadEnabled` | `true` | Conditional only; manual DSH surfaces cannot automate / 仅满足条件时尝试，手动视图不自动下载 |
| `autoDownloadFolder` | `download_reference` | Relative to the current task workspace / 相对当前任务工作区 |
| `allowSkipBlockedPage` | `false` | No abandon option by default / 默认不提供放弃选项 |

Missing 0.1 language/naming preferences retain the original defaults: `zh-CN`, renaming off, `title/year/platform`, and an empty `downloadDirectory`. Existing values, including an empty field selection, are not replaced.

## Reauthorize the chosen surface / 重新授权选定载体

1. Review the saved proxy rules, selected surface and automatic-download preference. Do not infer a successful migration from a visible settings card alone.
2. For DSH manual views, create a request with `academic_proxy_open` and open it through the plugin's human UI. The sidebar requires the official slot; webpage framing may be refused.
3. For Edge/Chrome, load the bundled extension in the intended existing profile, authorize the intended current tab and pair its controller. For Electron, personally launch the bundled application and pair its control window. Follow [Usage](GUIDE.md); no arbitrary browser or substitute profile is launched automatically.
4. Issue a fresh academic request after pairing. Pairing is not navigation and does not replay the earlier request. Existing session cookies stay under the chosen browser's control; the plugin does not import, copy or expose them.

需重新确认载体和当前标签授权。旧工具名字、旧配对、旧 profile 状态或旧测试通过，都不能替代当前任务的同意与能力检查。跨源跳转失去授权时由人重新操作；不自动扩大权限。

## Behavior changes / 行为变化

- Only an explicitly requested, identified article and its confirmed visible primary-PDF control are eligible. Even a supplied selector is not permission to click arbitrary links. 打开可传 `autoDownload: false` 单次只浏览，`true` 不覆盖全局关闭。
- On login or CAPTCHA, stop in the original tab. A real human confirmation and same-tab ready check are required; use `resume: true` only while still held. There is no automatic replay. 跳过、取消、超时不是成功；放弃仅在允许提供时由人明确选择。
- `downloadDirectory` is an optional explicit absolute staging source, not the destination. Empty observes only the workspace destination. `autoDownloadFolder` never changes a browser's global download setting. 需要另存为时由人选择；插件不搜索默认 Downloads 或桌面。
- Saving still requires a verified new-file receipt, not a click, viewer or pairing success. Workspace collection preserves the source; legacy in-place renaming is a separate optional function. 二者不应混同。

## Rollback / 回退

Stop the plugin through the host and disconnect its controllers before rollback. Retain the current settings privately, reinstall the intended prior package, and restore that version's matching backup. Older validators may reject newly saved fields even though the envelope stays version 1. Do not delete the only configuration copy to hide an error.

回退不会撤销已复制文件、已完成改名、浏览器登录状态或宿主日志；关闭设置也不等于清除这些数据。重新启用旧版浏览器能力需要单独核对，不能复用本实现的配对授权。
