# TAURI_HANDOFF — desktop-readiness audit (agent 8 → agent 9)

> **Historical document.** Demo workspaces, simulated browser backends, `#/dev/*` pages and ad-hoc check scripts mentioned below no longer exist; see `docs/BUILD.md` and `npm run verify` for the current way to check the product.

Everything in the web build talks to the OS only through `src/platform/types.ts` (`Platform`). The web preview implements it in `src/platform/web/*`; `src/platform/tauri/` is the stub to fill in. `getPlatform()` (`src/platform/index.ts`) picks the implementation; `platform.system.capabilities` (`nativeFs/nativePty/nativeLsp`) switches off every demo-only UI (e.g. “Open demo workspace”, the preview-only process numbers).

## 1. Rust command surface per service interface
| Interface | Commands / events to implement | Notes |
|---|---|---|
| `FileSystemService` | `fs_read_bytes`, `fs_write_bytes(atomic)`, `fs_stat`, `fs_read_dir`, `fs_mkdir(recursive)`, `fs_remove(recursive,toTrash)`, `fs_rename`, `fs_copy`, `fs_watch(root, ignore[])` → event `fs://changes` (batches, ≥50 ms coalescing, `FsChange[]`) + `fs_unwatch` | paths use `/` in the web layer; convert at the boundary (`platform/path.ts`). Atomic write = temp file + rename. Power Save: honour a future `depth/expanded-only` watch option (not in the interface yet — see §3). |
| `ProcessService` | `process_spawn` → `{id,pid}`, `process_write`, `process_kill(tree)` (Job Object / `taskkill /T`), events `process://stdout|stderr|exit` (raw bytes; the decoder falls back to OEM code pages), `process_which`, `process_run(timeout)` | `ProcessHandle.pid` feeds Services/memory. |
| `PtyService` | `pty_create(shell,args,cwd,env,cols,rows)` (ConPTY via `portable-pty`), `pty_write`, `pty_resize`, `pty_kill`, events `pty://data|exit`, `pty_detect_shells` (pwsh, powershell, cmd, Git Bash, WSL) | user-defined profiles live in the store key `terminal.customProfiles` and are merged in `loadShells()`. |
| `LanguageServerHost` | `lsp_start(LanguageServerLaunch)`, `lsp_send`, `lsp_stop`, events `lsp://message|log|exit` | Content-Length framing is the host's job. `env` carries `KEKENIK_LS_MEMORY_CAP_MB` and `DOTNET_GCConserveMemory=7` (agent 8): the host may add a Job Object memory limit. |
| `SearchService` | `search_find(query)` streaming batches + `search_cancel`, `search_list_files` | honour `maxFileSize`, UTF-16 columns, Persian-variant character classes, `AbortSignal` within ~50 ms. |
| `SystemService` | `system_info` (`appDataDir` = portable data dir next to the exe), `system_memory` (`appBytes` = WebView2 + Rust working set, `childBytes` keyed by **PID string**, `totalBytes`, `freeBytes`), `system_env`, `open_external`, `reveal_in_explorer` | `memory()` is polled by `ResourceMonitor` every 5 s (popup open) / 30 s (otherwise) / never while hidden. |
| `DialogService` | `pick_folder`, `pick_file(filters)`, `save_as` | the web version uses `window.prompt` (see §4). |
| `WindowService` | min/max/close/is_maximized/title + `window://maximized` event | save geometry with `src/app/windowState.ts` (`loadWindowState()` before show, `saveWindowState()` on move/resize; key `window.state`). |
| `HttpService` | `http_request` (reqwest, CORS-free, timeout) | used by NuGet and (optionally) Clone. |
| `KeyValueStore` | `store_get/set/delete` backed by JSON files in `appDataDir` (atomic) | keys in use: `settings` (app layer, `{schemaVersion, values}`), `settings.ws:<root>` (workspace layer), `keymap.overrides`, `layout`, `workspace:<hash>` (sessions, LRU-capped to ~2 MB by `state/sessionCap.ts`), `workspace:last`, `sessions.index`, `window.state`, `editor.liveTemplates`, `templates.overrides`, `terminal.customProfiles`, `editor.colorOverrides`, `recentWorkspaces`, `newSolution.lastLocation`. Never store secrets (the settings store refuses secret-looking keys). |

## 2. Where demo/simulated backends are swapped
See Appendix B for the generated file list. The rule: **delete nothing in `platform/web/sim*`** (it is the preview backend); the Tauri platform simply does not construct it.
- `platform/web/simDotnet.ts`, `simulatedShell.ts`, `fakeProcess.ts`, `simRegistry.ts` — simulated `dotnet`, shell, processes and fake child-process memory (`simRegistry.trim()` is used by Free Memory *only when `!capabilities.nativeFs`*).
- `features/git/fake/FakeGitService.ts` — replaced by `CliGitService` automatically when `nativeFs`.
- `features/lsp/demo/*` + `platform/web/demoLsp.ts` — demo language server (worker); native uses the `native` transport.
- `app/services.ts#startServices` seeds the sample workspace only when `!nativeFs`.
- `features/resources/monitor.ts#labelOf` and `resourceActions.ts#freeMemory` contain two guarded `// DEMO` imports of `platform/web/simRegistry`.

## 3. Integration points added by agent 8
- **Settings folder**: action `app.openSettingsFolder` → `system.revealInOsExplorer(appDataDir)`.
- **Settings export/import** use Blob download / `<input type=file>` (browser). Replace with `dialog.saveAs` + `fs.writeBytes` / `dialog.pickFile` + `fs.readBytes` (same for Keymap and Live Templates export/import) — grep `createObjectURL`.
- **Power Save**: FS-watcher breadth is *not* implemented (needs `fs.watch` options). Proposed interface change: `watch(root, cb, { ignore, expandedOnly?: string[] })`.
- **Drop / CLI**: `openFromArgs(args)` and `installDropHandler()` exist (agent 4). WebView2 does not expose `File.path`; use Tauri's `onDragDropEvent` and call `openWorkspace(path)`.
- **Single-instance / recents**: `useRecentWorkspaces` is updated by `installRecentTracker()`; jump-list integration is optional.
- **Window title**: `WindowService.setTitle` is not yet called from the workspace store (nice-to-have).

## 4. WebView2 caveats
- No `window.prompt` / `confirm` / `alert` — Appendix D lists the call sites (`platform/web/system.ts` is the only production one; it is replaced by native dialogs). In-app confirms use `confirmDialog` (React).
- Dropped files have no path (see above). Clipboard: `navigator.clipboard` needs a user gesture + secure context; `tauri://localhost` qualifies, but add the clipboard plugin as fallback for context-menu “Copy Path”.
- `ResizeObserver`: callbacks are rAF-coalesced (`core/observe.ts`); “loop limit exceeded” errors are ignored by the global handler.
- `document.hidden`: WebView2 raises `visibilitychange` on minimize; every timer in the app uses `setVisibleInterval`/`onVisibilityChange`, so minimized == paused.
- Interface zoom uses CSS `zoom` on `<html>` (`appearance.zoom`); if hit-testing misbehaves in Monaco use `webview.set_zoom` instead.
- Browser-reserved shortcuts (Ctrl+Tab, F5, F12, Ctrl+W …): set `AreBrowserAcceleratorKeysEnabled = false`.
- Fonts are bundled (`src/assets/fonts`, woff2) — no remote fonts.

## 5. CSP
```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:;
style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:;
connect-src 'self' ipc: http://ipc.localhost https://api.nuget.org https://*.nuget.org;
```
No remote scripts anywhere. **The shipped `dist/index.html` is a single inlined file (template contract)** → inline `<script>` needs `'unsafe-inline'`/a hash. For the desktop build use a multi-chunk build (see `scripts/vite.report.config.mjs` — same sources, no singlefile plugin), which also gives real code-splitting and removes the need for `'unsafe-inline'` scripts. Monaco's editor worker is inlined as a blob → `worker-src blob:`.

## 6. Checklist for agent 9
- [ ] Implement every command in §1; keep `PtyHandle.pid`, `ProcessHandle.pid`, `memory().childBytes` keyed by PID string.
- [ ] Honour `LanguageServerLaunch.env` and (optionally) enforce `KEKENIK_LS_MEMORY_CAP_MB`.
- [ ] Window state load/save, maximize event, title.
- [ ] Replace Blob/`<input>` import-export with native dialogs (§3).
- [ ] CSP + multi-chunk build + `AreBrowserAcceleratorKeysEnabled=false`.
- [ ] Context-menu polish pass over Appendix C (native menus are NOT required; check focus/blur and right-click on Windows touch/pen).
- [ ] Verify `node scripts/check-bundle.mjs` after your changes (initial JS < 350 KB gzip).
- [ ] Run `node scripts/smoke-ui.mjs` (needs `npm i --no-save jsdom`) as a quick UI regression check.

## Appendix A — Platform service usage (generated)

- **platform.fs**: app/services.ts features/run/actions.ts features/run/openLink.ts features/tests/TestsPanel.tsx features/editor/service/session.ts features/editor/service/documents.ts features/editor/service/externalChanges.ts features/editor/service/saveService.ts features/project/dev/ProjectDev.tsx features/search/find/replace.ts features/search/PreviewPane.tsx features/search/providers/typeIndex.ts features/welcome/newProject.ts features/lsp/LanguageServerManager.ts features/terminal/register.ts features/git/fake/fakeWorktree.ts features/git/fake/FakeGitService.ts features/git/dialogs/MergeDialog.tsx features/git/controller.ts features/git/cli/CliGitService.ts features/git/register.ts features/git/diffSources.ts features/settings/pages/EditorPages.tsx features/nuget/nugetApi.ts features/nuget/nugetService.ts features/dotnet/service.ts 
- **platform.process**: features/project/newItem.ts features/welcome/newProject.ts features/lsp/LanguageServerManager.ts features/git/cli/runner.ts features/settings/pages/ToolPages.tsx features/dotnet/service.ts features/dotnet/taskRunner.ts 
- **platform.pty**: features/terminal/terminalStore.ts features/settings/pages/ToolPages.tsx features/dotnet/dev/DotnetDev.tsx 
- **platform.lsp**: features/lsp/LanguageServerManager.ts 
- **platform.search**: features/search/find/findStore.ts features/search/panels/todoStore.ts features/search/providers/textProvider.ts 
- **platform.system**: app/services.ts features/run/RunPanel.tsx features/run/openLink.ts features/run/runService.ts features/project/newItem.ts features/statusbar/widgets.tsx features/welcome/NewSolutionDialog.tsx features/welcome/WelcomeScreen.tsx features/lsp/LanguageServerManager.ts features/explorer/PackagesView.tsx features/explorer/commands.ts features/explorer/menus.ts features/terminal/xtermView.ts features/terminal/terminalStore.ts features/build/BuildPanel.tsx features/about/register.ts features/git/dialogs/InitCloneDialogs.tsx features/git/controller.ts features/settings/pages/SystemPages.tsx features/nuget/NuGetPanel.tsx features/services/servicesStore.ts 
- **platform.dialog**: app/coreActions.ts features/welcome/NewSolutionDialog.tsx features/git/dialogs/InitCloneDialogs.tsx features/settings/SettingsForm.tsx 
- **platform.window**: app/windowState.ts shell/MainToolbar.tsx shell/toolbarWidgets.tsx features/search/register.ts 
- **platform.http**: features/nuget/nugetApi.ts 
- **platform.store**: app/services.ts app/startup.ts state/persist.ts state/settings.store.ts features/editor/service/session.ts features/editor/register.ts features/project/session.ts features/welcome/NewSolutionDialog.tsx features/terminal/terminalStore.ts features/git/ui/BranchesPopup.tsx features/git/ops.tsx features/settings/pages/ToolPages.tsx features/settings/pages/EditorPages.tsx features/settings/pages/TemplatesPages.tsx 

## Appendix B — Simulated / DEMO code (generated)

- `src/platform/web/simulatedShell.ts`
- `src/platform/web/index.ts`
- `src/platform/web/system.ts`
- `src/platform/web/simRegistry.ts`
- `src/platform/web/simDotnet.ts`
- `src/platform/web/demoLsp.ts`
- `src/features/run/actions.ts`
- `src/features/search/dev/KeymapDev.tsx`
- `src/features/resources/monitor.ts`
- `src/features/resources/resourceActions.ts`
- `src/features/lsp/demo/demoAnalysis.ts`
- `src/features/lsp/demo/DemoTransport.ts`
- `src/features/lsp/demo/demoServer.worker.ts`
- `src/features/lsp/demo/demoText.ts`
- `src/features/lsp/profiles/demo.ts`
- `src/features/terminal/register.ts`
- `src/features/terminal/terminalStore.ts`
- `src/features/build/BuildPanel.tsx`
- `src/features/git/fake/fakeData.ts`
- `src/features/git/fake/FakeGitService.ts`
- `src/features/git/types.ts`
- `src/features/git/ui/VcsWidget.tsx`
- `src/features/git/log/GitPanel.tsx`
- `src/features/git/controller.ts`
- `src/features/nuget/nugetMock.ts`
- `src/features/dotnet/dev/DotnetDev.tsx`

## Appendix C — onContextMenu / context-menu sites for the polish pass (generated)

- `src/app/DevUi.tsx:85`
- `src/app/DevUi.tsx:99`
- `src/features/editor/ui/MonacoHost.tsx:101`
- `src/features/editor/ui/MonacoHost.tsx:99`
- `src/features/editor/ui/TabStrip.tsx:139`
- `src/features/editor/ui/TabStrip.tsx:195`
- `src/features/editor/ui/TabStrip.tsx:22`
- `src/features/editor/ui/TabStrip.tsx:25`
- `src/features/editor/ui/TabStrip.tsx:54`
- `src/features/explorer/ExplorerPanel.tsx:130`
- `src/features/explorer/ExplorerPanel.tsx:134`
- `src/features/explorer/ExplorerPanel.tsx:194`
- `src/features/explorer/PackagesView.tsx:56`
- `src/features/explorer/PackagesView.tsx:58`
- `src/features/explorer/PackagesView.tsx:68`
- `src/features/git/commit/ChangesTree.tsx:136`
- `src/features/git/commit/ChangesTree.tsx:140`
- `src/features/git/editor/gutter.ts:67`
- `src/features/git/log/LogView.tsx:121`
- `src/features/git/log/LogView.tsx:97`
- `src/features/git/log/RefsTree.tsx:33`
- `src/features/git/log/RefsTree.tsx:42`
- `src/features/git/log/RefsTree.tsx:46`
- `src/features/git/log/RefsTree.tsx:52`
- `src/features/git/ui/BranchesPopup.tsx:81`
- `src/features/terminal/TerminalPanel.tsx:156`
- `src/features/terminal/TerminalPanel.tsx:71`
- `src/features/terminal/TerminalPanel.tsx:84`
- `src/features/welcome/WelcomeScreen.tsx:50`
- `src/features/welcome/WelcomeScreen.tsx:86`
- `src/shell/MainToolbar.tsx:19`
- `src/shell/StatusBar.tsx:11`
- `src/shell/StatusBar.tsx:15`
- `src/shell/StatusBar.tsx:18`
- `src/shell/StatusBar.tsx:24`
- `src/shell/StatusBar.tsx:45`
- `src/shell/StatusBar.tsx:46`
- `src/shell/ToolStripe.tsx:62`
- `src/shell/ToolStripe.tsx:67`
- `src/ui/Tabs.tsx:128`
- `src/ui/Tabs.tsx:24`
- `src/ui/Tabs.tsx:33`
- `src/ui/VirtualTree.tsx:108`
- `src/ui/VirtualTree.tsx:241`
- `src/ui/VirtualTree.tsx:249`
- `src/ui/VirtualTree.tsx:410`
- `src/ui/VirtualTree.tsx:55`

## Appendix D — browser-only dialogs that must not reach WebView2 (generated)

- `src/platform/web/simulatedShell.ts:101`
- `src/platform/web/system.ts:36`
- `src/platform/web/system.ts:39`
- `src/platform/web/system.ts:42`


## 10A additions (desktop dependencies discovered while finishing the web preview)

- `SystemService.openExternal(url)` must accept `file:///C:/path` URLs (Explorer ▸ Open With ▸ System Default Application) and open them with the OS shell association; the web preview cannot.
- `ProcessService` must run the real `dotnet test <target> --list-tests` (Unit Tests ▸ Discover) — the parser expects the indented names below “The following Tests are available:” — and `--filter "FullyQualifiedName=A|FullyQualifiedName~B"` for per-test runs. The TRX path is unchanged.
- `PtyService`: hidden-terminal trimming and WebGL release are renderer-side only; no native change, but check WebView2 WebGL context limits when many terminals are open.
- Legacy csproj sync (`features/project/legacySync.ts`) relies on `FileSystemService.rename/remove` completing before it reads the project; native implementations must resolve the promise only after the OS operation finishes. Rename events from the native watcher must not trigger a second rewrite (the edit is idempotent: it only matches the old path).
- Windows-1256 saves now substitute ی/ک (see D113); the native `writeBytes` needs no change.
- *(10A-2)* Create Patch… uses `DialogService.saveAs` + `FileSystemService.writeBytes({atomic:true})`; Copy Patch and Compare with Clipboard use `navigator.clipboard` (WebView2 allows it in secure contexts; if the desktop shell blocks `readText`, expose a `SystemService.readClipboardText()` — additive). The patch itself is built in TypeScript (no Rust needed).
- *(10A-2)* Show Members starts the language server on first expand of a `.cs` file (same lazy start as opening a file); no extra native work.
- *(10A-2)* `memory.hiddenScrollback` / idle sweep: renderer-side only.

## 10B additions
- **Terminal split** needs nothing new: each pane calls `pty_create` independently and has its own `pty_resize`/`pty_write`/`pty_kill`. Make sure the Rust side tolerates several concurrent PTYs per window (up to ~4 per tab plus other tabs) and cleans them up when the webview reloads.
- **Create Patch…** uses `DialogService.saveAs`; the browser preview cannot show it (headless Chromium has none), so the first desktop run should confirm the default file name `*.patch` and UTF-8 without BOM.
- **Fixed overlays:** the webview must not scale the document with CSS `zoom`/`transform` on `html`/`body`; Monaco's fixed overflow widgets (suggest/hover) use viewport coordinates (see DECISIONS 10B-D1).

## 10C additions
- **Hunk staging** runs `git apply --cached --recount --whitespace=nowarn <repo>/.git/KEKENIK_PATCH` through `ProcessService.run` (`CliGitService`, op `applyPatch`). Needs only a working `git` on PATH and write access to the git dir (already required by the commit-message file). On the first desktop run, confirm with a CRLF file and a file whose path contains Persian characters (the patch is UTF-8, no BOM; paths are not quoted — if git quotes them (`core.quotePath`), switch to `-z`-safe `diff --git` headers).
- No other desktop needs. The hover-delegate fix is browser-agnostic (WebView2 included).


## AGENT 09B update (the 09A record above is kept as history)
`pty`, `lsp` and `search` are now native (`src/platform/tauri/{pty,lsp,search}.ts`, `src-tauri/src/{pty,lsp,lsp_frame,lsp_install,search,search_core}.rs`); `system.capabilities` = `{nativeFs, nativePty, nativeLsp}` all `true`; the temporary demo delegation (D-09A-18) is gone. See docs/PROGRESS.md "AGENT 09B COMPLETION" and docs/RUST_NOTES.md for commands and events. `platform.lsp.provisioner` (optional) is new in `types.ts`.

## Agent 10D update
No new Rust commands. Things the desktop build must keep working (all verified only by code reading — retest on Windows): `dialog_pick_file` with the filters `sln, slnx, slnf, csproj, fsproj, vbproj` and an `All files (*)` filter (Welcome ▸ Open); `process_spawn` stdout/stderr events routed through `NativeProcess.onStdout/onStderr` (must be called on the handle — `this.out`); `process_which dotnet`.

## Agent 10E update
No new Rust commands. (1) `src-tauri/src/lsp_frame.rs` must not add `params:null`; the TypeScript peer no longer sends it, but a defensive strip of `"params":null` in outgoing frames is cheap if the framing layer already parses JSON. (2) `DotnetService.exec` output lines for `dotnet msbuild`/`build` must be passed through **unmodified** (no ANSI, one diagnostic per line): the XAML root-cause detection parses `file(line,col): error|warning MC####: …`. Desktop retest only.

## Agent 10F update
No new Rust commands. Retest only: with the real Roslyn server the diagnostics `tags` of ordinary errors/warnings must no longer cause strike-through (TypeScript now whitelists tags 1 and 2). If `textDocument/diagnostic` results carry other tag numbers, they are ignored by design (D10F-1). Data-tip behaviour is pure frontend; netcoredbg `evaluate` with `context: "hover"` must answer within ~1 s (otherwise the tip simply appears late).


## Agent 10G additions
- ⏭ External diff tool from the Git window (`externalTools.compare` with `{ path }`) uses the same `NativeProcess` spawn as every external tool: verify with WinMerge / Beyond Compare on Windows (argument templates are user-defined).
- ⏭ Scratch build diagnostics reach the Problems window only from a real `dotnet run` (`startCustomRun` → `parseDiagnostic`); no new Rust command is needed.
- ⏭ `git apply --cached --recount` (used by Stage/Unstage Hunks) is spawned through the existing git runner; ensure `.git/KEKENIK_PATCH` is writable (already required by Stage Hunks).


## 10H additions (icon)
* `src-tauri/icons/` now holds the new artwork: `icon.png` (512), `32x32`, `64x64`, `128x128`, `128x128@2x`, `icon.ico` (16–256), `icon.icns`, `Square*Logo.png`, `StoreLogo.png`. `tauri.conf.json > bundle.icon` = icon.png, 32/64/128/128@2x, icon.icns, icon.ico. If a different mark is supplied later, regenerate from `packaging/icon-source.png` (1024²) with `npx tauri icon packaging/icon-source.png` on a machine with the Tauri CLI, or the ImageMagick commands in DECISIONS ▸ D10H-1.
* The window created from Rust (`create: false` in config) takes the default window icon from the bundle list — no Rust change was needed. Check on Windows: exe icon in Explorer, taskbar, Alt-Tab, title bar (React `AppMark`).

## 10I additions (multi-line Find)
- `SearchQuery.multiline?: boolean` must be forwarded as `multiline` in the `search_start` request (`src/platform/tauri/search.ts` builds the request — add the field when the Rust side supports it). Rust (`src-tauri/src/search_core.rs`, `LineMatcher`) is line-based: for `multiline == true` read the whole file (still bounded by `maxFileSize`), fold CRLF→LF, compile with `(?m)`, report `line`/`column` of the match start (1-based, same column unit as today), `length` = length of the folded match, `preview` = the first line of the match. The pattern already arrives as a regex (`isRegex: true`) with raw LF characters or `\n`; `\r\n` has been normalised to `\n` by the TypeScript side. Until implemented, multi-line patterns find nothing in the desktop build.

## Agent 10J additions (⏭)

* **Rebuild `tools/XamlPreviewHost` before shipping** — three source changes were never compiled here: `Host/CatalogDump.cs` (+ `--dump-catalog` branch and `TaskScheduler.UnobservedTaskException` handler in `Program.cs`), and `XamlLoader.TryIgnoreOffendingProperty` (property-level recovery). If CI reports a compile error, the only affected features are the reflection catalog and the recovery; the rest of the host is unchanged. The TS client needs no protocol change (the dump is a separate process invocation: `XamlPreviewHost.exe --dump-catalog <file> [--assembly <dll>]…`, exit 0 ok / 1 failure / 2 usage, writes `CatalogFile` JSON; `platform.process.run` and `platform.system.info().appDataDir` are the only Platform members used).
* **Restore assistant** uses `BuildService.run({kind:'restore'})` (real `dotnet`), `workspace/didChangeWatchedFiles` and a repeated `solution/open`: verify against real Roslyn (checklist 10J-1).
* **Roslyn semantic tokens** are range-only: verify Rider-style colours appear (checklist 10J-2).


## Agent 11 additions (editing intelligence)
No Rust or Platform-contract changes (docs/PLATFORM_CONTRACT.md unchanged). Everything is TypeScript on top of the existing single Roslyn process.
Needs the real desktop + real `Microsoft.CodeAnalysis.LanguageServer` run (the agent sandbox only has the protocol emulation `tools/e2e/fakeRoslyn.ts`):
- `textDocument/completion` + `completionItem/resolve` for override items must return the `roslyn.client.completionComplexEdit` command (args `[TextDocumentIdentifier, TextEdit, isSnippetString, newPositionOffset|-1]`). Source: dotnet/roslyn `CompletionResultFactory.cs`. Client capability `completionList.itemDefaults` (editRange/commitCharacters/insertTextFormat) is already advertised.
- Resolved `documentation` should start with a ```csharp signature block for parentheses/generic detection (otherwise: caret inside `()` and no `<>` for generic methods).
- `textDocument/onTypeFormatting` must be advertised by the server (`firstTriggerCharacter: ';'`, `moreTriggerCharacter: ['}', '\n']`); only `;` and `}` are requested for C#.
- Retest checklist: WPF `App.xaml.cs` → `override ons` ⏎ / ⇥ / click → expected text in docs/EDITOR_INTELLIGENCE_PLAN.md; `Refre`⏎, `CreateWi`⏎, `List`⏎, `new Dictio`⏎; type `var result=CalculateValue( 10,20 );`; Enter after `class A {`.
