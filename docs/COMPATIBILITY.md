# Compatibility / 兼容性

The academic plugin and its community browser have **separate** runtime requirements. The supported dependency ranges and stricter Node/DSH requirements of `dsh-builtin-browser` 1.2.1 and 1.2.2 are in the [README](../README.en.md). Host SDKs and `pdf-lib` are not extra third-party DSH plugins to activate. Actual browsing requires the separately installed, enabled [community browser](https://github.com/wqty123/dsh-browser).

| Browser interface | What can be used |
| --- | --- |
| 1.3.1: core tools and on-demand groups | The browser loader supplies session and page inspection, and interaction when required. A step with a frozen tool list defers the request without navigation. A read-only session or an admitted tab list must still prove ownership. |
| 1.2.1 / 1.2.2: explicit `builtin` surface and per-session carrier metadata | Standalone Electron (`builtin-electron`), managed local Edge (`edge`), managed local Chrome (`chrome`). Requires a live, task-owned session and tab. Navigation and clicks still go through registered, admitted tools. |
| Legacy `browser_*` (0.3.x) or `dsh_browser_*` (0.4.15), without physical-carrier evidence | Explicit browse-only open and page checks use the old schema. No PDF click or automatic collection on an unverified window. |
| Sidebar, ambiguous provider ID, extension-only or launch-only personal window | No academic PDF operations. The generic provider ID `electron` can also describe a sidebar or personal-profile wrapper; it does **not** establish standalone Electron. |

The carrier choice belongs to the browser plugin. Global open hints, the URL, the user agent, a window title and a screenshot cannot substitute for the physical carrier of a live session owned by the task. The plugin does not inspect private browser profiles or bypass a missing tool. A new task may be needed after a human changes carriers. The save handoff stays in its original task and never changes carriers.

- Four public academic tool names are retained. Legacy hosts use the scoped single-call interface, preserving the parent/root call and cancellation. New hosts use a one-call batch scoped to the current agent and tool set. Results must match the call ID. A denial is not retried through another tool name, provider, or window.
- The core registered tab listing on current browsers identifies the task, session and selected tab. On earlier browsers a registered session response can supply both IDs. A page URL, title, screenshot or ordinary tab ID alone cannot establish ownership. Unprovable identity stops automatic saving or resumption; it never selects an unrelated window.
- The historical Desktop bridge cannot prove task ownership in production. `tools-only` disables unattended monitoring, not the explicit academic tools. Tool registration does not mean the browser provider is running, the sidebar can be placed or the user is authenticated.
- This package observes a normal click's local file result. The supported browser APIs do not guarantee a per-click destination or a PDF file for an embedded viewer. The collector requires a local, writable workspace, verified path mapping and contextual file reads. With no matching completed file, the result is manual Save As, not success. No direct URL downloader or global download configuration is used.
- Older settings and tool arguments remain readable. Saving preferences in 0.2.2 keeps the nine-field base compatible with 0.2.1. See [upgrading](UPGRADING.md) before downgrading.
- DSH’s standard `ask_user_question` tool supplies the save-status card when admitted in the current task. No extra community plugin or system-level automation is required for the card. Without a card, the plugin returns a localized notice and leaves paper operations on hold. A timeout is not consent. Pending saves are local to the running task; replacing the plugin or restarting DSH is not a way to confirm one.

See [Validation](VALIDATION.md) for the exact tested combinations and limits. A version in a peer range is not a live-platform acceptance result.
