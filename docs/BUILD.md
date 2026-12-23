# BUILD (desktop)

## Local development (Windows 10/11, Node 20, Rust stable + MSVC build tools)
```
npm ci
npm run tauri dev        # Vite on http://localhost:1420 (fixed port) + Rust debug build, DevTools on
npm run dev              # browser preview only - no Rust needed, uses the in-memory demo platform
npm run build            # frontend only (dist/index.html, single file)
npm run tauri build -- --no-bundle --target x86_64-pc-windows-msvc   # release exe, no installer
```
The first Rust build downloads and compiles ~400 crates (10-20 min on a weak machine); later builds are incremental in debug.

## GitHub Actions (preferred way to get the portable exe)
1. Push the repository (keep `package-lock.json` **and** `src-tauri/Cargo.lock` committed).
2. GitHub > Actions > "Build Windows portable (x64)" > Run workflow.
3. When it is green, open the run > Artifacts > `KekenikCode-portable-win10-x64` (a ZIP containing `KekenikCode-portable-win10-x64.zip`). Kept for 14 days.
If a step fails, copy the log of that step.

## Portable layout
```
KekenikCode-portable-win10-x64/
  KekenikCode.exe
  README-portable.txt
  data/
    settings/   JSON key-value files (settings, layout, sessions, native-window-state.json)
    webview/    WebView2 user-data folder
    tools/      reserved for provisioned tools (09B)
    logs/       kekenik.log (+ .1 .. .4), max 2 MB each
    cache/
    webview2-runtime/   OPTIONAL Fixed Version runtime (folder containing msedgewebview2.exe)
```
If `data/` is not writable the app uses `%APPDATA%\KekenikCode\` and reports `portable: false`.

## Troubleshooting
* **Window never appears**: check `data\logs\kekenik.log`; the window is shown when the frontend calls `app_ready` or after an 8 s watchdog.
* **"WebView2 Runtime missing" box**: install the Evergreen runtime (https://go.microsoft.com/fwlink/p/?LinkId=2124703) or unpack a Fixed Version runtime into `data\webview2-runtime\`.
* **Blank white/black window**: open DevTools (Settings > Advanced) or use `tauri dev`; look for CSP violations (`script-src`/`style-src`).
* **Antivirus false positives**: the exe is unsigned, built with Rust and spawns `dotnet`/`git`; heuristic engines sometimes flag that. Add the folder to the exclusion list or report the false positive to the vendor. Code signing is intentionally not part of the workflow.
* **SmartScreen "Windows protected your PC"**: More info > Run anyway (unsigned executable, no reputation yet).
* **Drag & drop inside the app does not work**: that is the price of native file drops on Windows; turn off "Open files dropped from Windows Explorer" in Settings > Advanced and restart.
* **Files are not moved to the Recycle Bin**: deletion is permanent in this build.


## AGENT 09B notes
* New crates need no extra toolchain: `portable-pty`, `regex`, `ignore`, `globset`, `zip` are pure Rust (portable-pty uses `winapi`); `ureq` (09A) already needs the MSVC C toolchain for `ring`, which `windows-latest` has.
* The workflow is unchanged and still produces `KekenikCode-portable-win10-x64.zip` (exe + `README-portable.txt` + empty `data/{settings,webview,tools,logs,cache}`). Language servers are downloaded at run time into `data/tools/`, never bundled.
* Low-memory machines: if `npm run build` is killed ("Killed", exit 137) during `rendering chunks`/`Inlining`, run `GOGC=20 GOMAXPROCS=1 npm run build` (limits esbuild's Go heap).
* Rust unit tests (`cargo test` in `src-tauri`) cover `lsp_frame` and `search_core`.


## AGENT 09B-2 notes (end-to-end wiring)
* Re-run: GitHub ▸ Actions ▸ **build-windows-portable** ▸ Run workflow. Artifact `KekenikCode-portable-win10-x64.zip`. On failure send the **full log of the failing step** (usually "Build Tauri app"; the `cargo` error lines start with `error[E....]` and show `src-tauri/src/<file>.rs:<line>`), plus `data\logs\kekenik.log` for run-time problems.
* Local Rust unit tests: `cd src-tauri && cargo test` (needs the Tauri system deps on Linux; on Windows just MSVC build tools). Host-independent logic (`lsp_frame`, `search_core`, search gate, PTY UTF-8 arguments) can also be tested in a scratch crate with `#[path]` modules, see RUST_NOTES.
* Pure TypeScript logic checks: `npx esbuild scripts/provisioning-checks.ts --bundle --platform=node --outfile=/tmp/pc.cjs && node /tmp/pc.cjs`.
* Dev routes (browser preview): `#/dev/menus` shows every context-menu model that can be built without live state.

## AGENT 09B-3 notes
* The Windows runner is case-insensitive: never add two modules whose names differ only by case (`scripts/check-case-collisions.mjs` runs in the workflow and locally: `node scripts/check-case-collisions.mjs`).
* `tauri.conf.json` lists only icons that exist (`icons/*.png`, `icons/icon.ico`).
* Re-run: Actions ▸ "Build Windows portable (x64)" ▸ Run workflow. Artifact: `KekenikCode-portable-win10-x64` (zip). On failure send the full log of the failing step (`Check module name collisions`, `Build`, ...) - for Rust errors the lines starting with `error[E....]` plus the `-->` file:line; for runtime problems send `data\logs\kekenik.log`.

## XAML preview host (agent 25A)
`tools/XamlPreviewHost` (C#, WPF) is built by two **optional** workflow steps (`actions/setup-dotnet@v4` 8.0.x and `dotnet publish … -r win-x64 --self-contained false -o dist-portable/tools/xaml-preview`), both `continue-on-error: true`: if the host fails to build, the portable ZIP is still produced (without `tools\xaml-preview`). Local build: `dotnet build tools/XamlPreviewHost -c Release` (needs the .NET SDK; on Linux/macOS it compiles thanks to `EnableWindowsTargeting`, but can only run on Windows). Protocol and limits: `docs/XAML_PREVIEW_PROTOCOL.md`.


## Build memory (`JavaScript heap out of memory`)
`npm run build` makes one inlined HTML file (Monaco + workers + dictionaries) and needs several GB of V8 heap. `.npmrc` (`node-options=--max-old-space-size=6144`) and the `NODE_OPTIONS` env of the workflows set the limit; `tauri build` runs `npm run build` as `beforeBuildCommand`, so both apply to it. Do not lower these values (1200 MB made the CI build crash with exit code 134).
