# Releasing the first-party implementation / 发布自有浏览器实现

[中文](../README.md) · [English](../README.en.md) · [Validation](VALIDATION.md) · [Privacy](PRIVACY.md)

This is a maintainer checklist, not authorization to publish. The source manifest version is not evidence that this version is absent from a registry or already released. Do not install into a live profile, log into an account, publish remotely, move a tag or replace an existing asset without separate approval.

本文仅说明流程。本实现与此前交付的 0.3.0 包物理分开；不覆盖旧包、不沿用旧验证结果，也不声称自己是 npm `latest`。如果相同 npm 版本已发布，应先选用新的未发布版本并重新冻结全部产物，不尝试覆盖。

## 1. Freeze this source / 冻结本实现

- Confirm the manifest, lockfile, checks, documentation and intended version agree. The package must not require another DSH browser plugin or its patch.
- Include the bundled `browser-kit` and `electron` application resources needed at runtime. Electron runtime binaries, personal profiles and credentials do not belong in the package.
- Review exactly seven protocol operations, task/connection isolation, one-use pairing, manual DSH surfaces, human verification, and no replay after uncertainty. Keep source-level and live-test claims separate.
- Confirm old configuration migration, new defaults, public tool names and optional naming behavior. Review Chinese and English steps against the actual UI labels.

在完整源码根运行并保留脱敏结果：

```sh
npm ci --ignore-scripts
npm run check
npm test
npm pack --dry-run --ignore-scripts
npm pack --pack-destination .
```

The final pack must run the package's normal prepack validation. Do not build from an extracted runtime-only tarball if its source checks/tests are absent. Record actual commands, host/SDK versions, counts and exclusions in [Validation](VALIDATION.md); a command appearing here is not a completed test.

## 2. Keep the new delivery separate / 使用独立交付目录

The planned layout under the project parent is:

```text
native/                                  reviewed first-party source
first-party/publish/dsh-academic-web-proxy/ clean GitHub source root
first-party/dist/                        verified archives and reports
```

这些是交付位置约定，不表示文件已经生成。原有 `work/`、`publish/`、`dist/` 和已交付归档保持不动。GitHub 应上传新 clean root 的内部内容，保留 `.github` 等隐藏文件，不带外层包装目录。

Before finalizing, inspect the actual tarball and source ZIP, compare their file bytes to the frozen source, and write checksums for the final archive bytes. Verify the extension manifest/resources and Electron relative imports are included. Do not attach private build or audit folders merely because they contain useful logs.

Exclude `node_modules`, caches, private artifacts, pairing codes/tickets, local settings, browser profiles, cookies, institution templates, signed document URLs, real papers and unredacted environment details. Test fixtures must be recognizably synthetic. A local artifact scan does not cover npm/GitHub metadata or old releases.

## 3. GitHub and Release / 仓库与发行页

1. Compare the clean source against the intended repository branch; preserve its `.git` and unrelated user changes. Do not upload the old dependency-based tree by mistake.
2. Commit and push only with authorization. Run the configured checks on that exact commit; a green run from an earlier implementation is not acceptance.
3. Create a new, unused release tag at the verified commit. State the first-party architecture, default manual DSH behavior, browser prerequisites, human pairing and unverified live cases in both languages.
4. Attach only the final reviewed archives, checksums and redacted release evidence. Download the public assets and compare their bytes before using their URLs elsewhere.

不要移动旧标签、偷偷替换同名旧附件，或把未测试的机构登录、扩展授权、Electron 保存窗口写成已验证。真实测试如果需要本人登录或验证码，必须由本人处理。

## 4. npm / 注册表

First verify package-name ownership, current published versions, manifest repository metadata and the intended dist-tag. The existing package name does not authorize reusing a published version. Login, 2FA and publication confirmation are human steps; do not expose their data to the model or public logs.

After the Release asset exists and its bytes match the reviewed tarball, use its actual public HTTPS URL. Do not construct a future URL or publish an unverified rebuilt archive. For example, with the actual URL assigned by the maintainer:

```powershell
$releaseUrl = '<actual public HTTPS URL of the verified release .tgz>'
npm publish $releaseUrl --dry-run --access public --tag latest --ignore-scripts
```

Only after explicit publication approval, publish the same URL without `--dry-run`. Verify the resulting version, dist-tag, repository, integrity and downloaded tarball bytes. A successful dry run is not publication. `--ignore-scripts` here is appropriate only because the exact archive's prepack validation was already completed before freezing it.

使用公开附件 URL 可以避免把本机发布路径作为来源写入新包元数据，但仍须检查实际注册表结果。npm 账号/维护者邮箱等平台字段并不由包内是否填写作者邮箱决定；新版本也不会清除旧版元数据。

## 5. Market and handoff / 市场与交付

Check the current index and any existing submission before acting. If the repository is already listed, do not open a duplicate entry merely for an update. If a prior submission is still pending, update that submission as appropriate. Follow the current market rules rather than assuming a historical PR state or schema.

The final handoff should identify the exact source commit, archive hashes, completed local/hosted checks, live cases actually performed, outstanding limitations and publication state. If nothing was published, say so. Do not present one implementation's counts as another implementation's results.
