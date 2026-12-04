# Bundled Electron runtime

This directory contains the complete, unchanged official **Electron 45.6.1 Windows x64** ZIP, split into seven ordered binary parts. Windows x64 users do not need to install Electron separately or download it at first use. Other operating systems and architectures return an explicit unsupported error; there is no fallback to an external executable.

## Exact assets

- Archive: `electron-v45.6.1-win32-x64.zip`, **158,652,403 bytes**.
- SHA-256: `e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d`.
- Parts: `electron-v45.6.1-win32-x64.zip.part01` through `.part07`, concatenated in that order. Each full part is **23 MiB / 24,117,248 bytes**; the last is **13,948,915 bytes**. Every part is below the decimal 25 MB GitHub web-upload limit.
- [Asset manifest](electron-win32-x64.json): archive provenance, individual part hashes, and the sizes and SHA-256 hashes of all **73** extracted files. Its bytes are pinned by the runtime resolver.
- Expanded runtime: **375,112,891 bytes**. Temporary preparation additionally requires space for the reconstructed ZIP.

The archive hash was matched independently against the official release [SHASUMS256.txt](SHASUMS256.txt) and `checksums.json` inside the integrity-verified npm `electron@45.6.1` package. These are two distribution records from the same Electron project, not independent security audits. The complete original archive can be reproduced byte-for-byte by concatenating the seven parts.

Official sources:

- [Electron 45.6.1 Windows x64 ZIP](https://github.com/electron/electron/releases/download/v45.6.1/electron-v45.6.1-win32-x64.zip)
- [Electron release checksums](https://github.com/electron/electron/releases/download/v45.6.1/SHASUMS256.txt)
- [npm metadata for the exact Electron package](https://registry.npmjs.org/electron/45.6.1)

## Licensing

[Electron's MIT license](LICENSE.electron.txt) and the complete [Chromium and third-party notices](LICENSES.chromium.html) are unmodified copies of `LICENSE` and `LICENSES.chromium.html` in the ZIP. Both original files also remain inside the binary parts and in the verified extracted runtime. These upstream notices are separate from the plugin's own license. Retain this directory and the notices when redistributing the package.

## Offline preparation and trust boundary

[`resolveElectronRuntime({ signal })`](../src/electron-runtime.js) runs only when explicitly requested by the browser-opening path. Importing the plugin does not prepare or launch Electron. It checks the source-pinned manifest, all parts and the assembled archive before using the exact dependency `@electron-internal/extract-zip@1.0.1`, the native extractor used by Electron 45.6.1 itself. Its API is internal to the Electron project; the plugin pins this reviewed version rather than assuming future compatibility.

Preparation uses the current OS user's dedicated application cache under their own `AppData/Local/dsh-academic-web-proxy/electron-runtime`, never the plugin installation, source tree or DSH profile. It does not consult `ELECTRON_PATH`, npm mirrors, installer override paths or `PATH` to locate a browser. It does not fetch missing parts or choose a different runtime. Native-extractor path overrides and forced WASI fallback are rejected.

The resolver rejects linked directory components, unowned cache roots, linked cached files, extra/missing resources and modified bytes. It extracts into a fresh staging directory, verifies every member and the version, then atomically publishes that directory. Every later resolution rehashes the complete runtime, including auxiliary executable resources. The cache inherits the current user's normal Windows application-directory ACL; the plugin does not rewrite ACLs and does not claim to withstand malicious code running as that same user. The private cache owner marker contains a derived identifier, not an embedded build-machine username or path.

Cancellation is checked throughout. The native extractor does not expose a cancellation API, so cancellation during extraction waits for that operation to finish before removing staging data; no executable path is returned. Concurrent preparations fail busy instead of sharing a cancelled operation. A crash can leave a staging/lock directory; the plugin will not silently erase or take over an uncertain cache. If a cache-integrity or busy error persists, close the plugin-owned browser before inspecting or clearing only this product's cache.

## Verification limits

The official ZIP was checked with its checksums, independently decoded member CRC-32 and SHA-256 values, and an actual extraction using the pinned native library. A separately isolated cache passed first preparation, full reuse verification and a no-GUI `ELECTRON_RUN_AS_NODE` version probe. The probe returned Electron `45.6.1`, bundled Node `24.23.0`, `win32/x64`; no website or real profile was opened.

The inspected `electron.exe` reports **Authenticode `NotSigned`**. Official archive hashes establish the byte provenance checked here; they are not a claim of a valid Windows signing certificate. If OS policy blocks the extractor or executable, the plugin fails closed and does not disable policy or select an alternate binary. These checks do not constitute GUI, renderer, institutional-login, CAPTCHA, PDF-download or non-Windows acceptance testing.
