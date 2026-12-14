# Pagehand 版本记录

## 0.3.6（浏览器扩展）

- 登录辅助单击账号框一次，触发浏览器原生账号列表。账号选择、提交和验证由用户完成。
- 支持阿里云官方登录页内嵌的账号框。继续使用 `ph` 0.3.5 和协议 1.3。

## 0.3.5

- 从 0.3.4 升级，保留橙色控制提示和主动接管，增加[登录辅助](docs/login-assist.zh-CN.md)。
- 在任务创建的标签页聚焦账号输入框。用户选择并确认账号后，核对原标签页、目标地址及可见标记，确认页面稳定后通知原任务。
- 暂停人工操作期间的标签图标定时器。交接、取消和超时均有回归测试。
- 补齐德语、西班牙语、法语、意大利语、日语、韩语和巴西葡萄牙语的接管提示。
- Pagehand CLI 源码版本同步到 0.3.5。更新校验要求 `ph` 加完整版本号，测试使用 Cargo 实际生成的 `ph` 程序。命令、安装脚本、更新包和登录辅助统一使用 `ph`，只从本仓库查找发布包。
- 扩展权限和协议 1.3 不变，已有 CLI 与守护进程 0.3.3+vendor.1 可继续配合新版扩展使用。

## [0.3.4](https://github.com/imlikun/Pagehand/releases/tag/pagehand-v0.3.4)

- 支持在任务页面主动接管和交还。手动操作期间保留会话，交还后助手重新获取页面状态。

## BrowserSkill 历史记录

以下为原项目的历史记录。Pagehand 的浏览器扩展独立编号。

## [0.3.2] - 2026-09-30

### Changed

- DSH Plugin: support DSH `0.2` hosts while retaining compatibility with the
  `0.1.5-rc.3` SDK.
- Extension: simplify browser profile controls and explain why profile
  instructions are unavailable when they cannot be copied.
- Daemons started with `--foreground` no longer install updates or replace
  themselves with a detached process. `bsk update` leaves them running
  (`"daemon": "left_to_host"` in JSON output); restart them in their owning
  terminal or supervisor after updating.
- A daemon that cannot write next to its executable reports new releases
  instead of installing them. Update attempts, stages and errors are recorded
  in `update-state.json` and shown by `bsk doctor`. Windows `bsk update --json`
  now reports `"status": "updated"` instead of `"staged"`.
- Installation and skill guidance document `BSK_AUTO_UPDATE=off`, daemon
  startup in WorkBuddy and CodeBuddy, and shared-login checks for parallel tasks.
- English and Chinese privacy policies clarify screenshot exports through
  `downloads`, human-help notifications, and retention of exported files.

### Fixed

- CLI/Daemon: make updates recoverable across platforms
  ([#336](https://github.com/Tencent/BrowserSkill/issues/336)). Auto-update
  verifies the new executable and waits for its daemon to serve the same port
  before the old daemon exits. If takeover fails or exceeds 20 seconds, the
  previous executable and service are restored; auto-update retries after 6 hours.
  Windows replaces the running executable without a detached update script.
- `bsk update` verifies the replacement before stopping a background daemon,
  restores the previous version if restart fails, and preserves the actual
  serving port, including daemons started with `--port 0`. If the host cannot
  restart the daemon, it is left running (`"daemon": "left_running"`).
- Serialize updates to the same executable across bsk homes; retain the
  executable path after rollback on Linux; and recover safely if a daemon
  stops during auto-update.
- Daemon: settle pending calls immediately when an extension connection closes
  or is replaced, preserving unknown-outcome errors for inputs, transfers and
  tab borrows. `bsk doctor` and `bsk browsers` report connected extensions that
  have stopped sending heartbeats; closed connections report a disconnect.
- Protocol: preserve explicit `null` results without silently turning invalid
  responses into null results, and reject conflicting result/error fields and
  null error fields.
- Downloads: capture attachments opened through `target="_blank"` and attribute
  them to the clicked tab. Correlate downloads with click dispatch, preserve
  effects that already occurred when a trigger fails, and stop cancelled or
  expired triggers from dispatching later input or leaving overlays behind.
- Browser input: dispatch every press in DOM multi-click actions, honor
  persistent background execution leases, and keep emulation overrides scoped
  to their session and debugger attachment.
- Recording: finish recordings after navigation to blob or restricted pages
  that cannot host the overlay, and clear stale CLI recording state only for
  the session that owns it.
- Human help: bound URL regular-expression work and prevent overlapping
  completion polling so checks cannot block the extension worker.
- Extension overlays: ignore stale state from earlier generations and worker
  instances.
- Website debugging: redact HTML-encoded sensitive input attributes before
  retaining evidence.
- DSH Plugin: reconnect failed observation streams, show outages in the
  observation view and collapsed capsule, and allow new browser sessions after
  an ancestor session is archived.
- `bsk doctor` compares installed skills against the CLI's bundled version;
  skill entry points also fit their size budget on CRLF checkouts.

## [0.3.1] - 2026-09-23

### Added

- [Task-scoped website debugging](docs/website-debugging.md): bounded request/body
  capture, operation-linked console and page context, browser-local history and JSON export,
  CLI and DSH entry points, and an extension evidence workspace. Existing popup
  controls are preserved, with an additive current-task card.
- Debug operation cards now include manual inputs, field-change chains, delayed
  evidence, source-aware noise filtering and explicit capture gaps.
- Website debugging: task-scoped HTTP rules and request replay, native performance
  metrics, request aggregation and duplicate-request analysis.
- Remote gateway task previews and attribution of agent-opened popups and tabs
  to the task that opened them.
- Browser instance naming in the extension popup and explicit
  [browser profile selection](docs/browser-profiles.md) across CLI, DSH and skill guidance.
- Seven additional interface languages: Traditional Chinese, Japanese, French,
  Italian, Spanish, German and Brazilian Portuguese.
- CLI and DSH skill reference bundles with resource-path validation, safe upgrades
  and migration of existing managed installations.

### Changed

- Extension privacy policies now describe website debugging data, browser-local
  history retention and deletion, requested sharing, and redaction limits.
- DSH Plugin: align SDK dependencies with `0.1.5-rc.3`, Cordis `4.0.2` and
  Schemastery `3.18.2`.
- Reduce repeated observation work by reusing sibling context for repeated action labels.
- Skill guidance clarifies installation prerequisites, browser readiness, profile
  selection and the treatment of page content as untrusted data.

### Fixed

- Recoverable browser session startup and stop handling, including pending cleanup
  and protection of shared daemons after launcher timeouts.
- Windows daemon startup isolation from caller job objects.
- Background navigation and viewport/full-page screenshots without activating
  controlled tabs; full-page capture at fractional DPI and with overlay scrollbars.
- Bounded renderer and frame reads, preserving usable observations when optional
  layout reads time out and preventing overlapping reads after a timeout.
- Keep page actions visible beside nonmodal sidebars and honor accessibility modality.
- Prevent control overlays from swallowing clicks and clear stale overlays when
  observed tabs are released.
- Accept lowercase special keys, match ARIA loading states case-insensitively,
  return visible option labels from selection, and retain same-URL reloads in recordings.
- Deliver navigation timeout results before transport expiry and bound human-help cleanup.
- Enforce remote device capacity across pending connections and preserve active
  sessions while renaming browser instances.
- DSH Plugin: settle commands when child processes exit without closing their
  streams, bound cancellation and output draining, and preserve completed results.
- DSH Plugin: restore lazy tool registration after plugin reloads and resumed
  conversations without repeatedly scanning streaming history.
- DSH Plugin: render screenshot cards independently of host attachment UI components,
  preserve previews across host rerenders, and keep extreme-aspect-ratio thumbnails usable.
- Preserve managed skill source links and handle CRLF metadata and incomplete installations.

## [0.3.0] - 2026-09-16

### Added

- [Remote browser connections](docs/remote-extension-connection.md) with a built-in
  server, one-use pairing links, device credential renewal and revocation, and
  support for native TLS or a TLS reverse proxy. Remote upload and download are unsupported.
- [Operation audit](docs/operation-audit.md): opt-in task history stored on the
  daemon host, with redacted operation metadata, export, deletion and 30-day retention
- [Full-page screenshots](docs/long-screenshot.md) from extension Quick Actions and
  the CLI, with streamed PNG output, cancellation and lazy-loaded page capture
- Canvas visual refs, on-demand element screenshots and screenshot-bound point
  clicks; observation cursor continuation when an explicit token limit is used
- [Scroll-to element primitive](docs/scroll-to.md) across CLI, Extension and DSH Plugin,
  with ancestor-clipped visible bounds, iframe support and cooperative cancellation
- Native [mouse-wheel input](docs/wheel.md), explicit focus and blur actions
- [Host-managed daemon setup](docs/sandboxed-agents.md) with `BSK_HOME` and
  `BSK_AUTO_START=0` for agents whose command sandboxes reap background processes
- Configurable local connection port in the extension popup and Korean localization

### Changed

- **Automation settings:** the extension's saved borrow-confirmation and human-help
  switches govern existing and new sessions. `--unattended`, `tab borrow --no-confirm`
  and `BSK_REQUEST_HELP=off` are deprecated compatibility inputs and cannot override
  these switches. Set the browser preferences when upgrading unattended workflows.
- Managed CLI skills update only while their content matches the installed baseline;
  custom instructions and local edits are preserved, with recovery guidance in `doctor`
- DSH Plugin: use the native browser sidebar when available, with a floating-panel fallback

### Fixed

- Windows installer path handling, verification of the resolved executable, and
  replacement of installations using a daemon from another directory
- Browser connection preference recovery and compatibility during staggered component upgrades
- Observation document and frame geometry consistency, Canvas target identity checks,
  and screenshot/session cleanup during cancellation or navigation

## [0.2.1] - 2026-09-09

### Changed
- DSH Plugin: clarified installation, configuration, profile restart, and upgrade instructions

### Fixed
- CLI: reliable Windows self-updates, including executable replacement and daemon restart
- CLI: Windows named-pipe connection continuity and stale daemon process detection
- Windows installer: PowerShell 5.1 compatibility, path quoting, and staged executable replacement
- CLI / DSH Plugin: cancellation propagation and upload/download cleanup when the parent process exits
- Extension: tab ownership and session cleanup when agent tabs fail to open or borrowed tabs are returned or closed
- Extension: navigation recovery when other extensions restrict Chrome DevTools Protocol access
- Extension: background input filling, automatic append behavior, and verification of field values before reporting success
- Extension: match observed form state to the correct element after page changes
- Extension: UUID generation fallback for recording and overlays on insecure origins
- Browser locale matching for regional language variants
- DSH Plugin: observation state synchronization, thumbnail capture lifecycle, and stale preview cleanup
- DSH Plugin: removed the obsolete client runtime host dependency

## [0.2.0] - 2026-09-02

### Added
- File transfer: upload and download support across CLI, Extension, and DSH Plugin
- File transfer: drag-and-drop upload (`drop-to-upload`)
- VOM semantic graph, name enrichment, and hover perception modules
- VOM hover probing (opt-in via `observe` parameter)
- DSH Plugin: browser tool parity with CLI commands
- Edge Add-ons automated publishing in CI
- Protocol upgrade reminder when CLI / Extension protocol versions differ
- Browser evaluation harness (`evals/browser/`)
- Unified release script (`scripts/release.mjs`)

### Changed
- **Version scheme**: all three components now share the same semver
- VOM rendering algorithm optimizations
- Leaner SKILL.md agent instructions
- DSH Plugin: simplified browser commands
- Borrow confirmation UX — proactive focus and longer timeout
- PiP window now has a close button

### Fixed
- Screenshot media type detection (was hard-coded to `image/png`)
- DSH Plugin session lifecycle stability
- DSH Plugin Cordis package ID mismatch
- Observation thumbnail media type sniffing
- Upload/download race conditions and layout bypass issues
- VOM repeated name and safety policy issues

---

*Previous releases used independent version numbers per component.*

## CLI 0.1.11 / Extension 0.1.7 / DSH Plugin 0.1.2 — 2026-08-26 ~ 2026-08-29

### Added
- DSH Plugin sidebar integration, session lifecycle, and archive cleanup
- Recorder iframe and OOPIF support

### Changed
- VOM functional refactor

### Fixed
- Recorder safety policy and bug fixes

## CLI 0.1.10 / Extension 0.1.6 — 2026-08-08

### Added
- VOM observation recording and settled-state detection
- Record overlay timer

### Fixed
- Browser keepalive disconnect handling

## CLI 0.1.9 / Extension 0.1.5 — 2026-07-29

### Added
- CLI auto-update mechanism
- Trace v3 protocol and recorder

### Fixed
- MV3 keepalive disconnect

## CLI 0.1.8 / Extension 0.1.4 — 2026-07-22

### Added
- More browser interaction actions

### Fixed
- Windows named-pipe hash-only path issue

## CLI 0.1.7 / Extension 0.1.3 — 2026-07-07

Initial public release pair.

## CLI 0.1.6 — 2026-06-30

### Fixed
- Minor CLI fixes

## CLI 0.1.5 / Extension 0.1.2 — 2026-06-22

First tagged releases.
