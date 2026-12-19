# RUST_NOTES (AGENT 09A)

## Crate versions (resolved in `src-tauri/Cargo.lock`, committed)
| Crate | Requirement | Resolved when written | Why |
|---|---|---|---|
| tauri / tauri-build | `2` | 2.13.1 / 2.8.1 | Tauri v2 (crates.io also lists 3.0 alphas - deliberately NOT used). Feature `devtools` keeps the inspector available for the "Enable DevTools" setting. |
| tauri-plugin-dialog | `2` | 2.9.0 | Native pickers; used from Rust only (no JS plugin package -> one fewer npm dep). |
| tauri-plugin-single-instance | `2` | 2.5.5 | Second launch -> first instance. Must be the first plugin. |
| tauri-plugin-opener | `2` | 2.7.3 | `open_url` / `open_path` behind our own scheme allow-list. |
| notify | `8` (no default features) | 8.2.2 | `ReadDirectoryChangesW`; 9.0.0 exists but its API was not reviewed. |
| sysinfo | `0.40`, only `system` | 0.40.5 | RSS of app / children. NOTE: 0.40 `System::new()` returns `Result`. |
| ureq | `2` | 2.x | Blocking, rustls+ring, tiny; 3.x exists (different API) - 2.x chosen for its small, stable surface. |
| tokio | `1` (process, io-util, sync, time, macros, rt) | 1.x | `tokio::process` + the coalescer; Tauri already ships a tokio runtime. |
| windows-sys | `0.61` (Foundation, Security, JobObjects, Threading, Registry, UI_WindowsAndMessaging) | 0.61.2 | Job Object, WebView2 registry probe, MessageBoxW. |
| base64 0.22, serde, serde_json, log(std) | | | |

Not used on purpose: reqwest (big), trash (large `windows` feature set), tauri-plugin-window-state (custom persistence), chrono (hand-rolled UTC stamp).

## What was verified on the Linux dev box (2 GB RAM, no MSVC)
* `npm run build`, `tsc --noEmit`: OK.
* `job.rs` + `webview2.rs` type-check for `x86_64-pc-windows-gnu` against the real `windows-sys 0.61` (`cargo check`, 0 errors). Registry/MessageBox/JobObject signatures are therefore compile-verified.
* `events, fs, process, store, system, http, paths, util, logging` compile (and their unit tests pass) on the Linux host against the REAL tokio / notify / ureq / sysinfo, with a ~40-line stand-in for the `tauri` crate (types `AppHandle`, `State`, `async_runtime`, `ipc::Request/Response`). This found and fixed 3 real bugs (name clash `State`, `log` needs feature `std`, sysinfo 0.40 `System::new()` is fallible).
* Tauri API names used in `lib.rs / window.rs / dialog.rs / commands.rs` were grepped in the downloaded tauri 2.13.1, tauri-plugin-dialog 2.9.0, tauri-plugin-opener 2.7.3 and tauri-plugin-single-instance 2.5.5 sources (builder methods `from_config`, `data_directory`, `devtools`, `zoom_hotkeys_enabled`, `disable_drag_drop_handler`, `background_color`, `set_background_color`; `ipc::Request::{body,headers}`; `tauri::window::Color`; `JoinHandle: Future + abort`).
* The full `cargo check` of the tauri tree was **not possible**: the `windows 0.62` crate needs > 2 GB to type-check and was OOM-killed.

## Unverified assumptions (check these first)
1. `lib.rs / window.rs / dialog.rs / commands.rs` have never been through rustc together with real `tauri` (see above). Expect small signature fixes at most.
2. `capabilities/default.json` permission identifiers are validated by `tauri-build` (build.rs). If one is unknown the CI log says `Permission ... not found` - delete/rename that line.
3. `#[tauri::command] async fn fs_write_bytes(request: Request<'_>)` (borrowed request in an async command) and `tokio::task::block_in_place` inside it (Tauri's runtime is multi-threaded).
4. `generate_handler!` inside `fn handler() -> impl Fn(Invoke) -> bool`: closure parameter inference.
5. `&mut JoinHandle` used as a `Future` in `process.rs` (needs `JoinHandle: Unpin`; true for the tokio variant).
6. `tauri.conf.json` `dangerousDisableAssetCspModification: ["style-src"]` accepted (list form), and Tauri hashes the single inline module script produced by vite-plugin-singlefile for `script-src 'self'`. If the window is blank and the log/DevTools show CSP violations, this is the place.
7. `mainBinaryName` + `[[bin]] name = "KekenikCode"` produce `KekenikCode.exe`. The workflow falls back to any `*.exe` in the release folder and prints the folder contents.
8. WebView2 `rAF` while the window is still hidden: the frontend races rAF with a 150 ms timer, and Rust has an 8 s watchdog.
9. Tauri's built-in drag-region double-click toggles maximize (the toolbar's own handler is removed under Tauri).
10. Borderless resize handles/Aero snap rely on tao's undecorated-window hit-testing (`resizable: true`, `shadow: true`). If edges do not resize, add 6 px handles using `startResizeDragging` (permission already granted).
11. Windows-only branches in `process.rs` (`creation_flags`, taskkill) and `system.rs` (`raw_arg`) are compiled only on a real Windows build.

## Likely first-CI failure points (in order)
1. `tauri-build`: unknown permission id in `capabilities/default.json`.
2. `generate_context!`: icon files / `frontendDist ../dist` (the CLI runs `npm run build` first, so only icons matter).
3. rustc errors in `window.rs` / `dialog.rs` (Tauri generics, see "Unverified").
4. `windows-sys` feature missing for a constant after a version bump (Cargo.lock pins 0.61.2).
5. Package step: exe not found (the log lists the release folder).

## Debugging on Windows
* Log: `data\logs\kekenik.log`. `set RUST_LOG=debug` (or `kekenik_code_lib=debug`) before launching. Third-party crates are capped at `warn`.
* DevTools: Settings > Advanced > "Enable DevTools" (restart), then F12. `npm run tauri dev` always has them.
* Run from a terminal to see panics of `tauri dev`; release builds use `windows_subsystem = "windows"` (no console) and `panic = "abort"` - panics are written to the log by a panic hook.
* `KEKENIK_DATA_DIR=D:\kk-test` redirects the data directory (marks `portable: false`).


# AGENT 09B additions

## New modules
| file | role |
|---|---|
| `pty.rs` | ConPTY sessions (`PtyRegistry`), shell detection |
| `lsp.rs` | language-server sessions (`LspRegistry`) |
| `lsp_frame.rs` | pure Content-Length framing (unit tested) |
| `lsp_install.rs` | provisioning (`Provisioner`), downloads, extraction |
| `search.rs` / `search_core.rs` | glue / pure engine (unit tested) |

## New Rust dependencies
`portable-pty 0.9`, `regex 1`, `ignore 0.4`, `globset 0.4`, `zip 2` (default features off, `deflate` only: pure Rust). `Cargo.lock` is committed and updated.

## Commands (all registered once in `commands.rs::handler`)
* PTY: `pty_create(id?, options{shell,args,cwd,env,cols,rows}) -> {id,pid}`, `pty_write(id,data)`, `pty_resize(id,cols,rows)`, `pty_kill(id)`, `pty_dispose(id)`, `pty_dispose_all`, `pty_detect_shells`.
* LSP: `lsp_start(id?, launch{serverId,command,args,cwd,env}) -> {id,pid}`, `lsp_send(id,message)`, `lsp_cancel(id,requestId)`, `lsp_shutdown(id,graceMs?)`, `lsp_dispose(id)`, `lsp_dispose_all`, `lsp_server_status(serverId)`, `lsp_install(serverId,force?,dotnetPath?)`, `lsp_install_cancel(serverId)`.
* Search: `search_start(id, request{mode:'text'|'files', root, pattern, isRegex, caseSensitive, wholeWord, include, exclude, respectGitignore, maxResults, maxFileSize})`, `search_cancel(id)`, `search_dispose(id)`, `search_dispose_all`.
(The 09B names differ from the brief only where the TS contract required it: the LSP contract has `stop`, implemented as shutdown+dispose.)

## Event contract
| event | payload |
|---|---|
| `pty://data` | `{id, data: base64}` (coalesced 24 ms / 64 KB, raw bytes incl. ANSI) |
| `pty://exit` | `{id, code}` (exactly once, after the last data event) |
| `pty://state` | `{id, state: running\|resized\|exited, pid?, cols?, rows?}` |
| `pty://error` | `{id, message}` |
| `lsp://message` | `{id, messages: string[]}` |
| `lsp://stderr` | `{id, data: base64}` |
| `lsp://error` | `{id, message}` (frame / read errors) |
| `lsp://exit` | `{id, code}` |
| `lsp://install` | `{serverId, state: not-installed\|downloading\|extracting\|ready\|failed\|cancelled, version?, path?, receivedBytes, totalBytes, message, error?}` |
| `search://batch` | `{id, matches:[{path,line,column,length,preview}]}` |
| `search://files` | `{id, files:[path]}` |
| `search://done` | `{id, status: done\|capped\|cancelled\|error, filesScanned, matches, errors, elapsedMs, error?}` |

Resource ids are chosen by the frontend (`newId`) so routes exist before the resource; the TS `EventRouter` keeps ONE `listen()` per event name and unlistens with the last route.

## JSON-RPC framing
`Content-Length: N\r\n[other headers\r\n]\r\n` + N **bytes**. Parser: header block must end within 8 KB; header names case-insensitive; the length field is found with a substring search so stray bytes after a resync are tolerated; invalid/missing length -> error + resync at the next header block; N > 64 MB -> error and the body is discarded while it streams in. Outgoing frames are built by `lsp_frame::encode` (byte length).

## Process lifetime
Every PTY/LSP pid: `job::assign_pid` + `ProcessRegistry::track("pty:<id>" | "lsp:<id>")` (feeds `system_memory`). `RunEvent::Exit` order: cancel searches/installs -> `PtyRegistry::shutdown_blocking` -> `LspRegistry::shutdown_blocking` -> `ProcessRegistry::kill_all_blocking`; the Job Object (KILL_ON_JOB_CLOSE) covers crashes.

## Running the unit tests without a Windows machine
`lsp_frame.rs` and `search_core.rs` do not import Tauri. Put them in a scratch crate (`regex`, `ignore`, `globset`) via `#[path]` modules and run `cargo test`. (The whole app crate needs the WebKit/WebView2 toolchain and ~2 GB RAM just for the `windows` crate.)


# AGENT 09B-2 additions (end-to-end wiring pass)

## Changes in Rust
| file | change | why |
|---|---|---|
| `pty.rs` | `PtyOptions.utf8` (default true) + `utf8_startup_args()`; `TERM=xterm-256color` | UTF-8 PowerShell (`-NoExit -Command [Console]::OutputEncoding=...`, one argument without spaces so ConPTY quoting cannot break it) and cmd (`/K chcp 65001 >nul`, passed as 4 separate arguments). Skipped when the profile already has `-Command/-File/-EncodedCommand` or `/K /C /R`. `COLORTERM=truecolor`, `TERM_PROGRAM` were already set. |
| `search.rs` | `Gate`/`Permit`: at most `min(4, cores-1)` (>= 1) searches walk at once; others wait in a cancellation-aware condvar loop (40 ms poll). `MAX_ACTIVE = 8` registered searches remain the bound -> `EBUSY` | brief: "limited to min(4, cores-1) ... bounded + backpressure". A cancelled waiter returns immediately and still emits `search://done {cancelled}`. |
| `lsp_install.rs` | csharp-ls: `dotnet tool update --tool-path` when a valid install exists, `install` otherwise | brief: "update via dotnet tool update". |
| tests | `pty.rs::utf8_tests`, `search.rs::gate_tests` | pure logic |

No new crates in this pass.

## Verified here (toolchain available this time: rustc/cargo 1.100 on Linux, NO Tauri system libraries, NO Windows)
* Scratch crate with `#[path]` modules: `lsp_frame` (8 tests), `search_core` (9 tests), the new gate (3 tests) and PTY UTF-8 helper tests = 20/20 pass.
* **Not possible**: `cargo check` of the whole app (needs webkit2gtk / WebView2 toolchain + > 2 GB RAM for the `windows` crate). The edits made in this pass are small and use only std (`Mutex`, `Condvar`, `AtomicBool`, `Duration`) and `portable_pty::CommandBuilder::args`.

## Unverified assumptions of this pass (first things to check if the CI build fails)
1. `search.rs`: `Permit<'_>` borrows `reg` (an `Arc<SearchRegistry>` moved into the `spawn_blocking` closure) and is dropped before `reg.jobs` is locked mutably - borrowck is shared-only, should compile.
2. `pty.rs`: `cmd.args(Vec<String>)` right after `cmd.args(&o.args)` - both `IntoIterator<Item: AsRef<OsStr>>`.
3. `cmd.exe /K chcp 65001 >nul`: portable-pty builds the Windows command line from separate arguments; `>nul` has no space/quote so it is not quoted. If the shell prints `The system cannot find the file nul` or similar, switch to a single quoted argument or turn `terminal.forceUtf8` off.
4. PowerShell 5.1 `-NoExit -Command <script>` runs after the profile is loaded. PSReadLine behaviour with ConPTY was not tested.
5. Roslyn LS: package layout verified (`content/LanguageServer/win-x64/Microsoft.CodeAnalysis.LanguageServer.dll`, net9.0), version listing verified on nuget.org; **starting it and the protocol** are unverified.


# AGENT 09B-3 review notes

* No Rust changes were necessary in this pass. `pty.rs`, `lsp.rs`, `search.rs`, `lsp_install.rs` were re-read against the real crate APIs (portable-pty 0.9 `CommandBuilder`/`MasterPty`/`Child`, tokio `Child`, tauri 2 `State`/`AppHandle`/`async_runtime`). `cargo` is not installed in this sandbox, so nothing was compiled.
* Things to look at first if `cargo build` fails on CI (most to least likely): (1) trait-bound / `Send` complaints around `Box<dyn Child + Send + Sync>` moved into the PTY waiter thread; (2) `PtySize` copy semantics in `pty_resize`; (3) `zip` 2.x feature name `deflate`; (4) `FromUtf8Error::as_bytes` in `lsp.rs`; (5) unused-import warnings (not errors - the crate has no `deny(warnings)`).
* The frontend build runs inside `beforeBuildCommand`; an `npm run build` failure appears as `beforeBuildCommand ... failed` and the Rust part never starts (that is what happened on the first CI run).

## Agent 16
No Rust changes. Known gap that would need one: the generation MSBuild runs at normal process priority (`ProcessService.spawn` has no priority option; adding `BELOW_NORMAL_PRIORITY_CLASS` to the Windows spawn flags would be a one-line change in the spawn helper — not done, unverified without a toolchain).


## Agent 20
No `src-tauri` changes. The close flow stays in TypeScript (`platform/tauri/shell.ts` → `features/recovery/windowLifecycle.ts`): the handler calls `event.preventDefault()` and `win.destroy()` itself, which needs the existing `core:window:allow-destroy` capability (already used by the previous guard). Data lives under the existing appData/portable `data\` folder (`history\`, `recovery\`, `cleanup-report\`) via the generic fs commands.


## Agent 25B
No `src-tauri` change. The preview host is spawned through the existing `process_spawn` (raw stdout/stderr bytes, `killTreeOnExit` job object, `CREATE_NO_WINDOW` already applied in `process.rs`). Assumed: `SpawnOptions.env` is honoured (`DOTNET_DISABLE_GUI_ERRORS=1`) and `process_write_stdin` accepts binary frames (base64) — verify on device with the checklist (“XAML Preview (25B)”).


## Agent 27
No `src-tauri` change. Assumptions about the existing process commands: `spawn` with `killTreeOnExit:false` leaves GUI programs running after the IDE closes the handle; console programs started detached may open a console window (not verified — see checklist item 9); `which` resolves `.cmd` shims (e.g. `code.cmd`).


## Agent 29
One additive command, **`system_process_stats(pids: Vec<u32>) -> { cpuCount, procs: [{ pid, parent, name, cpu, workingSet, privateBytes }] }`** in `src-tauri/src/system.rs`, registered in `commands.rs`. It keeps its own `static STATS_SYS: OnceLock<Mutex<Option<System>>>` (so CPU deltas are independent of `system_memory`), refreshes processes with `ProcessRefreshKind::nothing().with_memory().with_cpu()` (same call shape as the existing `measure`, `sysinfo` features unchanged: `["system"]`), walks the tree below the given roots (≤ 256 processes) and returns flat rows. `cpu` is percent of ONE core; the first call after start returns 0. `privateBytes` = `Process::virtual_memory()` (commit charge on Windows — verify). **No thread count** (sysinfo has none on Windows). No new permissions needed (app commands). **Risk:** not compiled in this environment (no cargo): uses only APIs already used in this file plus `Process::cpu_usage`, `Process::virtual_memory`, `Process::name`, `System::process`; if the build fails, delete the command — the TypeScript side falls back to `SystemService.memory()` automatically.


## Agent 30
New module `src-tauri/src/update.rs` (+ `mod update;` in `lib.rs`, three entries in `commands.rs`, `lsp_install::download` made `pub(crate)`, and `JOB_OBJECT_LIMIT_BREAKAWAY_OK` added to the job's limit flags in `job.rs`). **Not compiled here (no cargo); ⏭ `cargo check` on the first CI run.**
* `update_download(url, dest, max_bytes) -> u64` — https-only, `dest` must be a `.zip` under `<data>/cache/updates/`; reuses the resumable `download()`; progress event `update://progress {received,total}`; one download at a time (`BUSY`), `update_cancel` sets a static flag; the size cap is enforced inside the progress callback (cancels and reports).
* `update_apply(staged_zip) -> log path` — extracts with the `zip` crate already in use (`enclosed_name`, no zip-slip), finds the exe at the root or in one sub-folder, writes `apply.ps1` (UTF-8 BOM) from a constant, starts `powershell.exe -File apply.ps1 …` with `CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP | CREATE_BREAKAWAY_FROM_JOB`; if the OS refuses the breakaway flag it retries without it (then the helper may be killed with the job when the app exits — checklist item 17). Non-Windows: returns an error.
* **Risk:** `job.rs` now allows breakaway for children created with the explicit flag. Nothing else in the code base passes that flag, so existing behaviour (kill-on-close for every descendant) is unchanged. Compile risk: `windows_sys::Win32::System::JobObjects::JOB_OBJECT_LIMIT_BREAKAWAY_OK` (feature `Win32_System_JobObjects` is already enabled).
* The SHA-256 check is done in TypeScript with `certutil -hashfile` (no new crate).
