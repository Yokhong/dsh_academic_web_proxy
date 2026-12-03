# 使用指南 / Usage

[中文概览](../README.md) · [English overview](../README.en.md) · [兼容性 / Compatibility](COMPATIBILITY.md)

## 1. 保存规则与偏好 / Save rules and preferences

填写机构提供的登录或已代理 URL 模板。只对精确独立主机名应用规则；默认列表不是现成的机构配置。不要根据学校名称猜测模板，也不要在反馈或聊天中分享真实配置。

| 设置 | 用途 / Purpose |
| --- | --- |
| `enabled` | 总开关；关闭时不发起学术操作 / Global switch |
| `browserTarget` | 默认 `dsh`；手动面板、官方侧栏、独立 Electron、现有 Edge 或 Chrome / Explicit surface |
| `autoDownloadEnabled` | 默认开启；仅已授权、可确认论文的载体尝试一次收集 / Conditional collection |
| `autoDownloadFolder` | 默认 `download_reference`；当前任务工作区内安全相对目录 / Workspace destination |
| `downloadDirectory` | 可选既有绝对暂存来源；空值只观察目标目录 / Optional staging source |
| `renameEnabled`, `namingFields` | 自选 `title/author/year/venue/platform`，下划线拼接 / Metadata naming |
| `allowSkipBlockedPage` | 默认关闭；只控制是否提供明确人工放弃选项 / Optional human abandonment |

改偏好后等待“已保存”再生成请求或配对。冲突时先核对当前值，不能直接覆盖他人修改。路径不得逃出当前工作区。目标目录与暂存来源不同，两者均不改变系统默认浏览器或浏览器全局下载位置。

Save settings before issuing a request. `autoDownloadFolder` is a destination, not a browser preference. `downloadDirectory` is an observation source, not a destination. Public-URL syntax checks are not proof that DNS resolves to a public address.

## 2. DSH 面板与官方侧栏 / Manual DSH views

1. 选择 `dsh` 或 `sidebar` 并保存。在原对话调用 `academic_proxy_open`，取得请求 ID。
2. `dsh`：在插件设置填“当前任务的请求 ID”，点“在所选位置打开”。这是手动沙盒 iframe，不提供跨域 DOM 给代理。
3. `sidebar`：回到原对话，在右侧栏向导选择“学术网页代理”，输入 ID 并打开。只使用宿主官方 Browser；缺少槽位或不是原会话时不换载体。
4. 本人处理页面及登录。Desktop 官方侧栏禁止下载；Web 页面、SSO 或出版社可能拒绝嵌入。不去掉沙盒、不覆盖安全头，也不宣称自动检查或 PDF 保存成功。

Manual requests are short-lived and consumed once. Expiry requires a new explicit request, not replay of an uncertain operation. Neither DSH view has the paired clients' automated academic operations. A visible iframe is not permission to read its cross-origin document.

## 3. Edge / Chrome：现有设定档 / Existing profile

不需要其他 DSH 浏览器插件或修改默认浏览器。仅加载本包 [MV3 扩展](../browser-kit/manifest.json)。扩展要求 Chrome/Edge 116+ 的接口，且浏览器必须明确自报对应品牌；缺失、冲突或其他 Chromium 品牌会拒绝配对，不猜测，也不读取 profile 文件来证明身份。

1. 在要使用的正常 profile 打开 `edge://extensions` 或 `chrome://extensions`，启用开发者模式，点“加载解压缩的扩展”，选择完整包的 `browser-kit` 目录，不选择个人 profile 文件夹。
2. DSH 设置选择对应 `edge-existing` 或 `chrome-existing` 并保存。原对话发起学术打开，将返回的公共请求 ID 填入设置，再生成临时码。
3. 核对设置私下显示的本次核准目标地址。本人在正确 profile 的论文标签打开它；代理不读取设置或配对码代替授权。
4. 在该标签点扩展工具栏图标。这一手势只授予该标签 `activeTab`，并打开独立控制窗。核对主机名与标签编号，勾选明确同意，粘贴 AP1 码后配对。保持控制窗开启，勿将码发到聊天。
5. 配对不导航、不重放先前请求。回到原对话，明确请求一次学术打开。核准落点可检查；无关站点、新来源或失去权限时由本人导航，在同一论文标签再次点扩展图标授权。
6. 切换原窗口的活动标签会拒绝操作。换标签须先断开并关闭控制窗，再授权新标签并配对。控制窗关闭、浏览器重启或协议故障也会结束连接。

Load the bundled directory in the intended profile, open the approved target personally, use the toolbar action, verify the host/tab, explicitly consent and pair. The controller only accepts the browser's explicit matching brand report; this is not identity authentication. Permissions are `activeTab`, `scripting` and the local broker endpoint, not cookies, all-tabs, debugger, history or storage. No profile import, direct PDF fetch or downloaded-file read is provided. Do not substitute another browser/profile for a missing grant.

## 4. 独立 Electron / Standalone Electron

本人准备仍受支持的官方 Electron。包中只有应用源码，不带浏览器安装器，也不会自动下载或启动运行时。`<package>` 替换为核对过的完整包目录：

```sh
electron <package>/electron/main.cjs
```

可使用本人明确选择的可执行文件路径。不要加 `--no-sandbox`、远程调试、禁用 Web 安全或个人 `user-data-dir` 参数，不为此修改正在运行的 DSH。入口与细节见 [Electron 说明](../electron/README.md)。

1. 设置选择 `electron`、保存并取得任务请求 ID。生成 AP1 码后，仅本人在本地控制窗点 Pair 配对。
2. 核对设置中的目标地址，在控制窗地址栏人工确认并前往 HTTPS 页面。新来源不能由协议 `open` 擅自导航，必要时再次人工确认。
3. 论文窗口使用临时隔离状态，不继承个人浏览器登录。本人处理原页登录与验证码；弹窗、系统权限请求、证书绕过及自动 HTTP 认证被拒绝。需要新窗的 SSO 可能不兼容，不放宽限制。
4. 默认拒绝下载。确需 PDF 时，在控制窗点“允许一次 PDF 另存为”，只对同页有效 60 秒；本人通过真实控件及系统对话框确认保存位置。对话框出现不等于已经保存。
5. 关闭任一窗口即断开并关闭另一窗口，结束临时登录状态。下次启动不保留该登录；异常退出后的临时文件清理不作绝对保证。

The human launches separate controller and isolated academic windows. The protocol is not an arbitrary script runner and has no direct PDF-fetch operation. Native viewer, SSO and Save As behavior still require real testing; application files alone prove none of them.

## 5. 配对与人工暂停 / Pairing and human holds

- 请求 ID 可交给当前对话，AP1 码和票据不可。设置中的“关闭面板并清除”只清界面，不撤销已配对连接；结束授权请用“断开此连接”或控制窗 Disconnect。
- AP1 码 120 秒到期、只能使用一次；重新生成使旧码失效。连接最多两小时，协议空闲 30 分钟亦失效。断开、任务取消或销毁会撤销；过期重新授权，不自动试码或换浏览器。
- 配对载体检测登录或验证码时停在原标签，提出正式人工问题。本人完成后，明确答复、同连接/同标签身份及就绪复核都通过才解除。绝不操作、重试或绕过验证码。
- 首次确认已经解除时不再 resume；仍暂停才调用 `academic_proxy_check({ resume: true })`。普通 open/check/download 在暂停期间不操作网页或重复提问。解除返回结果，不重放导航或点击。
- 仅开启 `allowSkipBlockedPage` 时可提供独立人工“放弃本次操作”选择，不推荐使用。取消、原生跳过、未联系到本人或仍受阻都不算成功或放弃。

A pairing code authorizes a task connection, not unrestricted browsing. Human confirmation is necessary but insufficient: the same tab must still be identified and ready. Changed tabs, lost connections or missing identity fail closed. Manual DSH views do not gain an automated resume path.

## 6. 收集与回执 / Collection and receipts

配对、连接、打开、点击、保存是不同状态。自动偏好开启时，合格的 `academic_proxy_open` 或无 selector、非 inspect-only 的 `academic_proxy_download` 可尝试一次收集。`autoDownload: false` 只对本次 open 关闭收集，`true` 不覆盖全局关闭。

条件包括核准目标或已核对 DOI 落点、可读且就绪的论文、身份元数据、原连接与标签、唯一可见且无遮挡的主 PDF，以及工作区写入能力。只自动处理同源、同标签直接锚点；跨源、新标签、表单、补充材料、歧义按钮和原生 PDF 查看器转人工。显式 selector 也必须等于唯一确认的主 PDF，没有任意点击后门。

先记录文件基线，只接受新的常规 PDF。文件需稳定至少两秒、可解析且身份唯一匹配，上限 64 MiB；观察窗口有限，不无限等待另存为。明确暂存来源时收集至工作区；空来源只观察目标本身。旧文件、增长中文件、链接、加密/损坏 PDF 或身份含糊均不算成功。

| 结果 | 意义 / Meaning |
| --- | --- |
| `pairing-required` / `manual-surface` | 需要本人授权或打开，没有导航或保存证明 / Human action required |
| `connected` / `opened` | 连接或页面操作确认，不是下载成功 / Connection or page only |
| `clicked: true`, `saved: false` | 控件接受点击，不保证下载 / Click only |
| 文件回执 `saved: true` | 新 PDF 已在工作区核验，含相对路径、文件名、大小、SHA-256 / Verified file |
| `manual-required` / `not-saved` | 按原因转人工，不自动换工具或重试 / No automatic retry |

`method: local-observation`、`nativeDownloadConfirmed: false` 表示文件证据，不是浏览器原生完成事件。回执说明是否保留来源、复制或已在工作区。命名只用选定字段，缺失不编造，空字段集合或全部缺失时保留安全原名；重名不覆盖。权限撤销后不为清理越权删除，可能返回 `cleanupRequired`。

另存为、原生查看器或文件未完成时，由本人在同页处理并选择保存位置。插件不为取得回执重放点击、重新下载或改目录。事后独立核对人工保存的文件，不等于本次自动收集成功。

## 7. 常见情况 / Troubleshooting

| 情况 | 下一步 |
| --- | --- |
| 手动模式无法自动检查 | 这是能力边界；如需受限操作，由人另选并授权配对载体，不自动回退 |
| 无官方侧栏或拒绝嵌入 | 保留限制；不另启隐藏浏览器、不禁用安全策略 |
| 请求过期、任务错误、设置未保存 | 核对原对话和保存的目标，再明确申请新请求 |
| 配对后需人工地址或授权 | 本人导航，Edge/Chrome 在同标签再次点扩展图标 |
| 点击后仍 `saved: false` | 核对真实下载/另存为状态，不再次点击来补回执 |
| 没有文件或写权限 | 核对本人选择的来源、目标及宿主权限，不扫描默认个人目录 |

[隐私 / Privacy](PRIVACY.md) · [升级 / Upgrade](UPGRADING.md) · [验证 / Validation](VALIDATION.md)
