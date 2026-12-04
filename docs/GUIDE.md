# User guide / 使用指南

[中文](../README.md) · [English](../README.en.md) · [Upgrade](UPGRADING.md) · [Privacy](PRIVACY.md)

## 1. Configure once / 首次设置

The plugin uses only its bundled Windows x64 Electron 45.6.1 runtime. You do not select another browser, install an extension, enter a pairing code or import a personal profile. The DSH plugin still needs an authorized installation, but neither installation nor a settings change opens a browser.

在插件设置中确认以下项目。登录模板与已代理模板默认留空，必须使用机构正式提供的规则；示例主机清单不是访问授权。

| Setting / 设置 | Meaning / 含义 |
| --- | --- |
| Enable / 启用 | Master switch for the plugin / 插件总开关 |
| Hostnames and URL templates / 主机及 URL 模板 | Exact institutional routing rules / 机构代理匹配规则 |
| Language / 语言 | `zh-CN`, `zh-TW`, `en-US` |
| Automatic collection / 自动收集 | Default on; applies only to eligible explicit tool flows / 默认开启，仅作用于合格的显式工具流程 |
| Workspace folder / 工作区目录 | Default `download_reference`; relative to this task's workspace / 默认当前任务工作区相对目录 |
| Allow abandonment / 允许放弃 | Default off; only offers a separate explicit human decision / 默认关闭，打开后也只能由本人明确选择 |
| Metadata naming / 元数据命名 | Optional; select title/author/year/venue/platform / 可选，按选定字段命名 |
| Legacy rename source / 旧版重命名来源 | `downloadDirectory`, only for independent legacy renaming / 不用于 Electron 受管收集 |

The destination is not an absolute path, a parent traversal or a browser-wide download preference. Task policy must permit writing there. A valid setting alone does not prove that the current task has permission or that a download completed.

## 2. Open an authorized article / 打开论文

Ask `academic_proxy_open` to open an allowed public HTTPS academic URL. The tool validates the target and proxy rules, then starts one isolated window bound to the current task. HTTP, private-network addresses, URL userinfo and nondefault ports are not accepted. A DOI redirect still needs an eligible recognized landing page; a search page, list page or an unrelated destination is not a downloadable article merely because a PDF link is present.

只浏览时传 `autoDownload: false`。默认情况下，自动收集开启且论文身份、当前页面及唯一合格主要 PDF 控件均已确认，才可尝试一次收集。`autoDownload: true` 不能越过全局关闭。

`academic_proxy_status` reads state without starting anything. `academic_proxy_check` and `academic_proxy_download` need an existing task window and never create one. Closing the window or a failed launch ends this task's browser availability; it is not automatically replaced. The user can start a new task when appropriate.

## 3. Human login and verification / 本人登录与验证

1. When login, CAPTCHA, 2FA or another human-verification page appears, automation stops in the original task window.
2. 本人操作原窗口完成验证，不把密码、验证码或验证链接发到聊天中。代理不输入、模拟、重试或绕过这些步骤。
3. Respond to the formal human request. The tool checks that it is still the same task/window and that the page is ready; the response alone does not prove success.
4. 如果工具仍显示等待人工，可调用 `academic_proxy_check({ resume: true })` 再次请求本人确认。第一次交接可能已完成，已解除等待就不要多做一次确认。
5. Successful resumption ends that check. It does not replay the previous navigation, PDF click or failed download.

While a hold remains, ordinary open/check/download requests do not act on the browser or keep prompting. Skip, cancellation, timeout, missing confirmation, a changed window or a remaining challenge leaves the hold unresolved. If abandonment is enabled and explicitly offered, only the human's clear choice ends the whole operation. Abandonment is not completion and does not authorize another download attempt.

## 4. Inspect, click or collect / 查看、点击与收集

| Request / 请求 | Behavior / 行为 |
| --- | --- |
| `academic_proxy_download({ inspectOnly: true })` | Inspect eligible controls only; no click / 只查看，不点击 |
| No selector, not inspect-only, collection on / 非只读、无选择器且开启收集 | Use the managed collection flow / 受管收集 |
| No selector, not inspect-only, collection off / 非只读、无选择器且关闭收集 | List controls only / 只列控件 |
| Explicit `selector` / 明确选择器 | One permitted manual click, not a saved receipt / 单次手动点击，不报告保存成功 |

The selected control must actually belong to the current article's primary PDF. The plugin does not invent selectors from a URL, click unrelated/supplementary controls, fetch a guessed document URL or use an alternative browser to bypass an unavailable page. Ambiguous, incomplete or changed-page evidence stops the operation.

### Managed save evidence / 受管保存证据

1. Check current task identity, destination and write permission before preparing private staging.
2. 将一次下载许可绑定到本次合格 PDF 点击；只接收关联的 Electron 原生下载。
3. Wait for that download's native completed state within the operation's deadline. Cancellation, interruption or timeout is not success and does not replay the click.
4. 再核对暂存文件稳定、可解析为 PDF、与当前论文身份匹配，并计算字节哈希；最终写入仍须通过当前任务权限。
5. Return a verified workspace receipt only after final file validation. A collision gets a non-overwriting name; other files are not replaced.

Without metadata naming, the initial name is `document.pdf`. When naming is enabled, selected metadata fields are joined with underscores and sanitized to a bounded filename. Missing values are reported, not fabricated; a safe default name is used when the selected fields cannot form one. File dates are not invented publication years.

A receipt is stronger than a click, an open viewer or a native event. Read the actual saved flag, workspace-relative filename and byte/hash evidence returned by the completed operation. Do not infer a save from a preceding prepared/armed/clicked state.

## 5. When saving cannot finish / 无法完成时

- **PDF viewer only / 仅打开阅读器：** inspect or read it manually in the original window. Downloads outside the armed managed operation can be refused; a viewer's Save As is not guaranteed and is never automatically a managed receipt. Do not repeat tool clicks to force one.
- **No completion or changed page / 未完成或页面改变：** preserve the failure, stop the operation and let the user decide the next task. Do not guess a PDF URL.
- **Policy denied / 权限拒绝：** the plugin cannot grant itself access, redirect to another directory or delete files after losing permission. Report any explicit cleanup requirement instead.
- **Runtime unsupported or damaged / 运行时不支持或损坏：** no global Electron, system browser or automatic download fallback is used. Report the runtime failure; repair or reinstall needs separate authorization.
- **Human action pending / 等待人工：** stay on the original window and obtain a real response. Unavailable human interaction is not consent.

The old `downloadDirectory` belongs only to the optional independent rename monitor. Managed collection never scans it, Downloads or Desktop to find a convenient file. Keep legacy renaming off unless that separate behavior is wanted.

## 6. What still needs verification / 验证边界

See [Validation](VALIDATION.md) for actual recorded evidence. Source labels and simulated replies do not verify rendered settings, accessibility, institutional login, CAPTCHA handoff or a real browser download. The current source version alone does not establish that any package was installed or published.
