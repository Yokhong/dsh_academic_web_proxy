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
| `window-unavailable` | Read the reason. `sidebar-unsupported` means the current selection is the sidebar; `task-window-unverified` means the selected tab could not be bound to the chosen independent window. Choose a supported window yourself and use a fresh task. No retry or automatic switch is performed. |
| `awaiting-manual-save` | Save in the existing dialog/viewer to the target shown on the card, then choose **Saved — verify the file**. Only new files in that target are rechecked. The card never triggers another click. |
| `manual-file-not-verified`, no answer or closed card | The task stays paused. Check the destination and file before requesting another confirmation. Explicitly choosing **Abandon this save** ends only this item as unsaved. |
| `manual-save` before a click | A prerequisite was not met. Read the reason; there may not be a download dialog. |
| `tab-unverified`, `navigation-unconfirmed`, or workspace unavailable | Confirm current-task browser support and local filesystem policy; do not weaken either. |

**旧版重命名 / Legacy renamer:** Default off. In an explicitly selected local directory, the separate watcher requires an observed new `.pdf.part` or `.pdf.crdownload`, its disappearance, a stable matching final file and earlier article metadata. Select `title`, first `author`, `year`, `venue`, `platform` in fixed order; the example default is `title_year_platform.pdf`. Missing fields are omitted. Same-folder renaming uses guarded exclusive hard links and otherwise preserves the original. It is paused during automatic collection.

## Public sources

[Zotero proxy preferences](https://www.zotero.org/support/connector_preferences#proxies), [Zotero file naming](https://www.zotero.org/support/file_renaming) and [pdf-lib](https://pdf-lib.js.org/) are background references. No Zotero installation or browser binary is bundled. See [NOTICE](../NOTICE).
