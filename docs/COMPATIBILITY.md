# Compatibility / 兼容范围

[中文](../README.md) · [English](../README.en.md) · [Upgrade](UPGRADING.md) · [Validation](VALIDATION.md)

## Declared dependencies / 声明依赖

The declarations below describe this source manifest, not a claim that every matching version has been tested. Runtime platform support is narrower than the DSH/Node package ranges.

| Component / 组件 | Declaration / 声明 |
| --- | --- |
| Package / 本地包版本 | `dsh-academic-web-proxy` `0.3.0`, Electron-only local variant |
| Node.js | `>=22.19` |
| DSH | `>=0.2.0-rc.2 <0.3.0 \|\| 0.2.1-rc.2 \|\| 0.2.2-rc.5` |
| `@deepseek-ai/dsh-scope`, `@deepseek-ai/dsh-system-prompt`, `@deepseek-ai/dsh-tools` | `>=0.2.0-rc.2 <0.3.0 \|\| 0.2.1-rc.2 \|\| 0.2.2-rc.5` |
| `@deepseek-ai/cordis` | `^4.0.4` |
| PDF parsing / PDF 解析 | `pdf-lib` `1.17.1` |
| Bundled runtime / 随包运行时 | Official Electron `45.6.1`, **Windows x64 only** |

Other OS/architecture combinations fail as unsupported. They do not search for a system Electron, install another runtime, switch browsers or use another user's profile. Do not infer macOS, Linux, Windows ARM64 or other Electron support from the upstream runtime's own release list.

本实现不依赖第三方 DSH 浏览器插件，不调用 `browser_*` 或 `dsh_browser_*`，也不提供 DSH 侧栏/iframe、个人 Edge/Chrome 档或扩展回退。四个公开 `academic_proxy_*` 工具名保持不变，设置仍提供三语界面。

## Runtime distribution / 运行时分发

The complete official Windows x64 archive is preserved across seven ordered parts, each smaller than 25 MB. The [runtime manifest](../runtime/electron-win32-x64.json) records source URLs, whole-archive and per-part hashes, and extracted-file hashes. [Electron's license](../runtime/LICENSE.electron.txt) and [Chromium notices](../runtime/LICENSES.chromium.html) are supplied separately and remain in the original archive.

首次明确打开时在本地验证、重组与解包；这不是首次联网下载安装。缺片、摘要不符、解包失败或平台不符均不以其他运行时补救。完整运行时必须随源码交付根和安装包一起保留，不能只上传 JavaScript 后期待用户自行安装 Electron。

## Task and host boundaries / 任务与宿主边界

- Only an explicit eligible open may start a task-owned process. Status/check/download do not start or retry it. Closure or failure is terminal for that task; only a user-initiated new task can create another window.
- 工具执行保留当前任务身份、取消信号及宿主允许的写入上下文。注册存在、配置为 `electron-only` 或子进程已连接，不等于网页可读或 PDF 已保存。
- Human confirmation uses the host's supported interaction mechanism. Missing confirmation, cancellation, an unavailable person or changed page cannot be treated as success.
- 受管保存只接受本次已授权点击的原生完成结果，再做稳定性、格式、身份及哈希验证；权限改变后不能绕过宿主继续保存或清理。
- Proxy rules and old naming preferences remain compatible, but unsafe old background navigation, external-directory collection and multi-browser pairing are not preserved as features.

## Expected limitations / 已知能力边界

The browser accepts only syntactically public HTTPS URLs, without userinfo, IP-literal/private-name destinations or nondefault ports; it does not downgrade to HTTP. These URL checks do not prove where DNS resolves. A preserved old proxy template must still satisfy this current navigation policy.

Institution-specific SSO, popup-only login, site challenges, unsupported embedded PDF viewers, encrypted/ambiguous PDFs, changing pages and host write policy can prevent completion. Popups, browser permissions and basic HTTP-auth prompts are not a supported login path; ordinary HTTPS login forms remain human-operated. Human login is not imported from a personal browser. A document visible in a viewer need not produce a managed download event, and an unarmed download or viewer Save As may be refused.

这些情况不允许尝试绕过验证、直接抓取文档 URL、切换载体或重放点击。具体现场结果以[验证记录](VALIDATION.md)为准；旧实现的 CI、安装或浏览器结果不能替代本实现的验收。
