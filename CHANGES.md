# Changes made for Tauri v2 packaging

The original Persian lesson text, RTL direction, lesson order, diagrams, and C# sample project contents under `course-code/` were not rewritten or restructured.

## Modified original files

- `.gitignore` — exclude the Tauri build output directory.
- `index.html` — use relative entry URL and remove the inline theme script so the app can enforce `script-src 'self'`.
- `package.json` — set app package name/version, add Tauri scripts and Tauri v2 JavaScript APIs/plugins.
- `package-lock.json` — lock the Tauri CLI/API/plugin dependencies for reproducible `npm ci`.
- `vite.config.ts` — set `base: "./"` and disable the single-file plugin so the strict CSP can load script/style assets as same-origin files.
- `src/main.tsx` — run the local theme initializer before rendering.
- `src/App.tsx` — use the native save-dialog source archive action, replace its inline progress-bar width with a static CSS percentage class to preserve strict CSP, and keep HANDOFF local in the app window.
- `src/components/Home.tsx` — replace the broken plain `source.zip` download anchor with the native save-dialog action; keep the HANDOFF link local.
- `src/components/LessonView.tsx` — open cited external URLs in the default browser through Tauri opener while preserving browser fallback.
- `src/index.css` — define static progress percentage classes so styles do not require inline CSS.

## Added files

- `src/theme-init.ts` — local replacement for the inline HTML theme initializer.
- `src/components/SourceDownload.tsx` — native save dialog and command invocation for the complete source archive.
- `src-tauri/Cargo.toml`, `Cargo.lock`, `build.rs`, `src/main.rs`, `src/lib.rs` — Tauri v2 host, pinned dependency resolution, and the command that writes the embedded source archive to the path selected by the user.
- `src-tauri/tauri.conf.json` — app identity/window/build config, strict no-remote CSP, and disabled installer bundling.
- `src-tauri/capabilities/default.json` — minimum `core`, scoped HTTP(S) opener URL, and save-dialog permissions; no filesystem plugin permission is used.
- `src-tauri/icons/**`, `src-tauri/icon-source.png` — generated C#-themed placeholder icon set (no logo existed in the input).
- `src-tauri/resources/source.zip` — complete project/source download, containing the website and all lesson `course-code/` samples.
- `.github/workflows/build-windows-portable.yml` — GitHub-hosted Windows x64 build and artifact packaging workflow.
- `README-PORTABLE-BUILD.md` — instructions to use the workflow when a local Windows build is unavailable.
- `README.txt` — identifies this source ZIP as a prepared project, gives the CI build steps pointer, and records the WebView2/portable runtime note.
- `CHANGES.md` — this inventory.

## Deliberate compatibility choices

- The existing custom hash router was already compatible; it was left unchanged.
- Local Vazirmatn/JetBrains Mono fonts and figures remain bundled; external lesson references are not app runtime assets.
- The source archive is embedded into the app executable and written only after a user chooses a save path. This avoids WebView download quirks and avoids granting broad filesystem access.
- Local project source has no `source.zip` in the input, despite two UI links referring to it; the generated `source.zip` restores that promised download and contains every `course-code/` project.
