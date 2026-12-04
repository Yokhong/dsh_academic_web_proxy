# Privacy / 隐私

The plugin sends no telemetry and does not upload or relay PDFs. Ordinary navigation still sends the page request to the selected institution and publisher under their own policies. Authentication takes place in the browser; the plugin neither asks for nor stores passwords, cookies, SSO tokens or CAPTCHA answers.

- Proxy templates, hostname rules, selected language, filename choices and an optional browser download-source directory are kept in the current profile’s local plugin settings. They may identify an institution or a device. Keep them private. A separate local options file may store collection settings and a settings-transaction digest.
- After a challenge is detected the plugin holds task/tab identity, not the answer to the challenge. The person acts in that tab. A skip or timeout never grants access. No screenshot or browser history is used to recover ownership.
- For an article, identification uses the current publisher page and the DOI/title in PDF metadata. Prior filenames and short-lived metadata are local. A workspace `saved` receipt includes the file’s relative path, size and SHA-256. A receipt or filename can reveal reading interests; do not publish these unintentionally.
- Only the selected source (if any) and the configured workspace subfolder are observed, nonrecursively. No scan of unspecified download or home directories is made. Copies preserve the source. The older optional rename watcher only applies in its explicitly configured directory.
- Window checks use read-only carrier identity and the currently admitted task's tab listing. The plugin does not enumerate personal profiles or windows, read browser credentials, alter browser selection, or use a global carrier hint to authorize navigation or download.
- A pending Save As retains the pre-click file inventory in memory for its task. The host’s confirmation card shows the configured relative destination, not a browser cookie, absolute device path or the PDF contents. A manual confirmation reads the destination only and never uploads the file. Save choices are separate from authentication.
- The public source includes deliberate sample credentials/URLs used to test rejection and public upstream attribution. It excludes real settings, browser state, personal PDFs, local logs, caches and account credentials. Review any new files before distributing a modified build. Host, GitHub and npm account metadata are separate from the source or package contents.

[Guide](GUIDE.md) · [Release checklist](RELEASING.md)
