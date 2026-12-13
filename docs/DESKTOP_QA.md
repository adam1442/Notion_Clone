# Desktop manual QA (required before shipping)

This is a checklist for Windows 10/11 and cross-platform smoke testing. Phase 7 foundation has not been run on a physical Windows device; record OS/build, display scale, WebView2 runtime, and pass/fail for each item.

## Build and portable storage

1. On a clean Windows 10/11 x64 VM with Node 20, current stable Rust/MSVC and WebView2 Evergreen, run `npm ci` and `npm run tauri:build:portable`.
2. Copy `src-tauri/target/release/Daftar.exe` to a writable USB-like directory and create an empty `portable.flag` beside it.
3. Start Daftar, create and edit pages, restart, and verify content remains.
4. Inspect `%APPDATA%`, `%LOCALAPPDATA%`, registry changes, and the previous user profile for new Daftar/WebView files. **Any writes outside the portable folder fail the portable acceptance test.**
5. Move the whole folder to a different path and confirm data remains. Remove `portable.flag` and confirm installed/per-user mode is selected.
6. Make the portable directory read-only and confirm a native warning is shown and app startup falls back to per-user storage.

## Window and accessibility

- Main window appears without white flash; theme/direction is correct before the first app frame.
- Caption buttons: keyboard-only focus, accessible names, visible focus rings, maximize/restore, minimize, close; verify 46x32-or-larger target geometry and that controls stay physical top-right in RTL.
- Double-click drag region maximizes/restores; dragging moves the window.
- Test Windows 10 hairline edges and Windows 11 OS rounding, dark/light mode, 125% / 150% / 200% scaling, multi-monitor move/reopen, and high contrast.
- Narrator smoke-test titlebar controls and Settings > About. Verify no keyboard trap.
- Confirm Windows 11 Snap Layout limitation and native-titlebar escape path before sign-off.

## Offline and data integrity

- Disconnect the network: app boots, edits persist, and export/import remain functional.
- Open two windows (once pop-out windows are implemented) and edit the same page to check the chosen writer/sync behavior.
- Verify crash/restart and IndexedDB persistence-denied warning behavior.
- Test backup restore, checksum failures, rotation, and backup folder permissions once backup mirror ships.

## Native integrations (blocked until implemented)

Tray menus, close-to-tray, global Quick Capture, hidden-window reminders, deep links, native file dialogs, Explorer reveal, startup-at-login, HTTP restrictions, and notification click navigation are not yet testable. Record this section as blocked, not passed.
