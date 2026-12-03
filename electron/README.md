# Isolated Electron companion

This optional companion is a separate application, not a DSH-host injection and not a third-party DSH browser-plugin adapter. Supply a currently security-supported official Electron runtime yourself; this package does not install or start one automatically.

From the package root, launch manually:

```text
electron ./electron/main.cjs
```

1. Request an Electron pairing code in the plugin settings.
2. Paste that one-time `AP1` code into the local control window. It is cleared from the input immediately and is never inserted into a remote page.
3. Enter the initial public HTTPS address manually. The control window shows the committed page origin; verify it before entering any login details.
4. Complete login or human verification yourself in the separate page window. Automated actions do not solve or retry verification.
5. For a manual PDF save, allow one PDF Save As in the control window, then activate the real page or viewer download control within 60 seconds. Confirm the OS save dialog yourself.
6. Closing either window ends this isolated session. A disconnect during an active page operation also closes both windows rather than leaving queued actions alive.

## Boundaries

- Separate nonpersistent control/page partitions; sandboxed remote content has no Node, preload, control IPC, or open debugging port. Runtime caches, logs and crash paths use a new application-owned temporary directory. Cleanup at normal quit is best effort; crashes or locked files may leave temporary files.
- Only the bundled fixed `academicPageAction` supports `open`, `identity`, `inspect`, `href`, `metadata`, `controls`, and `click`. No arbitrary JavaScript/CDP command is accepted. New origins require manual navigation; a successful open carries `opened: true` from that function.
- All popups, attached webviews, external protocols and browser permissions are denied. Plain HTTP, IP-literal/local-name URLs and nondefault HTTPS ports are rejected. This is a URL-syntax guard, not a claim of DNS-rebinding isolation.
- Basic HTTP authentication is cancelled; use ordinary human-operated HTTPS login forms. Pop-up-only sign-in and unsupported embedded viewers may not work.
- Downloads are blocked by default. The one-shot allowance requires the same top-level contents, unchanged page and PDF MIME; no direct fetch, automatic path selection, completion proof, or automatic renaming is implemented here. Embedded viewer downloads not attributed to that contents may remain blocked.
- The transport uses only authenticated loopback JSON requests, bounded payloads and an absolute timeout. Errors do not trigger replay or reconnection; obtain a new pairing code when necessary.

## Verification

Run from the package root: `node --test --experimental-test-isolation=none test/electron-surface.test.js`.

The suite uses fake Electron windows/sessions and mocked HTTP streams, and runs the bundled fixed page function in a synthetic DOM/VM. It verifies operation/IPC/navigation boundaries, timeout/cancellation, replay prevention and cleanup. It does **not** prove an actual Electron renderer, OS Save As dialog, institutional login, CAPTCHA, provider PDF viewer, or installed DSH integration. No real GUI is launched by these tests.
