# Privacy and data boundaries / 隐私与数据边界

[中文](../README.md) · [English](../README.en.md) · [User guide](GUIDE.md) · [Validation](VALIDATION.md)

## Task-owned browsing / 当前任务浏览

This variant uses its own isolated Electron process and browser context. It does not import a personal Edge/Chrome profile, saved passwords, cookies, history or another task's page. It does not pair through a code or expose a browser-control endpoint for other programs to discover. The parent and its child communicate through their owned process channel.

网页仍会向网站发送正常浏览请求。本人在原窗口登录后，该临时会话会包含相应 Cookie 和网页状态；“不导入个人档”不等于“登录过程不产生会话数据”。窗口运行会使用本程序拥有的临时缓存、日志与崩溃目录，正常退出会尝试清理；异常退出或文件被占用可能留下残留。网站及机构自己的数据政策仍适用。

The bundled runtime is verified and extracted locally. Runtime startup does not search the machine for another browser, read environment-based Electron overrides or download a replacement. Only Windows x64 is supported by this bundle. Closing or failing the window does not silently reopen or switch it.

## Human information / 人工敏感信息

Passwords, login codes, CAPTCHA answers and 2FA belong in the original human-operated page, not in chat, screenshots, issue reports or plugin settings. The agent must not enter, solve, simulate, retry or bypass them. A formal confirmation only permits checking the same task window; it does not authorize replay of an earlier click.

工具可能返回论文标题、作者、DOI、页面状态、文件名及工作区相对路径。这些数据可能体现研究方向，也可能由 DSH 对话记录保留。报告问题前请自行删去私人论文、机构模板、带签名的 URL、截图中的账号与未脱敏日志。

## Files and staging / 文件与暂存

- Managed collection uses private per-operation staging inside a task-authorized workspace destination. It accepts the download bound to the current permitted click, not an arbitrary existing local file.
- 原生完成后仍须验证稳定性、PDF 格式、论文身份与字节哈希。只有通过最终写入检查才报告保存；不能仅根据点击或事件称成功。
- Existing destination files are not overwritten. The plugin does not globally redirect browser downloads or use `downloadDirectory` as a managed-save source.
- 暂存清理也受当前权限约束。取消或失败可能需要清理；失去权限后不会绕过策略删除文件。若返回清理提示，按当前权限由本人处理，不能据此声称磁盘上绝无残留。
- Saved papers remain user files after an operation or rollback. Browser shutdown is not secure erasure of papers, operating-system caches or externally retained copies.

## Existing settings / 原有设置

Institutional hostnames and proxy URL templates, language, naming choices and the old `downloadDirectory` remain local plugin settings. Templates and the old directory default to empty; no private institution values are distributed. Historical browser choices normalize to `electron`, not to another user's browser profile.

若启用旧版独立重命名监测，它会观察本人明确配置的 `downloadDirectory`，按旧规则匹配符合条件的新 PDF。这与受管收集是两个流程；该目录可能包含其他来源文件，不能把监测匹配说成当前任务的原生下载证明。不需要此功能时保持关闭。

The plugin does not upload PDF bytes for metadata extraction. Local PDF parsing and file hashing do not themselves prove that host logging, visited sites, operating-system facilities or dependencies collect no data. This document is a bounded description of this implementation, not a blanket anonymity guarantee.

## Public distribution / 公开发布

The source, archives and bundled runtime must exclude real settings, personal browser data, credentials, private papers and machine-specific logs. The official Electron and Chromium license files are intentionally included; see [NOTICE](../NOTICE).

包体检查与平台元数据是不同范围。npm 的发布账号、维护者邮箱、来源字段以及 Git 提交身份可能公开，即使 README 和包内没有作者邮箱。新版本不会自动清除旧版本元数据、旧 Git 历史、缓存或第三方副本。不得用“本次包体扫描无命中”声称所有历史均无隐私信息。
