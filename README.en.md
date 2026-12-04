# DSH Academic Web Proxy — Electron-only

[简体中文](README.md) · [User guide](docs/GUIDE.md) · [Upgrade guide](docs/UPGRADING.md) · [Validation](docs/VALIDATION.md)

Open academic pages through your institutional rules in the plugin's bundled, task-owned Electron window. No pairing code, browser extension, Edge/Chrome personal profile or third-party DSH browser plugin is required. The DSH browser and sidebar are not substitute surfaces.

**This is a separate local `0.3.0` variant, not a publication claim.** Earlier deliveries and the GitHub `v0.3.0` tag stay unchanged. A published npm version cannot be overwritten; remote distribution requires a new unused version and tag. See [Releasing](docs/RELEASING.md).

**Test candidate: Windows GUI acceptance failed.** The bundled runtime verified and extracted offline, but the blank window exited before it was ready. A separate probe in the same environment traced the failure to Chromium's check after creating its Windows sandbox desktop; the underlying OS cause is unknown. The 388 passing checks on each of three SDK configurations do not establish login or PDF download. Do not disable the sandbox to start it. See [Validation](docs/VALIDATION.md).

## Getting started

1. Use **Windows x64** and a DSH version within the [declared range](docs/COMPATIBILITY.md). The complete package includes official **Electron 45.6.1** in parts smaller than 25 MB each. First open verifies and extracts it locally; it does not download or search for another Electron installation. Other OS/architecture combinations do not start.
2. Open the plugin Settings and check the institutional hostnames and login/proxied URL templates. Both templates start empty. The plugin does not supply or guess institutional credentials, private addresses or proxy rules.
3. Check automatic collection and its workspace-relative destination. They default to enabled and `download_reference`. The destination is inside the **current task workspace**; global browser download settings are unchanged.
4. Explicitly request `academic_proxy_open` for an authorized public HTTPS academic URL allowed by your rules. HTTP, private-network addresses and URLs containing a username/password are unsupported. Only this entry can start the task window. Status, check and download never start or retry a browser.
5. Complete login, CAPTCHA or human verification yourself in the **original task window**. The tool stops and asks for human confirmation. If a hold remains, use `academic_proxy_check({ resume: true })` to request confirmation; do not repeat it after the hold has cleared.
6. Read the file receipt. **A successful click, an open PDF viewer or native download completion alone does not prove a paper was saved into the workspace.**

A closed window or failed launch is not automatically reopened in the same task. The user must start a new task. The plugin does not switch browsers, borrow a personal profile or replay an uncertain operation.

## Automatic collection and manual clicks

- With automatic collection enabled, `academic_proxy_open` may try one eligible primary PDF control on a readable, identified article page. `autoDownload: false` makes that open browse-only; `true` never overrides the global off setting.
- `academic_proxy_download({ inspectOnly: true })` only inspects controls and never clicks. Without `inspectOnly` or a `selector`, collection enabled uses managed saving; collection disabled only lists controls.
- An explicit `selector` preserves **manual single-click** behavior, limited to a confirmed eligible primary PDF control on the current article. It never fetches or guesses a PDF URL, and a manual click is not reported as a saved-file receipt.
- Managed saving binds **this click, native download completion and private staging**, then checks task write permission, file stability, PDF parsing and article identity, and byte hashes. Only a successful receipt reports the workspace-relative path and file evidence.
- Without metadata naming, the initial filename is `document.pdf`; existing files are not overwritten. With naming enabled, the selected `title`, `author`, `year`, `venue` and `platform` fields form the name. Missing values are not invented.
- Viewer-only behavior, incomplete downloads, mismatched identity or denied writes return a specific failure/not-saved result for human handling. They do not trigger another click. A human Save As action is not itself a managed receipt.

## Existing settings and safety

Institutional rules and naming preferences from 0.1/0.2 are retained. Historical `browserTarget` values normalize to `electron`. The old `downloadDirectory` may still feed **independent legacy renaming**, but it is not a managed-save source or staging directory and never causes default Downloads/Desktop scanning.

Personal-browser cookies, saved passwords and history are not imported. Login, CAPTCHA and 2FA belong to the human: the agent does not enter, solve, retry or bypass them. `resume: true` asks for a real response; it is not automatic consent. Skip, cancellation, timeout, another window or an uncleared challenge is not success. Optional abandonment is off by default and requires the human's explicit selection when offered; it is not a recommended way to keep collecting.

| Tool | Purpose |
| --- | --- |
| `academic_proxy_status` | Read configuration, task-window and collection state; does not start |
| `academic_proxy_open` | Open an allowed URL in the task-owned window; optionally collect |
| `academic_proxy_check` | Inspect an existing page or explicitly request human resumption |
| `academic_proxy_download` | Inspect/manually click an eligible control, or collect through managed saving |

Settings support Simplified Chinese, Traditional Chinese and US English. The [User guide](docs/GUIDE.md) covers states and failures; [Privacy](docs/PRIVACY.md) distinguishes staging, papers, settings and publication metadata; [NOTICE](NOTICE) identifies bundled components and licenses.

## Source and verification

From the complete source root:

```sh
npm ci --ignore-scripts
npm run check
npm test
npm pack --dry-run --ignore-scripts
```

**Optional blank-window check:** From the complete source checkout with dependencies installed, run `npm run check:window` on a Windows x64 interactive desktop. It starts only the bundled Electron, checks the same blank task-window identity over private IPC, then closes it after five seconds. It opens no website and performs no login or download. A human can verify visibility separately. Failure returns a nonzero exit code without switching browsers. Default builds and unit tests do not launch a window.

[Public repository](https://github.com/Yokhong/dsh_academic_web_proxy) · [Report an issue](https://github.com/Yokhong/dsh_academic_web_proxy/issues)
