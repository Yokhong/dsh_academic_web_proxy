# Preparing a release

Use the complete clean source directory, not the runtime files extracted from an npm tarball. The repository root should contain the package and lockfile, client and server modules, tests, scripts, documents, license, the tracked credential-free npm defaults and CI workflow. Do not include dependencies, caches, real settings, download folders, publication credentials or private validation logs.

1. Check `name`, `version`, repository and peer/engine ranges. From the source root run `npm ci --ignore-scripts`, `npm run check`, `npm test` and `npm pack --dry-run`. `npm pack` runs the normal prepack checks and creates the local `.tgz`. Review its file listing and compare member bytes to the source allowlist.
2. For GitHub, upload the **contents** of the clean source directory (including intended dotfiles) as the repository root. A source ZIP can be attached as an asset; uploading the ZIP alone is not the same as publishing source. Verify existing branches/tags and CI before making a new release; never rewrite an existing tag to substitute different bytes.
3. For npm, confirm package rights and that the name/version is unused. npm versions cannot be reused. Only publish with explicit authorization, using a checked artifact or verified public release URL and the publisher’s own official authentication. Avoid putting local tarball paths into public registry metadata. Keep account and two-factor details out of the project.
4. A privacy scan should cover all source and archive members, including usernames, host paths, private URLs, tokens, emails and archive ownership fields. Intentional public repository identity and synthetic rejection-test data are not publisher credentials. A local hash validates integrity, not publication.

[Validation](VALIDATION.md) · [Privacy](PRIVACY.md) · [Upgrading](UPGRADING.md)
