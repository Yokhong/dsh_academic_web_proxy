# DSH Academic Web Proxy 0.2.4

[简体中文](README.md) · [Guide](docs/GUIDE.md) · [Upgrading](docs/UPGRADING.md) · [Validation](docs/VALIDATION.md)

Open an academic article through your institution’s configured proxy in the current DSH task. The plugin can collect one matching PDF in the workspace; it leaves authentication and human verification to the person using that tab. This maintenance release supports browser 2.0.0's default dual mode. It does not ship a browser or attach to a personal browser profile.

**No warm-up page is needed.** Start with `academic_proxy_open`. `verification: on-use` is normal before a first visit. Only `browser-tools-ready` means the required tools were staged without navigating or clicking. The assistant can continue the same request once on the next tool step. Never replay a click or retry a challenge.

## Requirements

**The one additional non-official DSH plugin required for browsing is the community [dsh-builtin-browser](https://github.com/wqty123/dsh-browser).** Install and enable it in the same profile and use a task with a controllable browser. Despite its name, the package is not included here. It is an optional npm peer so the settings remain accessible without a browser; web operations require it. No Zotero, pairing extension or CAPTCHA-solving service is needed. `pdf-lib` is an ordinary npm dependency installed with the package.

- Academic plugin: Node.js `>=22.19`; DSH/SDK `>=0.2.0-rc.2 <0.3.0 || 0.2.1-rc.2 || 0.2.2-rc.5 || 0.3.0-rc.3`.
- Browser peer: `0.3.x || 0.4.15 || 1.2.1 || 1.2.2 || 1.3.1 || 2.0.0`. Browser **2.0.0** requires Node.js `^24.22.3 || >=26.13.1` and DSH `>=0.2.2-rc.3 <0.4.0-rc.2`. Version 1.3.1 supports on-demand tool loading. Browser **1.2.1 and 1.2.2** require the same Node.js range as 2.0.0 and DSH `>=0.2.2-rc.3 <0.3.0`. Earlier browser interfaces retain explicit browse-only operation. A peer range is not a claim of live coverage.
- When both title and DOI are missing from PDF Info, a local `unpdf` worker checks only the first page. A prominent heading and a unique labelled DOI must **both** match the article. Missing or ambiguous evidence cannot authorize saving or renaming. No OCR or external PDF service is used.
- Install `dsh-academic-web-proxy@0.2.4` or a verified `.tgz` through your DSH plugin manager. To build from the complete source directory, run `npm ci --ignore-scripts` followed by `npm pack`. Packaging runs checks and tests.

Ask for `academic_proxy_status` to check `browserDependency` without launching a window. All four tools can return a localized `browserNotice` for chat. An absent browser calls for installation; an unsupported one reports its version and the supported range. Both stop new page actions. If a supported browser cannot be called, check enablement, task permissions and tool mode before changing versions. Missing metadata is not proof of an incompatible release. No automatic installs, settings changes or replay of a previous action.

## Choose the download window

Choose a carrier in **DSH Settings → Browser**, not in the academic plugin. Use **standalone Electron**, or **local Microsoft Edge / Google Chrome with the DSH-managed, separate browser profile**. The academic plugin never changes that selection, attaches to a daily profile or silently opens another browser.

**DSH sidebar downloads are not supported.** A sidebar is not a verifiable independent download window for this plugin; the old automatic/bundled sidebar aliases are not standalone Electron. A launch-only personal window, ambiguous extension carrier, dead session or foreign task tab cannot authorize a PDF click. Choose a managed window before starting a fresh task. `academic_proxy_status.windowPolicy` reports the selected route, not a verified tab or download. On an old browser with no carrier evidence, use `autoDownload: false` to browse without a PDF click.

## Collect a paper

1. In **Settings → Academic Web Proxy**, enter your institution’s documented proxy scheme and choose the relevant hostnames. Both schemes start empty; matching is exact. The settings panel supports Simplified Chinese, Traditional Chinese and US English.
2. Automatic PDF saving is on by default. The plugin creates `download_reference` inside the **current task’s workspace** on the first eligible collection. Change it to another relative subdirectory or switch collection off. Set `autoDownload: false` on `academic_proxy_open` to browse without collecting this time.
3. Open the publisher’s article page with `academic_proxy_open`. The plugin verifies the task, selected tab, scholarly metadata and a unique visible primary-PDF control before clicking it once. It does not fetch PDF URLs or use another browser to recover from a refusal.
4. A saved receipt contains `status: saved`, `saved: true`, a workspace-relative path, byte count and SHA-256 digest. A click or viewer is not a receipt. If the browser saves elsewhere, set its actual local download folder as the **source**; a verified copy goes to the workspace, preserving the original. No global browser settings are changed. If a viewer opens without a file, use **Save As** there; do not repeat a download click.

## Human verification

**When Save As appears:** The current community browser does not expose a destination for this particular click or a command for the native save dialog. The plugin first waits for a native file, extending the wait when a transfer is still in progress. A valid workspace receipt needs no question. Otherwise the task asks where the save stands. Save to the workspace subfolder shown on the card under a new name; use the already-open viewer or dialog, not the article button again.

- **Saved — verify the file** checks only new files in the original target. A reply without a matching PDF cannot count as success.
- **Later — keep paused**, an empty answer, a closed/expired card or no question provider keeps this task’s paper operations paused. Ask to resume the save check in this task when ready.
- **Abandon this save** explicitly ends the item as unsaved and allows the next one. A save confirmation never authorizes login or a challenge.

On the first sign of login or human verification the plugin pauses. Complete it yourself in the original tab. `academic_proxy_check({resume:true})` requests an actual human response; it is not itself consent. A skipped, cancelled, expired or missing response never resumes. The tool rechecks the same tab and ends the handoff without replaying navigation or a click. The default-off “Let me abandon a blocked article (not recommended)” option permits explicitly dropping the item, **not** bypassing a challenge. No mouse simulation, retries or automated solving are provided.

`academic_proxy_status` reports task registration and save-confirmation state, not proof of a live browser. `tools-only` disables background scanning, not the four explicit academic tools. `academic_proxy_download({inspectOnly:true})` lists visible controls. When automatic collection is on, an explicitly selected primary control uses the same verified-save flow. The older local file renamer is an independent, default-off feature.

[Compatibility](docs/COMPATIBILITY.md) · [Privacy](docs/PRIVACY.md) · [Releasing](docs/RELEASING.md) · [Changelog](CHANGELOG.md) · [License](LICENSE) · [Notice](NOTICE)
