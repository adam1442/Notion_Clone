# ADR-0010: Tauri v2 desktop shell and platform boundary

**Status:** Accepted for the Phase 7 foundation

## Context

Daftar's browser/PWA remains the primary data model and user experience. Desktop APIs must not leak into features or pollute the web bundle, and portable mode must place WebView2's profile beside the executable.

## Decision

- Use Tauri v2 with a Rust-created main `WebviewWindow`, because `WebviewWindowBuilder::data_directory` must be set before WebView2 initializes.
- Select the platform adapter once during app boot. Tauri modules are loaded dynamically only when both the Tauri build flag and runtime marker are present. The normal Vite build compiles the flag to `false`, aliases the PWA registration virtual module normally, and does not include Tauri API modules.
- Keep IndexedDB/Dexie as the primary database. Phase 7 will add a file backup mirror; a migration to SQLite is not justified by this desktop wrapper and would add a second migration/consistency boundary.
- Use a custom titlebar for compact cross-platform branding. Caption controls remain at the physical top-right in RTL because that is the Windows convention; accessible names are localized.
- Portable mode is opt-in solely through `portable.flag` next to the executable. If its data directory is unwritable, the app uses the Tauri per-user data directory and presents a native warning rather than partially initializing a portable profile.

## Consequences

The web adapter remains a no-op and the PWA retains its service worker. Tauri build hooks define `TAURI_ENV_PLATFORM`, which Vite uses to omit PWA output and retain the desktop adapter. The titlebar currently includes basic window controls; native material effects, tray, OS shortcuts, and other desktop integrations remain follow-up work. Custom caption buttons do not show the Windows 11 native Snap Layout flyout; a native-titlebar escape hatch is still required before shipping.
