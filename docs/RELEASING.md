# Release checklist / 发布检查表

[中文](../README.md) · [English](../README.en.md) · [Validation](VALIDATION.md) · [Privacy](PRIVACY.md)

This checklist is not permission to install, publish or alter a remote repository. This separate local variant deliberately keeps package version `0.3.0`; that does not make the version reusable. Do not move the existing GitHub `v0.3.0` tag, replace its assets or try to overwrite an existing npm version.

正式分发前必须确认目标包名权限、已发布版本和标签。若 `0.3.0` 已存在，选择新的唯一版本/标签，统一修改 manifest、锁文件、检查和说明，再重新验证、打包与计算校验值。不能把当前本地变体冒充旧远端版本的同一内容。

## 1. Freeze the complete source / 冻结完整源码

- Preserve only this Electron-only implementation, not files from older pairing or third-party-browser variants. Review task identity, private IPC, human holds, no automatic restart/replay and exact-click native download binding.
- 保留完整运行时代码、公开测试、构建/校验脚本、锁文件、三语设置资源、文档及许可。完整 GitHub 源码与较小的运行时 npm 文件集合是不同产物；不要从缺少测试的解包 npm 目录重新构建。
- Include all bundled runtime parts, the runtime manifest and official license/notices. Check every part is smaller than 25 MB, reconstructs the exact official archive and matches the frozen manifest. No first-run network download is part of this release.
- 不包含个人档、Cookie、凭据、真实论文、机构模板、私有暂存目录、机器路径或未脱敏日志。示例与测试必须明显是合成数据；受限离线验收工作区不直接进入公开源码。

From the complete source root, record actual results:

```sh
npm ci --ignore-scripts
npm run check
npm test
npm pack --dry-run --ignore-scripts
npm pack --pack-destination .
```

The final pack must pass its normal prepack checks. A command printed here is not a test result. Record the exact source, Node/SDK versions, commands, outcomes and exclusions in [Validation](VALIDATION.md), without borrowing another implementation's counts.

## 2. Separate delivery roots / 独立交付目录

The agreed layout relative to the project parent is:

```text
electron-only/work/                          implementation workspace
electron-only/verified-build/publish/dsh-academic-web-proxy/  clean source root for this revision
electron-only/verified-build/dist/                          archives and reports for this revision
```

Upload the clean source root's **contents**, including the hidden workflow directory. Do not upload the development directory, caches or diagnostic files. Earlier `electron-only/publish` and `electron-only/dist` are preserved as a different local build, not matching sources or archives for this revision.

源码内文档链接必须在上传根内自洽。不要链接到只有开发机存在的报告，或假设压缩包解开后旁边仍有交付目录。单独报告由交付清单标明；相对链接、归档成员和实际安装包都须复核。

Inspect the final source ZIP and npm tarball, verify file membership and bytes against the frozen source, and hash the final archive bytes. Verify the runtime parts, license files and Electron application resources really survive packing. A dry run's file list alone is insufficient.

## 3. Repository and release / 仓库与发行

1. This candidate did not pass the observed Windows GUI launch check. Before a stable release, run `npm run check:window` on the intended interactive Windows x64 desktop and confirm the original task window appears; distinguish that from live institutional login and a verified PDF save. Compare the clean source with the intended branch, preserving Git metadata and unrelated user changes. Push only after explicit authorization.
2. Check the exact new commit in the configured CI. Linux source/unit checks, if run, do not prove that this Windows-only browser starts there.
3. Create an unused release tag at the verified commit. Never move `v0.3.0` or silently replace existing assets.
4. 发布说明明确 Windows x64、离线随包 Electron、当前任务窗口、原生完成加文件校验回执，以及尚未进行的真实界面/机构流程验收。
5. Attach only reviewed artifacts and redacted evidence. Download published assets and compare their bytes before using their URLs for another publication step.

No source review, simulated human answer or green CI proves institutional SSO, CAPTCHA handling or a real PDF save. Real login and verification must be performed by the human with separate authorization.

## 4. npm publication / npm 分发

Verify that the final version is unused and the publisher owns the package. Login, 2FA and publication confirmation remain human steps. Do not expose credentials or authorization URLs in public logs or chat.

After a reviewed Release tarball actually exists, use its verified public URL rather than a guessed future link or a machine-local source path. For example:

```powershell
$releaseUrl = '<actual public HTTPS URL of the verified new-version .tgz>'
npm publish $releaseUrl --dry-run --access public --tag beta --ignore-scripts
```

Only with explicit approval, publish the exact same URL without `--dry-run`. Here `--ignore-scripts` is appropriate only after that archive's prepack checks were completed before freezing it. A successful dry run does not publish anything.

随后核对版本、dist-tag、repository、integrity 和下载包字节。公开 URL 来源也不保证平台元数据完全匿名；npm 发布账号/维护者邮箱和历史版本信息属于另一个检查范围。新版本不会清除旧元数据。

## 5. Market and handoff / 市场与交付

Check the current catalog and any existing submission before changing them. Do not open a duplicate entry just for this variant or assert that an old PR is currently merged. Follow the current market rules and preserve the public repository link.

最终交付应区分：完整可上传源码、安装包与运行时资源、公开可复现测试、受限离线验收证据、真实验收结果、远端发布状态。若未安装或发布，明确写未执行，不用预期行为代替结果。
