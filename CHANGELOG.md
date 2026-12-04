# Changelog / 更新记录

## 0.3.0 — Electron-only local variant / 仅内置 Electron 的本地变体

This source keeps package version `0.3.0` at the user's request. It is a separate implementation, not a replacement for an existing GitHub tag, release asset or npm version. Publication requires an unused version/tag and newly verified artifacts; no remote publication is implied here.

本地源码按要求保留 `0.3.0`，与此前交付物分开保存。现有 GitHub `v0.3.0` 不移动；已发布的 npm 同名同版本不可覆盖。

- Use one task-owned Electron window. An explicit approved `academic_proxy_open` starts or connects it; status, check and download never start a browser in the background. / 每个任务使用自己的 Electron 窗口，只有明确打开请求可以启动。
- Bundle the official Electron 45.6.1 runtime for Windows x64 in individually checksummed parts smaller than 25 MB. Other platforms are unsupported and do not fall back to a local browser installation. / Windows x64 随包提供离线运行时，不搜索系统浏览器。
- Remove human pairing, external browser extensions and third-party DSH browser-tool dependencies. Do not borrow a personal browser profile. / 无配对码、扩展安装或个人档复用。
- Handle Electron's dynamically imported desktop entry and remove its internal file-access default without relaxing the effective security checks. Add an explicit, offline `npm run check:window` for the complete source tree. / 修正桌面入口与默认开关检查，增加独立实窗自检。当前实窗未就绪，不作为稳定版推荐。
- Stop at login or human verification in the original task window. Resumption requires a real human response and the same page; no uncertain action is replayed. / 登录与验证码由本人处理，不代填、不解决、不重试验证。
- Collect only an eligible article's actual primary PDF control. Require this click's native completion plus stable, identity-matched bytes in task-authorized storage before reporting a saved receipt. / 点击或打开阅读器都不等于保存成功。
- Preserve old institutional settings and optional naming preferences. `downloadDirectory` remains only the old independent renaming source; it does not feed managed collection. / 旧重命名目录不驱动新的受管保存。

See [Upgrade guide](docs/UPGRADING.md), [Compatibility](docs/COMPATIBILITY.md) and [Validation](docs/VALIDATION.md) for migration, declarations and evidence boundaries. Results from earlier 0.3.0 variants are not reused.

## Earlier implementations / 历史实现

### 0.2.1

- Adapted legacy and newer third-party browser tool names, preserved existing settings, and disabled background navigation that could not prove task ownership.
- 修复工具命名兼容与设置保存；无法证明任务归属的后台导航保持关闭。

### 0.2.0

- Added optional metadata-based PDF naming and Simplified Chinese, Traditional Chinese and US English settings.
- 增加可选论文元数据命名与三语设置。

### 0.1.0

- Initial institutional proxy rules and explicit academic tool workflow.
- 初始机构代理规则与显式学术工具流程。
