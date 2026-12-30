# Upgrading to 0.2.4 / 升级和回退

Finish any human handoff or save confirmation before updating. Install 0.2.4 through Plugin Manager and follow the host's activation instructions. Settings keep the 0.2.3 format. Check `academic_proxy_status` in the intended task. With browser 2.0.0 in default dual mode, expect `toolCompatibility.transport: dual` and first-use window verification. The status check does not navigate. If necessary, restore the trusted 0.2.3 package with a browser it supports, such as 1.3.1; 0.2.3 does not support the 2.0.0 dual interface.

## Earlier 0.2.3 migration notes

The 0.2.3 update keeps the 0.2.2 settings format. Finish outstanding manual handoffs before updating. Install the verified 0.2.3 archive with DSH Plugin Manager. Follow any restart instruction. A first use with browser 1.3.1 does not require a warm-up page. To roll back, install the trusted 0.2.2 archive if compatible with your host. No settings reset is needed.

## Earlier 0.2.2 migration notes

1. Back up the current profile’s plugin settings privately. Never commit the backup. Install the verified 0.2.2 archive through the plugin manager. Enable the community `dsh-builtin-browser` separately; do not grant a version exemption to force incompatible software.
2. 0.2.2 reads the original version-1 settings envelope. Missing 0.1 naming/language fields get defaults, and existing 0.2.1 templates, domains, language and naming preferences are retained. Recognized inline workspace preferences can be read without rewriting the file; a historical browser-target field is not reactivated.
3. An explicit successful settings save writes a base `settings.json` containing the nine 0.2.1 fields. Custom workspace options are stored in `settings.json.workspace-v1.json` under the same plugin settings directory; a pending revision/digest lets the reader distinguish an interrupted update. The sidecar contains no institution scheme. Old clients that omit the new fields do not reset them in the 0.2.2 store.
4. If rolling back to 0.2.1 from an extended inline file, first make a backup and let 0.2.2 save a deliberate settings edit. Merely loading does not migrate the disk file. 0.2.1 can read the resulting nine-field base but has no collection preferences. To recover an exact historical configuration, restore that version’s private backup. Do not delete configuration just because an older reader rejects unfamiliar keys.
5. Check `academic_proxy_status` in the actual task. Confirm `enabled`, `configured`, browser registration and `windowPolicy`. Select a managed independent window in the community browser settings for downloads. Old settings and tools remain readable; browser versions with no physical-carrier evidence intentionally degrade to browse-only. A successful installation or a registered tool is not a successful PDF download.

[简体中文首页](../README.md) · [English](../README.en.md) · [Compatibility](COMPATIBILITY.md)
