# Daftar Desktop (Phase 7 foundation)

## Architecture

```text
React features / stores
        │ use PlatformService only
        ▼
src/platform/ ── webPlatform (PWA no-op fallback)
        └──────── tauriPlatform (dynamic Tauri v2 API imports)
                           │ invoke / window APIs
                           ▼
src-tauri Rust commands + Tauri v2 runtime
        ├─ hidden main WebviewWindow created in setup
        ├─ portable.flag → exe-dir/data + WebView2 data/webview
        └─ otherwise → per-user app data
```

The normal `npm run build` remains the browser/PWA build. Tauri's documented hook environment variable `TAURI_ENV_PLATFORM` selects a native build at Vite configuration time, omits PWA generation, and sets a compile-time flag so native API modules are not included in the web build. The frontend uses a custom titlebar and shows the initially hidden window after the first React paint.

## Data locations

| Mode                                  | Workspace / application data      | WebView2 profile                          | Planned backup/log/state folders     |
| ------------------------------------- | --------------------------------- | ----------------------------------------- | ------------------------------------ |
| Installed                             | Tauri per-user app-data directory | Tauri default per-user WebView2 directory | Not wired yet                        |
| Portable (`portable.flag` beside exe) | `<exeDir>/data`                   | `<exeDir>/data/webview`                   | `<exeDir>/data/{backups,logs,state}` |

Portable mode probes writability before building the webview. If the probe fails, it falls back to the normal per-user app-data directory and shows a native warning. The About section shows the selected mode, data directory, app version, WebView2 version availability, and IndexedDB persistence result. The stable Tauri API currently used here does not expose WebView2 runtime version or OS build; those fields are explicitly shown as unavailable rather than guessed.

**Important:** Portable isolation has not yet been validated on a Windows machine. Before shipping, use `docs/DESKTOP_QA.md` to verify that WebView2, plugins, backups, logs, settings, and crash artifacts create no files outside the portable folder.

## Build locally

Prerequisites: Node 20+, current stable Rust, platform-native build tools (MSVC C++ Build Tools for Windows), and WebView2 Evergreen Runtime on Windows. Linux also needs Tauri's GTK/WebKit development libraries; macOS needs Xcode command-line tools.

```sh
npm ci
npm run tauri:dev
npm run tauri:build             # full native bundle
npm run tauri:build:portable    # no-bundle binary build
```

The no-bundle Windows executable target is `src-tauri/target/release/Daftar.exe`. `src-tauri/.cargo/config.toml` sets `-C target-feature=+crt-static` for `x86_64-pc-windows-msvc`, avoiding a VC++ redistributable dependency. `npm run tauri:icons` regenerates the Tauri icon set from `branding/icon.svg`; `branding/tray-icon.svg` is the monochrome tray source for the future tray implementation.

`.github/workflows/windows-portable.yml` runs the JS and Rust checks on `windows-latest`, invokes `npx tauri build --no-bundle`, verifies the Microsoft WebView2 Evergreen bootstrapper signature, and uploads `Daftar-portable-win-x64.zip` plus the raw executable. Run it from **Actions → Windows portable build → Run workflow**, or push to `main` / a `v*` tag. The downloadable artifact appears on that workflow run for 14 days; a push/dispatch is required because this workspace has no connected remote to run Actions against.

The release profile uses size optimization, fat LTO, one codegen unit, abort-on-panic, and stripping. Current executable size and cold-start measurements are **not measured** because this environment is not a Windows build/visual QA host.

## Security boundaries

- Separate `main` and reserved `capture` capability files are present. The main window has only default core window access, caption control methods, drag, and dialog access; no wildcard filesystem scope is configured.
- CSP denies `unsafe-eval`, object embeds, external connections, and form submissions. Inline styles and scripts are retained because the existing web app has a single-file build and inline pre-paint bootstrap. The desktop build has no service worker.
- Rust source forbids unsafe code. Data-dir paths derive from the executable or Tauri path resolver; frontend does not pass arbitrary paths to Rust.
- The `capture` capability is reserved and no capture webview is created yet.

## Known limitations in this foundation

Tray/menu, Mica/Acrylic, native titlebar preference, window-state persistence, global capture shortcut, file dialogs/import/export, deep links/file associations, notification delivery, new page windows, HTTP plugin, Rust backup mirror/checksum/rotation, log rotation, diagnostics export, persistent-storage-warning in the app's main About panel if browser persistence fails, WebView2 missing-runtime UX, Explorer reveal, configurable zoom, and native titlebar escape hatch are not implemented. Portable registry/file-association behavior is not yet applicable because associations are not registered.

Custom caption buttons do not provide the Windows 11 native Snap Layout flyout. Use the native titlebar until an escape-hatch setting is implemented. Unsigned builds will trigger SmartScreen; signing with a certificate and timestamping must be configured by release engineering.
