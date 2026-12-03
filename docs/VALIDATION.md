# Validation scope / 验证范围

[中文](../README.md) · [English](../README.en.md) · [Compatibility](COMPATIBILITY.md) · [Releasing](RELEASING.md)

This document applies only to the first-party source containing the bundled MV3 extension, standalone Electron application and task-bound broker. Earlier 0.3.0 dependency-based builds and 0.1/0.2 releases are not evidence for this implementation. No old test totals, archive hashes or live-browser outcomes are inherited.

本文区分源码核对、离线测试、宿主界面与真实网站/文件验收。声明支持范围、成功配对、工具返回以及文件回执也属于不同层级，不能互相替代。

## Evidence levels / 证据层级

| Evidence / 证据 | Can establish / 可证明 | Does not establish / 不能证明 |
| --- | --- | --- |
| Source and documentation review | Declared defaults, protocol, guards, labels and documented flow / 声明与代码衔接 | Rendered UI, actual browser or site behavior / 真实界面与站点行为 |
| Unit or synthetic fixtures | Behavior for specified inputs and simulated page/host results / 指定输入行为 | Actual DSH policy, extension permission prompts or live DOM / 真实宿主与授权 |
| Real local HTTP with a fake page | Broker parsing, request/result association, cancellation and bounded transport / 本机协议 | Real extension/Electron page execution, SSO or downloading / 浏览器执行与下载 |
| Host-visible interaction | Only the exact observed DSH surface, human action and result / 实际观察到的路径 | All host versions, other profiles or unavailable surfaces / 其他环境 |
| Stable matched workspace PDF | File identity and byte evidence for that observed new file / 对应文件证据 | A native download event or every step's automatic success / 原生事件或全链自动化 |

## Documentation review performed / 本轮文档核对

The documentation was reconciled against the native manifest, first-party tools, broker, Settings routes/UI, MV3 manifest/controller, Electron controller and workspace receipt logic. The review separates:

- the two manual DSH views from the three paired targets;
- public request IDs from private UI-only pairing codes and approved target addresses;
- current-tab authorization from all-tabs/all-sites access;
- an initial human question from a still-pending `resume: true` request;
- optional staging sources from workspace destinations and global browser settings;
- a permitted click from a verified saved-file receipt.

这是静态核对。没有通过替代浏览器、模拟截图或安装修复伪装为 UX 验收；当前文档工作没有可控制的 DSH 侧栏证据，也没有实际启动扩展或 Electron。

## Live acceptance still requires / 仍需真实验收的路径

1. **DSH discoverability and feedback:** open the plugin Settings and original conversation's sidebar guide; verify saved-state gating, labels, expired requests, official-slot absence and iframe refusal without browser substitution.
2. **Existing profile:** load the bundled extension in the intended supported Edge/Chrome profile; verify a real toolbar grant, tab/hostname confirmation, unchecked consent, pairing, cross-origin reauthorization, wrong-tab rejection and disconnect.
3. **Standalone application:** launch the reviewed entry with a supported official Electron runtime; verify isolated windows, human navigation, popup/permission refusal, same-page one-time Save As and close cleanup.
4. **Human verification:** on a properly authorized test page, verify stop, original-tab handoff, real response, same-tab readiness, cancellation and optional explicit abandonment. Never solve or retry CAPTCHA for a test.
5. **PDF evidence:** use an authorized fixture or permitted paper, confirm an eligible real primary control, handle any save dialog personally, then verify the actual new file and receipt. Do not repeat a download merely to produce a passing result.
6. **Accessibility and presentation:** inspect actual layouts, focus order, keyboard controls, status announcements, zoom and three-language copy. Source labels alone are not an accessibility pass.

没有可控制的载体或缺少人工授权时，记录具体阻塞并保留该项未验；不转用另一个浏览器/profile 来消除阻塞，不修改宿主全局设置或跳过安全边界。

## Final frozen-source results / 冻结源码后的结果

On 2026-12-04 the same first-party runtime and test sources were checked in three isolated Windows x64 dependency trees. Each used `node scripts/check.mjs` and `node --test --experimental-test-isolation=none "test/*.test.js"`. The manifest and 26 runtime scripts passed the static check in each tree.

| Node | DSH tools SDK | Passed / total | Failed / cancelled / skipped / todo |
| --- | --- | --- | --- |
| 22.19.0 | 0.2.0-rc.2 | 343 / 343 | 0 / 0 / 0 / 0 |
| 24.19.0 | 0.2.1-rc.2 | 343 / 343 | 0 / 0 / 0 / 0 |
| 24.19.0 | 0.2.2-rc.5 | 343 / 343 | 0 / 0 / 0 / 0 |

These are three runs of the same suite, not 1,029 different scenarios. Tests exercise the first-party loopback protocol, fixed page actions, official sidebar contract through a mock host, witnessed navigation, human-gate behavior, and workspace PDF receipts. The file test parses a generated PDF, compares source and destination hashes, and verifies that the source is preserved. Browser pages and human replies are simulated; a real HTTP connection or file does not turn them into a live browser or human acceptance test.

三组测试均针对本次第一方实现，不含真实个人浏览器、机构会话或验证码。源码 ZIP 与 npm 包的逐文件比对、最终归档摘要以及隔离安装结果由随交付物单独提供的 `VALIDATION.json` 和 `SHA256SUMS.txt` 记录，以免产生自引用校验值。未在真实 DSH 配置中安装，未执行托管 CI 或远程发布。
