# HANDOFF — Phase 7 (Tauri desktop foundation)

## Baseline received

The supplied `implementing-power-features.zip` contained Daftar's Phase 6B workspace, not a Phase 7 branch. Its original HANDOFF documented 492 passing tests, React 19, and prior architecture decisions (including ADRs). This phase did not rewrite those earlier decisions. The inherited baseline was installed with `npm ci`; typecheck, lint, and all 492 tests passed before desktop changes.

## What changed in Phase 7

- Added Tauri v2 Rust scaffold (`src-tauri/`), `tauri.conf.json`, separate `main` and reserved `capture` capabilities, Rust 2021 package, release profile, `Cargo.lock`, and static CRT config for the Windows MSVC target.
- Added `portable.flag` detection adjacent to the executable, writable-directory probe, portable folders, WebView2 data-directory selection, per-user fallback, native warning dialog, runtime-info command, and open-data-folder command. Added Rust tests for portable-flag detection.
- Added a typed `src/platform/` adapter boundary. Native Tauri APIs are dynamically imported only after build/runtime detection. The ordinary Vite/PWA output tree-shakes native modules; Tauri's documented hook environment omits PWA generation and service-worker registration.
- Added a first-pass frameless custom titlebar with localized accessible caption buttons, drag region, double-click maximize, forced-colors rules, first-frame window reveal, and a minimal inline desktop splash. Window controls remain at physical top-right in RTL.
- Added a localized Settings > About desktop section showing portable/installed status, app version, data folder, unknown WebView2 value, and persistent-storage result. Startup requests persistent IndexedDB storage on desktop.
- Generated Tauri icons from `branding/icon.svg`; existing `branding/tray-icon.svg` is retained for the future tray work.
- Added `.github/workflows/windows-portable.yml`: Windows 10+ x64 `windows-latest` build with Node 20/MSVC stable Rust, JS/Rust checks, `npx tauri build --no-bundle`, a verified Microsoft WebView2 Evergreen bootstrapper, `portable.flag`, and a 14-day downloadable Actions artifact. It triggers on manual dispatch, `main` pushes, and `v*` tags.
- Fixed the Windows CI failures reported after the first workflow run: renamed the case-colliding `PageOptions.tsx` component module to `PageOptionsPanel.tsx`, made the CSV CRLF test use explicit escaped input instead of a checkout-converted fixture, and added `.gitattributes` to keep generated text/LF snapshots stable across platforms. Split CI commands into individual steps so PowerShell cannot continue past a failed native command. Updated Checkout and setup-node actions to v7 to address the runner's Node 20 action-runtime deprecation warning.
- Added ADR-0010 and updated architecture, desktop build/security/data-location docs, manual QA checklist, performance measurements status, README, and this handoff.

## Verification (this environment)

- `npm ci`: pass (npm reports 6 inherited/transitive audit findings: 2 low, 4 moderate; no forced upgrades were applied).
- `npm run typecheck`: pass.
- `npm run lint`: pass, including logical-CSS gate.
- `npm test`: pass after final code edits; 38 test files, 492 tests.
- `npm run build`: pass as a PWA build; generated `sw.js` and `workbox` assets.
- `TAURI_ENV_PLATFORM=windows npm run build`: pass; generated a desktop bundle without PWA outputs.
- Rust formatting: `cargo fmt` and `cargo fmt --check` passed with installed current stable Rust.
- Rust tests/checks: Linux `cargo test` is blocked by missing `gdk-3.0` system development libraries. A Windows-target cross-check was attempted, but the huge Windows bindings build exceeded the sandbox's practical compile window and was stopped before reaching Daftar source diagnostics. `cargo clippy`, actual Windows `npx tauri build --no-bundle`, binary-size validation, portable runtime checks, and native desktop QA have not passed/been run.
- The first Windows Actions run was provided by the user. It failed at frontend typecheck due the path-case collision and later showed two Windows line-ending-sensitive test failures. These are fixed locally and the revised workflow has separate fail-fast verification steps, but this updated revision still needs to be pushed and run on GitHub; this workspace has no GitHub remote/connector.

## Intentionally not implemented (must not be represented as done)

This deliverable is a **desktop shell foundation, not full Phase 7 acceptance**. Not yet implemented: tray menu and close-to-tray; native notification delivery and notification click navigation; Quick Capture global shortcut, recorder, and capture webview; native file picker/import/export and drag-drop import; external-link routing; deep links and file associations; pop-out pages/multi-window synchronization; Mica/Acrylic effects and OS-build detection; native-titlebar settings escape hatch; Snap Layouts mitigation; window-state persistence and monitor validation; Rust rolling backup mirror/checksum/restore/retention; log rotation and diagnostics copy; startup-with-Windows; HTTP plugin host restrictions; UI zoom; WebView2-missing-runtime instructions; asset/data path permissions beyond the current command boundary; release executable metadata; full desktop settings; portable-mode validation on Windows; exe size/startup measurements; and desktop E2E/assistive-technology runs.

`get_runtime_info` returns `webview2Version: null` and `osBuild: null` because the current implementation does not yet query those values. The reserved `data/backups`, `data/logs`, and `data/state` directories are created only in portable mode but have no writers yet. No file associations are registered, so portable mode currently performs no association/registry writes by design.

## Known risks

1. Tauri/Rust build has not completed on Windows, so signatures, capabilities, release linker behavior, static CRT output, and clean-runner CI contract remain to be confirmed by the owner workflow.
2. Full Tauri dependencies resolve to current crate MSRVs (the lockfile includes crates requiring Rust 1.94+); the owner's stable Rust runner must be current. Rust 1.85 originally present in this workspace was not sufficient; verification used stable 1.100.1.
3. The application still inherits a single-file web bundle larger than the original 250 KB gzip budget (before this phase, HANDOFF measured 265.2 KB for the multi-file initial JS). This phase did not solve that existing issue.
4. In the portable fallback path, UI and runtime show a localized warning in Settings; the early native fallback dialog is currently English and Persian bilingual copy.
5. Native titlebar's drag and click interaction needs Windows testing; Snap Layouts and the native-titlebar escape hatch remain open.

## Exact next steps

1. On Windows `windows-latest` with Node 20 + stable Rust/MSVC, run `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `cargo fmt --check`, `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings`, `cargo test --manifest-path src-tauri/Cargo.toml`, and `npx tauri build --no-bundle`. Fix all configuration, permission, and Rust errors before release.
2. Complete and validate portable isolation on a USB-like directory using `docs/DESKTOP_QA.md`; check all storage locations and move-folder behavior.
3. Implement Rust-owned backup mirror with checksum/rotation/restore, persist window state inside the selected data root, query WebView2 and OS build, and wire Settings controls.
4. Implement native integrations in small slices: tray + single-instance/deep-link events, notifications, capture shortcut/window, file dialogs/import, external-link policy, then Mica/native titlebar/window state.
5. Run Windows 10/11 DPI/high-contrast/Narrator checks; record `Daftar.exe` size and cold-start timings in `docs/PERFORMANCE.md`.
6. Re-run the complete JS and Rust acceptance matrix and update this file with actual Windows outputs. Do not call Phase 7 complete until all acceptance items are green.
