# First-party compatibility / 自有浏览器兼容性

[中文](../README.md) · [English](../README.en.md) · [Usage](GUIDE.md) · [Validation](VALIDATION.md)

## Dependencies / 依赖

The [manifest](../package.json) declares the following ranges. They are not a test matrix or a claim that every matching host/platform is verified. 声明范围不等于实机验收范围。

| Component / 组件 | Declaration / 声明 |
| --- | --- |
| Node.js | `>=22.19` |
| DSH | `>=0.2.0-rc.2 <0.3.0 \|\| 0.2.1-rc.2 \|\| 0.2.2-rc.5` |
| `@deepseek-ai/dsh-tools`, `@deepseek-ai/dsh-system-prompt`, `@deepseek-ai/dsh-scope` | Same declared range as DSH / 同 DSH 声明范围 |
| Cordis | `^4.0.4` |
| PDF parser | `pdf-lib` `1.17.1` |
| Third-party DSH browser plugin | Not required / 不需要 |

The bundle contains its own browser components. Installing a third-party DSH browser plugin or its patch is neither a prerequisite nor a recovery step. Electron still requires a suitable Electron runtime supplied and launched by the human; Edge/Chrome require the human to load the bundled extension in the intended existing profile. 组件随包提供，不表示系统已安装或已启动相应浏览器。

## Surface capabilities / 载体能力

| Selection / 选择 | What is available / 能力 | Boundary / 边界 |
| --- | --- | --- |
| `dsh` | Manual view in plugin Settings / 插件设置中的手动视图 | Sandboxed iframe; no cross-origin DOM, inspection or automated click / 无跨域 DOM 读取或自动点击 |
| `sidebar` | Manual view in the conversation sidebar / 会话右侧栏手动视图 | Requires the official host slot; absence or embedding refusal remains a limitation / 缺少官方槽位或拒绝嵌入时不替换载体 |
| `electron` | Separately human-launched bundled application / 人独立启动的随包应用 | Pair and authorize its page; no borrowing an existing personal browser profile / 配对并授权页面，不挪用个人设定档 |
| `edge-existing`, `chrome-existing` | Bundled MV3 extension, current tab authorized by its action / 随包扩展授权的当前标签 | `activeTab` is not all-tabs or all-sites permission; cross-origin access may require a new human grant / 跨源不能自动提权 |

A webpage may refuse framing or embedded sign-in. A panel appearing in DSH does not make that page readable by the plugin. Do not disable site security headers, remove the sandbox, or switch browsers automatically to hide a refusal.

网页可能拒绝 iframe 或嵌入登录；界面出现不代表可检查网页。默认 `dsh` 是手动模式，即使自动收集偏好开启，也不能自动读取或下载其中的页面。官方 Desktop 侧栏禁止下载。扩展要求 Chrome/Edge 116+ 接口与明确匹配的品牌自报；缺失、冲突或其他 Chromium 品牌拒绝配对，不猜测，也不读取 profile 来认证。公开 URL 语法检查不证明 DNS 公网解析。

## Task and protocol / 任务与协议

- A task creates a public request ID. The human uses authenticated Settings to issue a private AP1 pairing code, then enters it only in the selected bundled controller. Do not paste it into chat. 配对绑定任务、目标及连接，不是 profile 的全局授权。
- Codes expire after 120 seconds and are redeemable once; replacing a code invalidates the old one. Connections expire after 30 minutes idle or two hours total, and are revoked on disconnect or task cancellation/disposal. 会话结束后需重新授权，不延用旧码。
- Exactly seven bounded operations are exposed: `open`, `inspect`, `identity`, `href`, `metadata`, `controls`, `click`. These are fixed academic-page actions, not an arbitrary JavaScript or shell interface. 没有凭据读取、Cookie 导出或直接 URL 下载操作。
- Requests and results are associated with one authorized connection. Denial, timeout, cancellation, uncertain execution, a changed tab or a lost grant does not trigger replay or another browser. 一次配对成功也不证明论文、PDF 或文件已核验。
- Human questions still use the host registry and its task policy. Legacy SDK dispatch retains its supported parent/root inputs; current batch dispatch uses `agent`, `toolSet`, `signal` and result association, without invented legacy inputs. Missing host capabilities fail closed.

## Degradation and evidence / 降级与证据

Valid 0.1/0.2 configuration and the four academic tool names remain compatible. This does not retain a connection to an old third-party browser or promise identical automation on every old SDK. The selected surface, task identity, human-confirmation tool and workspace policy must each be available. See [Upgrading](UPGRADING.md).

状态中 `firstParty` 仅说明实现来源；`connected` 说明当前连接，`automation` 说明该连接的操作能力。它们都不是论文身份、验证码已完成或文件保存证明。`manual-only` 是明确的手动能力边界，不是需要安装第三方插件的错误。

Use only results attached to this native source in [Validation](VALIDATION.md). Earlier 0.3.0 builds and older releases are not this implementation's tests. Static source review or a fake browser fixture is not live DSH, extension, Electron, institutional-login or real-download acceptance.
