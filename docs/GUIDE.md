# 使用指南 / Usage guide

## Open an article

Install the community browser described in the [README](../README.en.md), then open **Academic Web Proxy** in Settings. Use your institution’s documented login or proxied URL template. `%u` is the encoded original URL, `%h` the proxy-compatible hostname and `%p` the remaining path/query/fragment. For example, `https://login.example.edu/login?qurl=%u` is an **illustration**, not an actual institution setting. A login scheme takes priority. The 47 default hostnames and the custom list are separate. No wildcard subdomain matching.

Use `academic_proxy_open` with the publisher article URL, not a PDF or a search results page. For a browse-only open pass `autoDownload: false`. Check the actual title with `academic_proxy_check` after a redirect. If the browser cannot provide a verified task-owned active tab, do not substitute a screenshot, another browser or a filename guess.

Select **standalone Electron**, **local Edge** or **local Chrome** in the community browser settings before starting a paper task. For Edge and Chrome, use the DSH-managed browser profile. This integration deliberately excludes sidebar downloads. The settings page and `academic_proxy_status` do not launch a window. On a legacy browser, use explicit browse-only; a missing physical window identity prevents downloads.

## Verify and save

1. For login or human verification, stop in the original tab and request a real handoff. `academic_proxy_check({resume:true})` initiates the available confirmation. Confirmation is followed by a same-tab page check. No automated interaction with a challenge; explicit abandonment ends only this item.
2. The default target `download_reference` is relative to the task workspace. Nested targets such as `references/numerics` are allowed; absolute paths, parent traversal, device names and links are not. A writable, local, task-scoped filesystem is required. The folder is created for an eligible collection, not on installation.
3. With automatic collection on, select a confirmed visible primary PDF control or let the plugin choose an unambiguous one. `inspectOnly: true` only lists candidates. A changed tab, ambiguous selection or truncated candidate list stops the automatic click.
4. If the browser normally writes outside the target, select its actual local download folder as the optional source. The collector compares the target and that source against their pre-click inventories. It does not search a home directory, change the browser’s download directory or fetch a PDF URL. It normally watches for about 13 seconds; newly observed partial files or a changing file can extend this to 45 seconds. A completed file must also be stable for two seconds.
5. Only an unencrypted, parseable PDF up to 64 MiB whose DOI or specific normalized title matches the article can be saved. Existing files, partial files, ambiguous results, links and contradictory metadata do not qualify. The workspace copy never overwrites existing files. A matching directly downloaded target is verified in place; a copy from a separate source leaves the source intact.

| Result | What to do |
| --- | --- |
| `saved: true` with relative path, byte count and SHA-256 | Open that file in the workspace. |
| `human-required` | Complete the check yourself in the original tab. |
| `verification: on-use` | No successful session proof yet. Start with `academic_proxy_open`; do not warm up another browser. |
| `browser-tools-ready` | No navigation or click yet. The assistant can continue that call once on the next tool step, with the same arguments. |
| `browser-dependency-missing` | Install and enable the community `dsh-builtin-browser` in the same profile. Check its own DSH and Node.js requirements. |
| `browser-dependency-unsupported` | Compare the detected version with the supported range in `browserNotice`. Choose a compatible release before a new browser action. |
| `browser-operation-unverified` | A browser operation was denied or its receipt could not be verified. Check task permissions, tool mode and version compatibility. Inspect the original window; do not repeat the action. |
| `browser-tools-unavailable` | Required tools are unavailable or restricted. `execute-gate-off` is a page script permission, not a carrier issue. No setting is changed. |
| `window-unavailable` | `sidebar-unsupported` means an unsupported window was selected. `task-window-unverified` means a live, task-owned tab could not be established; inspect the task and tab. `task-window-lost` means an action was already dispatched. Do not reopen or click again. |
| `paper-identity-missing` / `paper-not-matched` | A file exists but could not be identified or matched. Only a prominent first-page title **and** an explicit matching DOI can replace absent Info identity. Do not retry the download. |
| `awaiting-manual-save` | Save in the existing dialog/viewer to the target shown on the card, then choose **Saved — verify the file**. Only new files in that target are rechecked. The card never triggers another click. |
| `manual-file-not-verified`, no answer or closed card | The task stays paused. Check the destination and file before requesting another confirmation. Explicitly choosing **Abandon this save** ends only this item as unsaved. |
| `manual-save` before a click | A prerequisite was not met. Read the reason; there may not be a download dialog. |
| `tab-unverified`, `navigation-unconfirmed`, or workspace unavailable | Confirm current-task browser support and local filesystem policy; do not weaken either. |

**旧版重命名 / Legacy renamer:** Default off. In an explicitly selected local directory, the separate watcher requires an observed new `.pdf.part` or `.pdf.crdownload`, its disappearance, a stable matching final file and earlier article metadata. Select `title`, first `author`, `year`, `venue`, `platform` in fixed order; the example default is `title_year_platform.pdf`. Missing fields are omitted. Same-folder renaming uses guarded exclusive hard links and otherwise preserves the original. It is paused during automatic collection.

## Public sources

[Zotero proxy preferences](https://www.zotero.org/support/connector_preferences#proxies), [Zotero file naming](https://www.zotero.org/support/file_renaming) and [pdf-lib](https://pdf-lib.js.org/) are background references. No Zotero installation or browser binary is bundled. See [NOTICE](../NOTICE).
