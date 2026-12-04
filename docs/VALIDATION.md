# Validation scope / 验证范围

[中文](../README.md) · [English](../README.en.md) · [Compatibility](COMPATIBILITY.md) · [Releasing](RELEASING.md)

This document applies only to the Electron-only local variant with bundled Windows x64 Electron 45.6.1. Earlier dependency-based or manually paired 0.3.0 implementations and 0.1/0.2 releases are not evidence for this source. No earlier test counts, archive hashes, installed states or live-browser outcomes carry over.

必须区分“声明支持”“已连接”“原生下载完成”和“工作区文件回执”。任何前一层都不能自动证明后一层。没有真实可控窗口或人工授权时，保留未验收项，不通过其他浏览器、模拟截图或安装修复伪装成实际 UX 验证。

## Evidence levels / 证据层级

| Evidence / 证据 | Establishes within its scope / 范围内可证明 | Does not establish / 不能证明 |
| --- | --- | --- |
| Source and docs review | Manifest, labels, contracts and guards / 声明及代码衔接 | Real rendering or interaction / 真实界面与交互 |
| Synthetic unit/IPC tests | Specified fake process, page and human-response cases / 模拟分支 | Real Electron window, website or person / 实机与真人 |
| Runtime archive/hash checks | Exact packaged parts and extracted byte identities / 运行时字节身份 | Successful browser startup or trustworthy site content / 启动与站点真实性 |
| Real local PDF fixtures | Parsing, identity matching, no-overwrite and file hashes / 指定文件行为 | A real browser click or native download event / 真实点击与原生事件 |
| Native completion evidence | The matched child's bounded download result / 关联下载事件 | Final PDF identity or task-authorized workspace save / 最终身份及保存 |
| Verified workspace receipt | Final allowed file and returned byte evidence / 实际最终文件 | Unperformed login steps or other sites/versions / 未执行流程或其他站点 |
| Live human acceptance | Only the observed window, action and outcome / 已观察路径 | All platforms, institutions or future releases / 所有环境 |

## Independent settings review / 独立设置审查

The review scope is the three-language settings source and its links to the final tool, runtime and save contracts: discoverability, the main workflow, status/error feedback and consistency. This is not rendered-UI acceptance.

重点检查仅内置 Electron 的入口、Windows x64 提示、配置状态不冒充窗口状态、工作区目标与旧命名来源分离、自动/手动点击的区别、人工恢复与关闭后的处理、文件名预览，以及保存冲突和草稿恢复。实际布局、主题、缩放、键盘焦点、屏幕阅读器与真实原窗口交接仍需现场验证。

本轮独立源码审查推动并复核了三语的 Windows/运行时提示、关闭或启动失败后的新任务说明、两种收集入口、默认文件名与旧监测来源的区别，以及仅在仍等待时请求人工恢复。源码可见标签关联、状态/错误角色、草稿恢复及响应式样式，不等于真实辅助技术或布局验收。样式仍含硬编码色值，不能声明已全部采用主题 token，或已通过主题/对比度检查。

## Required acceptance paths / 应覆盖的验收路径

1. **Bundled runtime:** verify official provenance, all parts, whole-archive/extracted hashes and licenses; test missing/corrupt parts and unsupported platforms without an external-runtime fallback.
2. **Task ownership:** explicit open starts at most one task window; status/check/download never start it; other tasks cannot act on it; close, failure and cancellation do not auto-restart or replay actions.
3. **Settings:** test old version-1 migration, preserved preferences, fixed Electron selection, empty proxy defaults, invalid destinations and concurrent-save conflict recovery in all three languages.
4. **Human hold:** on an authorized test page, stop and request a real response in the original window. Cover still-held resume, cancellation, unavailable human interaction and optional explicit abandonment. Never solve or retry CAPTCHA to pass a test.
5. **Managed download:** bind one real eligible article control to one native completion; reject unrelated downloads, repeats, interruption, changed pages and timeout. Verify task permission, private staging, stable matched PDF bytes, hashes, collisions and cleanup limitations.
6. **Manual path:** inspect-only never clicks; an explicit selector never becomes a saved receipt merely because clicking succeeded. Viewer/manual Save As behavior must be reported as observed, not inferred.
7. **Delivery:** inspect packed contents and isolated installation of the actual archive, check self-contained relative links and license resources, and compare final source/runtime bytes to the frozen evidence.

## Frozen-source results / 冻结源码结果

The three Windows x64 runs below used the same code, tests, package manifests and bundled runtime inputs (input-set SHA-256 `8804807ff61b1e1422e07b341898c5ce5b3fdf310519c7c83f9b1f28d4bd47fb`). Each ran `node scripts/check.mjs` (24 JavaScript files and the runtime checks) and `node --test --experimental-test-isolation=none test/*.test.js` in its own dependency tree.

| Node | DSH SDK | Passed | Failed / cancelled / skipped / todo |
| --- | --- | ---: | --- |
| 22.19.0 | 0.2.0-rc.2 | 388 / 388 | 0 / 0 / 0 / 0 |
| 24.19.0 | 0.2.1-rc.2 | 388 / 388 | 0 / 0 / 0 / 0 |
| 24.19.0 | 0.2.2-rc.5 | 388 / 388 | 0 / 0 / 0 / 0 |

All seven parts reassembled to the pinned official Electron 45.6.1 Windows x64 archive (158,652,403 bytes; SHA-256 `e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d`). The offline extraction check matched all 73 expected files. This is an integrity and packaging result, not a real-window result.

**Real launch: failed before readiness.** Two application-entry issues were corrected: Electron dynamically imports this entry, and Electron itself sets a file-access switch before app startup. The entry runs in the browser process, rejects explicitly unsafe arguments and removes the built-in switch before verifying the effective security settings. On this host, the opt-in `npm run check:window` still failed with `ELECTRON_HOST_IPC_DISCONNECTED`. No original blank-window identity was acknowledged. A separate offline GUI fixture did not reach native PDF completion. Neither result is a pass.

**Where startup stopped.** A direct launch of the exact official 45.6.1 executable, without the plugin, IPC or an academic URL, also exited with `0x80000003` before printing its version. Its matching official symbols map the recorded exception address to [Chromium's Windows sandbox initialization check](https://github.com/chromium/chromium/blob/156.0.8078.129/sandbox/policy/sandbox.cc#L67-L71), immediately after `CreateAlternateDesktop`. The specific Windows error and the reason for that failure were not captured. A separately verified 44.12.1 executable also failed the same version-only comparison; it is not a fallback. This does not establish the cause of every IPC disconnect or a failure on every Windows desktop.

**Reproduce on an independent Windows x64 desktop.** In the complete source root run `npm ci --ignore-scripts`, then `npm run check:window`. Only the latter requests a real blank window. A successful exit means the same task reported an empty window twice, not that someone saw it or authenticated. Visibility is a separate human check. The workflow also offers this check as a manual Windows option; no hosted check was executed for this delivery. If startup fails, keep the short error code; do not send local paths or credentials, change system permissions or turn off Chromium security.

**验收结论：** 已验证离线资源字节、窗口协议的模拟分支、真实的合成 PDF 文件及工作区写入检查。未证实真实窗口能在目标桌面就绪；未完成真实机构登录、人机验证或出版商 PDF 保存。未替换当前 DSH 配置，未执行这一变体的托管 CI 或远程发布。最终 ZIP、npm 包与隔离安装的结果另列于交付清单，避免自引用包哈希。
