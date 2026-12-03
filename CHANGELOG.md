# Changelog

## 0.3.0 — first-party browser source / 自有浏览器源码

- Replace the third-party browser-plugin dependency with bundled, task-authorized browser components. 本实现不需要 `dsh-builtin-browser` 或其补丁，也不调用其浏览器工具作为后备。
- Provide manual DSH settings-panel and conversation-sidebar views, a separately human-launched Electron application, and a bundled Edge/Chrome MV3 extension for a human-authorized tab in an existing profile. 手动 iframe 不提供跨域页面读取；载体不可用时不偷偷换浏览器。
- Bind pairing to one task, surface and connection. Only authenticated Settings exposes a short-lived, one-use AP1 code; tools return a public request ID, not the code. 断开、过期或任务结束后重新配对；配对本身不重放打开或点击。
- Restrict the local protocol to `open`, `inspect`, `identity`, `href`, `metadata`, `controls`, and `click`. There is no arbitrary-script, credential-read, cookie-export, or direct-download operation. 专用操作不等于任意浏览器控制。
- Preserve the four `academic_proxy_*` tools and valid 0.1/0.2 settings. The default DSH surface is manual; automatic collection remains conditional on an authorized, readable article tab and workspace permissions. 旧配置兼容不代表保留旧第三方浏览器连接。
- Stop for human login or CAPTCHA in the original tab. Only explicit confirmation plus a same-tab recheck can resume; abandonment is an optional human decision, never a recommended shortcut. 不解答、不重试、不绕过验证码，不自动重放。
- Keep the workspace-relative `download_reference` destination, optional explicit staging source, metadata naming, and verified new-PDF receipts. A click, pairing code, viewer or Save As dialog is not a saved file. 文件收集不改浏览器全局下载目录。
- Rewrite bilingual setup, compatibility, privacy and release guides for this implementation. [Validation](docs/VALIDATION.md) distinguishes native-tree evidence from earlier builds; no inherited test totals or publication claims.

This entry describes source changes, not a published release or a completed live-browser test. 本条目不是远端发布或真实浏览器验收记录。

## 0.2.1 — historical / 历史版本

- Adapt legacy and modern third-party browser tool names through the host registry.
- Disable background navigation without proven task ownership; strengthen block detection, click acknowledgement and configuration handling.
- Retain conservative PDF renaming and old settings. These browser adapters are superseded by the first-party design above.

## 0.2.0 — historical / 历史版本

- Add Simplified Chinese, Traditional Chinese and US English settings, plus optional metadata-based PDF renaming.
- Require local completion evidence and an unambiguous article match before renaming; otherwise keep the original file.

## 0.1.0 — historical / 历史版本

- Add proxy templates, exact independent hostnames, saved settings and four academic tools.
- The original profile-scoped monitor is not authority to control other tasks in this implementation.
