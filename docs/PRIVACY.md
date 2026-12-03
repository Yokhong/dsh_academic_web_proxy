# Privacy and authorization / 隐私与授权

[中文](../README.md) · [English](../README.en.md) · [Usage](GUIDE.md)

## Data and scope / 数据与范围

- **Saved preferences:** institution-provided templates, exact hosts, language, selected surface, local staging path, relative destination and filename choices. These may identify an institution, computer layout or research interest. 设置及备份应私下保存。
- **Task pairing:** a public request ID identifies a request; the private AP1 code and connection ticket authorize one selected client for that task. Settings displays the code only to the human. Never paste codes or tickets into chat, screenshots or issues. 请求编号不是私密码，也不是已打开网页的证明。
- **Authorized page:** bounded page state, URL, article metadata and real PDF-control information support the seven fixed academic operations. There is no general script, password-input reader, cookie-export or direct-download command. 固定操作不提供任意页面控制。
- **Files:** destination/source baselines and eligible PDF bytes support matching, copying and hashing. A filename, title and receipt can still reveal research data. 不把文件名或回执视为天然不敏感。

The plugin does not send telemetry or upload PDFs. This is not a claim that the chosen website, institution, browser or host stores nothing. Browser requests still reach the chosen sites, and DSH may retain tool results in conversations or logs.

插件不代填凭据、不解决或绕过验证码。你在网站中手动输入的信息仍由该网站及浏览器处理；“不导出 Cookie”不表示浏览器不使用 Cookie 完成正常登录。

## Surface-specific boundaries / 各载体边界

**DSH views:** the Settings panel uses a sandboxed iframe; the conversation sidebar uses the host's official Browser slot after a human click. Neither gives this plugin cross-origin DOM or permission to disable framing protection. The Desktop sidebar prohibits downloads, and sites may reject Web embedding, including SSO. Manual browsing is not evidence that automated inspection is available.

**Existing Edge/Chrome profile:** the human loads the bundled extension and grants its action access to the intended current tab. This uses that browser's existing login state without reading profile files or copying credentials. The controller requires an explicit matching browser brand report, which is a compatibility check, not identity authentication. It is not all-tabs/all-sites authority. A navigation or permission change may require a fresh human grant; another tab or profile is not silently substituted.

**Standalone Electron:** the human launches the bundled application separately. Its academic page is isolated from the controller and is not a copy of a personal Edge/Chrome profile. Login and download dialogs remain human operations. Do not assume it has the same sign-in state as your regular browser.

现有浏览器的登录状态留在原浏览器；独立应用不接管个人设定档。DSH 手动视图、浏览器扩展及独立应用是不同安全边界，不能因为某个载体受阻就自动切换到另一个。

## Local pairing channel / 本机配对通道

The broker accepts only the fixed protocol for the task's selected client. AP1 codes expire after 120 seconds and are one-use; reissuing invalidates the previous code. Connections are bounded by idle and absolute lifetimes and are revoked on disconnect, cancellation or disposal. The extension origin is bound at pairing; ordinary webpages are not authorized clients.

配对信息具有授权效力，即使传输只在本机也必须保密。泄露或选错任务时在设置或控制器中断开，再为正确任务重新配对；不要把码发给代理代输。关闭设置或清除码的显示不等于断开。页面身份、权限或结果不确定时停止，不因“本机通信”而信任任意结果。公开 URL 的语法检查不是 DNS 公网地址或 DNS 重绑定隔离的证明。

## PDF handling / PDF 处理

`autoDownloadFolder` is a safe relative destination under the current task workspace. `downloadDirectory` is an optional explicit absolute source; empty means observing only the destination. No setting redirects global browser downloads or enables a search of default Downloads/Desktop folders. Only a new, stable, parseable, identity-matched PDF qualifies for a receipt. Existing targets are not overwritten and the source is retained.

目录中的文件不自动带有浏览器任务来源证明。基线与身份匹配是保守的文件观察，不是原生下载完成事件。旧监测器可能在明确来源目录内改名，与工作区复制不同。关闭偏好不会撤销已完成的文件操作；权限撤销后也不会为清理而越权删除文件。

## Sharing and publication / 反馈与发布

Share only redacted version/state names and a minimal reproduction. Exclude pairing codes, tickets, credentials, cookies, institution templates, full local paths, signed PDF URLs, real papers, raw logs and personal browser-profile data. Review screenshots for tab titles, account names and pairing text before sharing.

包体不写邮箱，不保证 npm 或 GitHub 平台元数据没有账号、邮箱或历史路径。新版本不会删除旧记录。发布隐私需要核对实际远端产物和元数据，不能用本地源码扫描代替；本文不授权改写历史、撤包或修改账号。
