# DSH Academic Web Proxy 0.3.0

[简体中文](README.md) · [Usage](docs/GUIDE.md) · [Upgrade](docs/UPGRADING.md) · [Compatibility](docs/COMPATIBILITY.md) · [Validation](docs/VALIDATION.md)

Open academic pages through institution-provided proxy rules and, when authorization, page identity and file evidence all permit it, collect a paper's PDF into the current task workspace.

**This first-party implementation does not require `dsh-builtin-browser`, another DSH browser plugin, or a patch to one.** It includes manual DSH views, an Edge/Chrome extension and standalone Electron application source. It does not install, launch or take over a personal browser automatically. This document is not proof of publication, installation or live-browser acceptance.

## Choose a surface

| Settings selection | Intended use | Boundary |
| --- | --- | --- |
| DSH embedded panel (default) | Manual browsing inside plugin Settings | Sandboxed iframe; no cross-origin DOM, automated clicks or collection; sites may refuse framing |
| Official DSH right sidebar | Manual browsing in the original conversation's official Browser | Requires the official host slot; the Desktop sidebar prohibits downloads and Web pages may refuse framing |
| Edge / Chrome · current profile | One intended paper tab with existing login state | The human loads the bundled extension and grants its toolbar action access to that tab, not other tabs or profile files |
| Independent Electron window | An isolated, temporary academic browser | The human supplies a supported official Electron runtime and launches it separately; no inherited personal login; closing ends the connection |

Only the three paired targets (Edge, Chrome and Electron) have bounded academic operations. Both DSH views are manual. A missing capability, cross-origin grant or save facility leaves a manual step; the plugin never substitutes a browser/profile or changes the system default browser.

## First use

1. Install a reviewed copy of this package through DSH plugin management and open Academic Web Proxy settings. Enter the templates supplied by your institution. Default hostnames are an exact-match list, not an institutional configuration. Keep real templates, credentials and pairing codes out of chat.
2. Select **Browser surface** and wait for the settings to be saved. Default `dsh` is manual. To keep an existing Edge/Chrome profile, load the bundled extension as described in [Usage](docs/GUIDE.md). Electron is also launched by the human; neither requires a third-party DSH browser plugin.
3. Ask `academic_proxy_open` in the current conversation to open the paper URL or DOI. Its initial request ID is **not navigation success**. Paste it into **Request ID from this task** in Settings.
4. **DSH panel:** click **Open on selected surface**. **Sidebar:** return to the original conversation, select Academic Web Proxy in its right-sidebar guide, enter the ID and open the official Browser. Stop if framing is refused or the official slot is absent.
5. **Edge/Chrome/Electron:** click **Generate temporary pairing code** in Settings and review the approved target address shown there. Personally open that address and authorize the page in the correct surface, then enter the code in its bundled controller. Never send the private AP1 code to chat. Pairing does not replay the earlier request; explicitly request an open again after pairing, and renew a page grant manually if required.
6. For file collection, confirm the current task can write to its workspace. The destination defaults to `download_reference`, relative to that workspace. An optional browser staging source is an existing absolute directory. Leaving it empty observes only the destination; the plugin never guesses Downloads/Desktop or changes global browser download settings.

**Automatic collection is enabled by preference, not guaranteed by default.** On an authorized surface, `academic_proxy_open`, or `academic_proxy_download` without a selector or inspect-only flag, attempts a single action only after confirming the article, same-page state, unique primary-PDF control and write permission. Pass `autoDownload: false` to browse only for one open; `true` never overrides the global off switch. New tabs, cross-origin actions, popups, forms, supplements, ambiguous controls and native PDF viewers may require human action.

## Human verification and file results

- When a paired surface detects login or CAPTCHA, it stops in the original tab and asks the human. It does not enter credentials, solve, retry or bypass verification. Only an explicit human response and a ready check of the same connection/tab can clear the hold.
- If the initial human response already cleared the hold, do not request it again. Use `academic_proxy_check({ resume: true })` only while still held. Skip, cancellation, timeout and an unavailable human are not success. Clearing a hold does not replay navigation or a click.
- `allowSkipBlockedPage` is off by default. Enabling it only permits an explicit human choice to abandon the operation; it does not recommend abandonment or treat a native Skip button as consent.
- `clicked: true`, pairing success, a PDF viewer or a Save As dialog is not a saved file. Only a `saved: true` file receipt confirms a new, stable, parseable, identity-matched workspace PDF, with a relative path, byte size and SHA-256.
- Workspace collection retains the source and never overwrites a target. Save dialogs or observation timeouts require human handling. Optional legacy in-place renaming is separate from workspace collection. Names use only selected fields; missing values are not invented, and a safe original filename is retained when no selected field is usable.

## Four tools

| Tool | Purpose |
| --- | --- |
| `academic_proxy_status` | This task's selected surface, connection, human hold and collection preference; no pairing secrets |
| `academic_proxy_open` | Open an approved academic target or create a manual/pairing request, not a general browser |
| `academic_proxy_check` | Check the authorized article tab; `resume: true` requests a human response only while held |
| `academic_proxy_download` | List candidates or use the uniquely confirmed real primary-PDF control; a selector never permits arbitrary links |

Valid 0.1/0.2 settings and all four tool names remain supported. Old third-party browser connections are not inherited. Node requires at least `22.19`; see [Compatibility](docs/COMPATIBILITY.md) for host declarations. Settings support Simplified Chinese, Traditional Chinese and US English.

## Check the complete source

```sh
npm ci --ignore-scripts
npm run check
npm test
npm pack --pack-destination .
```

These commands validate the complete source locally; they do not install it into a running DSH host. Offline tests are not extension, Electron, institutional-login or real-download acceptance. Use this implementation's [validation record](docs/VALIDATION.md), not totals from an earlier package.

[Privacy and authorization](docs/PRIVACY.md) · [Releasing](docs/RELEASING.md) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/Yokhong/dsh_academic_web_proxy/issues)
