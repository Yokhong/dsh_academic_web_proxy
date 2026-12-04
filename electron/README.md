# Dedicated Electron task window

This directory implements the plugin's dedicated visible browser window. The plugin parent starts the bundled, version-pinned Electron runtime and `main.cjs` for one authorized task. It does not use DSH browser tools, an existing browser profile, an extension, a pairing code, a loopback service, or a debugging port. Running `main.cjs` without the inherited parent IPC channel is refused.

## Human interaction

- The first explicit open creates no extra page or browser profile: the existing task window navigates from its initially empty page and waits for the actual committed destination. Its native title shows the current HTTPS **origin**, not page-supplied text, URL paths, or signed query strings.
- You can read the page, enter login credentials, complete verification, and close the window yourself. The agent never enters credentials, solves a CAPTCHA, retries a blocked navigation, or silently replaces the closed window.
- A visible login or verification page stops automated actions. An unfamiliar cross-origin redirect returns its actual URL for the parent to assess without inspecting that unfamiliar DOM. Further content access requires a new explicit parent request after its scope check.
- An explicit new-site open uses the same window, but only after checking that its current, already-authorized origin is not blocked. Opening the identical URL does not refresh it.
- Pop-up-only authentication, basic HTTP authentication, client certificates, browser permissions, new-tab document links, and some embedded PDF viewers are unsupported. Unattributed downloads are cancelled, including many manual Save As attempts; manual saving is not promised by this child implementation.

## Process and page boundary

The only transport is the inherited Node process IPC channel. Its fixed version-1 messages are `ready`, `call`, `reply`, and `closed`. Each call uses a unique UUID. Unknown operations, duplicate IDs, oversized messages, concurrent calls, parent disconnection, or window closure do not start another process or replay an action. Replies contain only projected values or a fixed non-sensitive error code.

There is one visible `BrowserWindow` and one nonpersistent session partition. Remote content has sandboxing and context isolation, with no Node integration, preload, webview attachment, or DevTools. All permissions and popups are denied. Requests must have syntactically public HTTPS addresses without userinfo, local-name/IP-literal destinations, or nondefault ports. This syntactic check does not prove that DNS resolves to a public address.

Only the bundled fixed page function runs in an isolated world. Its public operations inspect page state, identity, article metadata, and eligible controls. The child's private preparation step obtains a single real visible main-document control's target; the click repeats the DOM, article URL, selector, and target checks. No arbitrary script, direct PDF fetch, cookies, form values, HTML dump, save directory, or filesystem path is supplied to the page function.

Runtime cache, session, crash, and log paths use a newly created temporary directory. Normal shutdown clears session storage/cache before reporting closure and attempts to remove that directory. A crash, forced termination, or locked file can leave temporary data; cleanup is best effort, not a guaranteed secure erase. The parent owns cleanup of workspace download staging.

## Single-use download transaction

Only the parent may call `armDownload({url,directory,id})`, `downloadState({id})`, and `cancelDownload({id})`. The directory is an already-authorized, exclusive `.academic-electron-<UUID>` workspace directory created by the parent, never a tool or webpage argument. The child checks its absolute canonical path, empty contents, non-symlink ancestry, and pinned filesystem identity. It always writes the fixed basename `document.pdf` and does not trust or return the server's proposed filename.

An armed transaction expires after 30 seconds. Only the next validated fixed click may activate its three-second attribution window. A download must originate from the same `webContents` and unchanged article page, have a URL chain starting at that prepared control's target, use only permitted HTTPS URLs, and advertise PDF MIME. Other or duplicate downloads invalidate the allowance. Navigation changes, cancellation, and a two-minute transfer deadline cancel active native items. Declared and observed size are limited to 64 MiB.

`completed` requires the fixed click's success and the native download `done: completed` event, the original staging identity, a regular non-hardlinked file, and PDF header/EOF checks. It is a **staging completion**, not a final saved receipt: the parent must still parse the PDF, check task/article identity and authorization, and verify the final workspace file. A click, an inline viewer, or downloaded HTML is never reported as a saved paper by this module. Cancellation acknowledgement waits for the active item's native `done` event; if it does not arrive within two seconds, the call fails and the parent must terminate the process and await its exit before cleaning staging. A `failed` or `cancelled` state alone is not evidence that the native writer has stopped.

Chromium does not supply a cryptographic DOM-click identifier to `will-download`. Same-window, exact-target, single-use and short-time checks reject unrelated targets, but cannot distinguish an adversarial same-page timer requesting that identical target in the same interval. This is a bounded attribution mechanism, not proof against a malicious page or DNS rebinding.

## Verification

From the package root:

```text
node --test --experimental-test-isolation=none test/browser-kit.test.js test/electron-surface.test.js
```

These tests use fake Electron windows, sessions, inherited IPC, isolated synthetic DOMs, and workspace-only test files. They verify no pairing interface remains, first-open ordering, wall refusal, redirect boundaries, directory and native-download validation, cancellation, closure, and no replay. They do not establish real Windows Electron startup, OS dialogs, institutional login, CAPTCHA, publisher downloads, or installed DSH integration. Any separate real-runtime smoke evidence must be reported by the integrator rather than inferred from this suite.
