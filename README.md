# DSH Academic Web Proxy — Electron-only

[English](README.en.md) · [使用指南](docs/GUIDE.md) · [升级说明](docs/UPGRADING.md) · [验证范围](docs/VALIDATION.md)

在 DSH 中按机构规则打开学术网页，由插件自带、当前任务独占的 Electron 窗口浏览。无需配对码、浏览器扩展、Edge/Chrome 个人档或第三方 DSH 浏览器插件；不使用 DSH 内置浏览器或侧栏作为替代。

**这是独立的本地 `0.3.0` 变体，不代表已发布。** 旧交付物和 GitHub `v0.3.0` 标签不变；已发布的 npm 版本不可覆盖。正式分发须另选未使用的版本和标签，见[发布指南](docs/RELEASING.md)。

**这是测试候选版：Windows 实窗验收未通过。** 运行时已校验并可离线解包，但空白窗口在就绪前退出；同环境的独立探针把退出位置定位到 Chromium 创建沙箱隔离桌面的检查。具体系统原因未查明。三组 SDK 各通过 388 项，不代表可以登录或下载论文。不要关闭沙箱来启动；见[验证记录](docs/VALIDATION.md)。

## 开始使用

1. 使用 **Windows x64** 和符合[声明范围](docs/COMPATIBILITY.md)的 DSH。完整包随附官方 **Electron 45.6.1** 分片，每片小于 25 MB；首次打开在本机校验、解包，不下载或搜索外部 Electron。其他操作系统/架构不启动。
2. 打开插件设置，检查机构主机及登录/已代理 URL 模板。模板缺省为空，插件不提供或猜测学校凭据、私有地址和代理规则。
3. 确认“自动收集”与工作区相对目标目录，默认分别为开启和 `download_reference`。目标位于**当前任务工作区**；不全局更改浏览器的下载设置。
4. 明确请求 `academic_proxy_open` 打开已获授权、符合规则的公开 HTTPS 学术网址。HTTP、内网地址及含用户名/密码的 URL 不受支持。只有这个入口可以启动当前任务窗口。`status`、`check` 和 `download` 不会启动或重试浏览器。
5. 如遇登录、验证码或人机验证，在**原任务窗口**亲自处理。工具先停止并请求人工确认；若仍处于等待状态，再用 `academic_proxy_check({ resume: true })` 请求确认。已解除等待就无需再次确认。
6. 查看文件回执。**点击成功、PDF 阅读器出现或原生下载结束，都不单独等于论文已保存到工作区。**

窗口关闭或启动失败后，不在同任务自动重开；需要由用户发起新任务。插件不会换浏览器、借用个人档或重放不确定的操作。

## 自动收集与手动点击

- 全局自动收集开启时，`academic_proxy_open` 可在可读、已识别的论文页尝试一次符合条件的主要 PDF 控件；`autoDownload: false` 仅对这次打开禁用收集。`true` 不覆盖全局关闭。
- `academic_proxy_download({ inspectOnly: true })` 只查看控件，不点击。未启用 `inspectOnly`、无 `selector` 且自动收集开启时走受管保存；全局关闭时只列控件。
- 指定 `selector` 仅保留**手动单击**语义，仍须是当前论文页已确认的合格主要 PDF 控件；不会直接抓取或猜测 PDF URL，也不把手动点击报告为保存回执。
- 受管保存必须关联**本次点击、原生下载完成、私有暂存**，再通过任务写入权限、文件稳定性、PDF 解析与论文身份匹配、字节哈希检查。只有成功回执才报告工作区相对路径与文件证据。
- 未开启元数据命名时使用 `document.pdf`，重名不覆盖。开启后按已选 `title`、`author`、`year`、`venue`、`platform` 字段组成名称；缺失字段不编造。
- 站点只打开阅读器、下载未完成、身份不符或宿主不允许写入时，返回具体失败/未保存状态并转人工处理，不自动再次点击。人工另存为本身不是受管保存回执。

## 旧设置与安全边界

0.1/0.2 的机构规则和命名偏好保留。历史 `browserTarget` 统一为 `electron`。旧 `downloadDirectory` 仍可作为**独立重命名监测来源**，但它不驱动自动保存、不充当受管暂存，也不会让插件扫描默认 Downloads/Desktop。

不导入个人浏览器 Cookie、保存密码或历史记录。登录、验证码、2FA 均由本人完成；不代填、不解决、不重试或绕过验证。`resume: true` 是请求真人响应，不是自动同意。跳过、取消、超时、换窗或仍被验证都不算成功；可选“放弃当前操作”默认关闭，只有提供该选项时本人的明确选择才生效，不建议把它当作继续抓取的捷径。

| 工具 | 用途 |
| --- | --- |
| `academic_proxy_status` | 查看配置、任务窗口及收集状态；不启动 |
| `academic_proxy_open` | 在当前任务独占窗口打开认可网址；可按设置收集 |
| `academic_proxy_check` | 检查已存在页面，或显式请求人工恢复确认 |
| `academic_proxy_download` | 查看/手动点击合格控件，或执行受管收集 |

设置提供简体中文、繁體中文、English (US)。[使用指南](docs/GUIDE.md)解释状态和失败处理；[隐私说明](docs/PRIVACY.md)区分暂存、论文、设置与公开发行元数据；[NOTICE](NOTICE)列出随包组件与许可。

## 源码与验证

在完整源码根运行：

```sh
npm ci --ignore-scripts
npm run check
npm test
npm pack --dry-run --ignore-scripts
```

**实窗自检（可选）：** 在已安装依赖的完整源码根、Windows x64 交互式桌面执行 `npm run check:window`。它只启动随包 Electron，要求同一任务的空白窗口通过私有通道返回身份，五秒后关闭。不打开站点、不登录、不下载；可同时目视确认窗口是否出现。自检失败会以非零状态退出，不会换浏览器。默认构建和单元测试均不启动窗口。

[公开仓库](https://github.com/Yokhong/dsh_academic_web_proxy) · [问题反馈](https://github.com/Yokhong/dsh_academic_web_proxy/issues)
