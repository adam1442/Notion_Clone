# Windows test checklist (Kekenik Code portable, Windows 10 x64)

Everything below needs a real Windows run; none of it could be executed while writing the code (Linux sandbox).
Mark each line ✅ / ❌ and send `data\logs\kekenik.log` + the Output ▸ "Language Server" log + the failing step number back. Test on the weak laptop if possible.
Prerequisites: .NET SDK 9 (and optionally 8), Git for Windows, PowerShell 7 (optional). Use the zip from the `build-windows-portable` workflow.

## 1. First launch and WebView2
1. [ ] Unzip to `D:\kk` (writable) and start `KekenikCode.exe`: window appears < 5 s, no console window, `data\` is created next to the exe.
2. [ ] Close, copy the folder to `C:\Program Files\kk` (read-only): the app falls back to `%APPDATA%\KekenikCode`, About shows "not portable".
3. [ ] On a PC without WebView2: a clear message box with the download link (not a blank window).
4. [ ] Title bar: drag, double-click maximize, Win+arrows snap, resize from all edges, minimize/restore, DPI 100/125/150 % crisp text.
5. [ ] Right-click in the toolbar/empty areas: **no** Edge menu ("Back / Refresh / Inspect") anywhere; F5, Ctrl+R, Ctrl+scroll do nothing.

## 2. Open solution / project / folder
6. [ ] Welcome ▸ Open: `.sln`, `.csproj`, plain folder; Explorer tree appears, projects/packages nodes load.
7. [ ] Drag a folder / `.sln` from Windows Explorer onto the window: it opens. Drag a `.cs` file while a project is open: it opens as a tab.
8. [ ] `KekenikCode.exe C:\path\App.sln` while the app runs: **no second window**, the running one opens it and comes to the front.
9. [ ] Create/rename/delete a file in Windows Explorer: the Explorer panel updates within ~1 s. Delete 5 000 files at once: no freeze (watcher overflow shows a toast and rescans).
10. [ ] Persian names: folder `پروژه`, file `سلام.cs`: shown correctly, opens, saves, renames, appears in Find in Files, Git status.
11. [ ] A path longer than 260 characters: opens, or a clear error toast (not a silent failure).

## 3. Language server
12. [ ] Settings ▸ Language Servers: both servers "not installed" with working buttons. With the .NET SDK missing, "Install csharp-ls" shows the ".NET SDK not found" message with a download button.
13. [ ] "Install" csharp-ls: progress text, log lines in Output ▸ Language Server, ends with a notification; `data\tools\csharp-ls\csharp-ls.exe` exists. "Update" works (runs `dotnet tool update`).
14. [ ] Roslyn: open a `.cs` file with `lsp.autoInstall` on: status bar shows "Downloading … MB", then starting → ready. `data\tools\roslyn-ls\<version>\` exists. Cancel mid-download, retry: it resumes.
15. [ ] Turn auto-install off, delete `data\tools`, open a `.cs` file: the **"Install … now?"** notification appears (Install / Select server folder…).
16. [ ] "Select server folder…" with a folder that has no dll: clear error. With a valid folder: path stored, server starts.
17. [ ] Completion (Ctrl+Space and while typing), hover, go to definition, find usages, diagnostics squiggles, **rename (F2)** across two files, Optimize Usings, Format. ⏭ Roslyn custom methods (`workspace/projectInitializationComplete`, `_roslyn_projectNeedsRestore`, `solution/open`) are unverified: note anything that never reaches "ready".
18. [ ] Open a project that is not restored: the "restore needed" prompt appears; restoring makes diagnostics appear.
19. [ ] Kill `dotnet.exe` of the server in Task Manager: toast/status shows a restart (max 3 retries with back-off), then a "Restart" button. "Restart Language Server" works.
20. [ ] Memory cap: Settings memory cap 800 → restart; Task Manager: server working set stays < ~900 MB on a mid-sized solution. Overriding `DOTNET_GCgen0MaxBudget=` (empty) in "Extra server environment" removes it (visible with `lsp.traceTraffic`/Process Explorer environment tab).
21. [ ] Persian/emoji in a string literal and a comment: completion offsets and squiggles are on the right characters (UTF-16 columns), file round-trips as UTF-8 without BOM changes.

## 4. Terminal
22. [ ] New terminal: PowerShell 7 / Windows PowerShell / cmd / Git Bash / WSL (those installed) appear in the profile list. Colors, `TERM=xterm-256color` (`echo $env:TERM` / `echo $TERM`), cursor keys, Ctrl+C, history.
23. [ ] Persian output renders (`"سلام"`; in cmd `echo سلام`) with "Force UTF-8" on; with it off the difference is visible (document which).
24. [ ] Resize the panel and window: `mode con` / `tput cols` follows; no garbage. 2 000 lines of output (`dir /s C:\Windows`) stays responsive.
25. [ ] Split, rename, close tab; `exit` shows "[Process exited with code 0]". "Kill" ends the shell. 16+ terminals: friendly limit message.
26. [ ] Closing the app with 3 terminals open leaves **no** `pwsh/cmd/conhost/OpenConsole` processes.

## 5. Run / Build / dotnet
27. [ ] Console app: Run streams output live; Stop ends it **and its children** (check Task Manager: no `dotnet.exe`/app exe left).
28. [ ] ASP.NET app: Run shows "Now listening on …", link is clickable; Stop frees the port.
29. [ ] Build with an error and a warning: Build tool window lists them with file:line, double-click / Problems jumps to the source. (Build uses `-tl:off` plain output.)
30. [ ] Build while the app is running (locked `bin\*.dll`): a readable error, not a crash.
31. [ ] `dotnet` missing from PATH (rename temporarily): Run/Build shows "dotnet not found" with a link to Settings, no spinner forever.

## 6. Git
32. [ ] Status/Commit window shows changes; stage hunks; commit (Persian message), amend; branch create/checkout; Log window with graph; push/pull against a local bare repo.
33. [ ] `git` missing: clear toast + Settings ▸ Git "Test git executable".
34. [ ] During a large checkout no `git.exe` zombies after closing the app.

## 7. Search
35. [ ] Find in Files on a large repo (≥ 50 000 files, e.g. dotnet/runtime): first results < 1 s, UI never freezes, cancel (Esc / new query) stops within ~100 ms, `bin/obj/node_modules/.git` skipped, `.gitignore` toggle works, result cap message at 20 000.
36. [ ] Regex, case, whole word, include/exclude globs; matches in a Persian line and in a line with emoji highlight the exact characters. A file > 2 MB and a binary file are skipped.
37. [ ] Go to File (Ctrl+Shift+N) lists files of a big solution instantly; Search Everywhere works.

## 8. Memory
38. [ ] Status bar memory indicator shows app + children (language server, shells). "Free Memory" lowers it; "Restart Language Server" brings the server RSS back down.
39. [ ] 30 min idle with solution + server + 2 terminals: app < 600 MB total on the weak laptop (note actual numbers).

## 9. Context menus (also see `#/dev/menus` in a dev build)
40. [ ] Right-click: editor, tab, breadcrumbs, gutter, Explorer (solution / project / folder / file / package), tool-window header, stripe button, terminal tab and body, Problems / Build rows, Run console, Find results, Git log / changes / branches, status bar widgets, Welcome recent list: each opens one polished menu, Esc closes, focus returns.
41. [ ] Shift+F10 and the Menu key open the menu of the focused row/tab/field; Alt+letter activates a mnemonic; underlines appear with Alt.
42. [ ] Menu longer than the screen (Settings gear at 150 % DPI on a 768 px screen): chevrons scroll it. Submenu near the right/bottom edge flips.
43. [ ] Text fields (search box, settings inputs): custom Cut / Copy / Paste / Select All. **Paste**: the first Paste may show a WebView2 clipboard permission prompt - note it; if blocked the toast says to use Ctrl+V.
44. [ ] Alt-tab away while a menu is open: it closes.

## 10. Exit hygiene
45. [ ] Start a run + terminal + language server, then end `KekenikCode.exe` with Task Manager ("End task"): within seconds **no** `dotnet.exe`, `git.exe`, shell or server processes remain (Job Object).
46. [ ] Normal close with unsaved files: confirmation dialog; after "Exit" nothing remains in Task Manager. Re-open: session restore brings back tabs, layout, terminals' profiles.

## 11. Added by 09B-3
* [ ] Search Everywhere (double Shift): right-click a file row -> Open / Copy File Name / Copy Path / Reveal in File Manager work; right-click does NOT open the file by itself.
* [ ] Right-click in Settings text fields, the Find box and the terminal: custom menu (never the WebView2 menu); Paste works (if WebView2 blocks clipboard reads you get the "Clipboard access was blocked" toast and Ctrl+V still works).
* [ ] The CI run passes the "Check module name collisions" step and the Vite build (regression test for the `ContextMenuHost` error).



## Agent 10D additions
1. Welcome ▸ Open → file dialog → pick a .slnx → workspace opens. Welcome ▸ Open Folder works.
2. File ▸ New Solution (Console) → no “reading 'out'” error; steps show ✓; Program.cs opens.
3. With a solution open: right-click `tests` ▸ New Project… → location is `<sln>/tests`; the project appears under a `tests` solution folder. Also try the “Solution folder” select.
4. Run a WPF project: Build window shows the build; the app starts; Run panel shows the process output (no “Build cancelled”).
5. Introduce `int x = "a";` in a .cs file: red squiggle + Problems entry within a few seconds after the server is ready.
6. Settings ▸ Tools ▸ Terminal: change font family/size/line height — open terminals update.
7. Settings ▸ Editor ▸ Color Scheme: change “Class” color → editor updates immediately; Reset restores.

## 15A / 15B debugger — 15A items below are still unverified; 15B items are at the end of this file
The current 15A handoff does not launch netcoredbg. None of the following is verified; these are acceptance tests for the next implementation, not claims of success.
- [ ] Install/locate MIT netcoredbg; test configured path, portable tools, PATH and common folders, invalid executable, 5-second version timeout, manual browse/save, Unicode installation path and release link. Confirm SDK/runtime and architecture warnings.
- [ ] Console project with portable PDB: build Debug, set gutter breakpoint, launch; confirm initialized → setBreakpoints → configurationDone trace and stop on the correct line. Inspect Locals with a nested object and Persian text; step over/into/out, pause/continue and run to cursor. Test input with integrated terminal; record netcoredbg console/stdin behavior and PID.
- [ ] ASP.NET project: breakpoint in a request handler, launch and make HTTP request; confirm output URL detection and browser action. WPF project: breakpoint in click handler, launch and click.
- [ ] Attach to a running dotnet process and stop without unexpectedly terminating a process when detach is requested; check attach permissions and process list.
- [ ] Stop and restart during build, startup, running and paused; close workspace and application; inspect Task Manager for orphan adapter/debuggee. Check transport kill is bounded and sends no LSP shutdown messages to DAP.
- [ ] Project in a Persian Unicode path; check case-insensitive drive-letter and extended-length path mapping; breakpoint in a closed file survives reopening and editing, and late verification updates correctly.
- [ ] Multiple target frameworks: explicit configuration framework and chooser; build errors abort launch. Test apphost and dotnet DLL launch against actual adapter argument semantics.
- [ ] Conditional/hit-count/log breakpoint UI is not in 15A; do not assume support until 15B implements capability gating. Trace logging must warn that logs may contain sensitive data.

### Continued 15A — first implementation awaiting Windows verification
- [ ] Confirm initialize response followed immediately by initialized is accepted; verify launch uses configured dotnet executable and DLL first argument, then setBreakpoints/configurationDone. Save DAP trace with sensitive values removed.
- [ ] Confirm stop while building, spawning, starting, running and paused never leaves netcoredbg or the debuggee behind; adapter disposal uses `lsp_dispose`, not LSP shutdown. Measure worst-case delay, including a hung adapter. Test normal adapter termination and crashes.
- [ ] Confirm a breakpoint moved by line insertion persists in the correct workspace and maps to the adapter's adjusted line; test multiple editor groups, disabled breakpoints, closed files and breakpoint verification after module load.
- [ ] Test stepping shortcuts and F8/Shift+F8 conflict resolution while paused vs idle; test restart and run-to-cursor on conditional/existing breakpoints. Check stack frame paging, lazy scopes, variable edit, source-less frames and Persian strings.
- [ ] Test inherited `DOTNET_GC*` variables separately: current host does not remove inherited values. Check x86 project vs adapter bitness and missing SDK/runtime manually: automated warnings are not implemented.
- [ ] Internal console input is not supported by this implementation; integratedTerminal only warns. Check actual netcoredbg output/stdin semantics before implementing reverse terminal support. Attach picker currently accepts PID from a basic tasklist prompt.

## 15B debugger UX — on-device tests (none executed yet)
Setup: a small console app with a nested object (`person.Address.City`), a `List<int>`, a Persian string, a loop, and a method that throws a handled and an unhandled exception.
- [ ] **Hover**: pause on a breakpoint, hover `person.Address.City` → data tip with expandable children; Esc closes; pin keeps it; moving the mouse quickly never leaves a stale tip; hover inside a comment/string, on a type name or a method call shows nothing. Note whether hovering a property with a side-effecting getter runs it (expected: yes, netcoredbg).
- [ ] **Power Save** on: no hover evaluation unless Ctrl held; no inline values.
- [ ] **Watches**: add by typing, by right-click “Add to Watches”, by dragging from Variables; values refresh on every step and on frame switch; an invalid expression shows a red error; expand a list; restart the app → watches persist for the workspace and are empty-valued until paused.
- [ ] **Evaluate** (Alt+F8): `count + 1`, a method call, a multi-line statement with the REPL checkbox; history survives restart; “Add to Watches”.
- [ ] **Debug Console**: evaluate while paused, ↑/↓ history, Persian text renders RTL correctly, adapter messages appear inline, “Evaluation is available only while paused” while running.
- [ ] **Numeric format** hex: integers show `0x…` (client-side) and copy returns decimal; switching the setting updates open trees.
- [ ] **Conditional breakpoint** `i == 3` stops only at the 4th iteration; an invalid condition is reported (record the message). Hit-count and log-point fields must be *hidden*; if a future netcoredbg reports them, verify they work and update 15B-D3.
- [ ] **Breakpoints window** (Ctrl+Shift+F8): enable/disable, multi-select remove, double-click navigates, Disable all / Enable all / Remove all (confirm), function breakpoint `Namespace.Class.Method` verifies and stops, mute breakpoints (nothing stops; unmute restores), rename the file in the Explorer → breakpoint follows.
- [ ] **Exceptions**: enable “All Exceptions” and “User-Unhandled”; stop shows the banner in the editor under the line and in the Debugger tab with type, message, inner exception; “Copy exception details”. Try a filter condition. Record the `stopped` reason/description text.
- [ ] **Attach**: start a console app outside the editor, Run ▸ Attach to Process: it is listed with “.NET only” on; attach, hit a breakpoint, Stop detaches and the process keeps running. Try an elevated process (clear Administrator message) and a non-.NET process (record the error). Measure list time.
- [ ] **Run to Cursor** with no session starts debugging and stops at the caret; **Force Run to Cursor** skips other breakpoints and restores them afterwards; stepping into framework code shows the toast and steps out.
- [ ] **Floating toolbar** and status-bar menu: resume/pause/step/stop; Detach label for attached sessions.
- [ ] **Inline values** appear for locals near the stop and disappear on resume; scrolling updates them.
- [ ] **Settings page**: Browse + Test shows the version; “Reset debugger settings”; toggling Display options applies without restart; restart-required ones apply to the next session; changing extra adapter args / launch env takes effect on the next start.
- [ ] **Keymaps**: Rider, VS and VS Code schemes — no duplicate-binding warnings in Settings ▸ Keymap for the actions listed in DECISIONS “15B keymap resolutions”.
- [ ] **Memory**: Debug window closed → no evaluation, no timers (check with a 30-minute idle debug session); `Log DAP traffic` stays bounded (~400 KB).

## Agent 16 — XAML names in code-behind (generated-code sync + fallback) — all ⏭ verify on Windows
Setup: `dotnet new wpf -n Wpf16`, open the folder, open `MainWindow.xaml.cs`. Keep Services ▸ Output ▸ **Project Load** open.
- [ ] Fresh project (no build, no `obj`): within ~1 min the status bar shows “Generating XAML code…”, `obj/Debug/net*-windows/MainWindow.g.i.cs` appears, Project Load lists it as `OK`. `InitializeComponent()` shows no error.
- [ ] Add `<Button x:Name="btnSave" Content="Save"/>` in `MainWindow.xaml`, save. Within seconds: `btnSave.Content = "x";` in the code-behind has **no error**, completion offers `btnSave`, `btnSave.` offers Content/IsEnabled/Click…. Before the server catches up the error is only a *hint* with “generated at build from XAML”.
- [ ] Project Load report: after the run `Last generation` says strategy `a` (or `a2`/`b`), `serverPickedUp=true`. If `false`: copy the report into the bug (this is the CallTarget case, see XAML_CODEBEHIND.md) and confirm the fallback keeps working.
- [ ] Rename `btnSave` → `btnStore` in XAML (F2, preview dialog lists code-behind uses); save; names in the code-behind update, no stale `btnSave` completion.
- [ ] Names inside `<DataTemplate>`, `<ControlTemplate>`, `<Style>` setters, `<ItemsPanelTemplate>` are **not** offered in the code-behind and `CS0103` for them stays a normal error.
- [ ] `Name="x"` (without `x:`) works; `x:FieldModifier="public"` is accepted.
- [ ] Ctrl+click / F12 on `btnSave` in the code-behind jumps to the XAML element; Find References on the name in XAML lists code-behind uses.
- [ ] A new event handler created from XAML (“Create event handler”) is not flagged / downgraded.
- [ ] Edit only `Content="…"` and save: **no** regeneration (status bar stays quiet). Editing while typing never triggers a build.
- [ ] Settings: `autoSync = off` → nothing automatic; `onOpen` → only the open check; Power Save Mode → nothing automatic, manual action still works.
- [ ] Stale build: change a name on disk with the editor closed, open the project → open check regenerates; Project Load shows `missing-names` before.
- [ ] `dotnet build` failing for unrelated reasons (add a syntax error in a .cs file): generation still succeeds (files appear) and no failure toast; with a broken csproj → failure toast with **Show log**.
- [ ] Large solution (≥ 20 projects): the generation touches only the WPF project; time it; memory stays low (one MSBuild node, no build servers left: check Task Manager for stray `MSBuild.exe`/`VBCSCompiler.exe`).
- [ ] Multi-targeting (`net8.0-windows;net8.0`): the `-windows` TFM is used.
- [ ] Cancel from the status-bar menu kills the MSBuild process tree.
- [ ] “Restore & Reload” button: restore runs, the server re-opens the project (Roslyn log shows `project/open`), diagnostics refresh.
- [ ] Restart escalation: simulate an unresponsive server; at most one restart per 5 minutes and the toast appears.

## 10E
- [ ] Project with `<Grid x:Name="Root" Name="Root">`: red squiggle “'Name' and 'x:Name' are both set…”; lightbulb ▸ “Remove the redundant 'Name' attribute”.
- [ ] Code ▸ Generate XAML code on that project: toast “XAML code generation failed — MainWindow.xaml(l,c) MC3024 …” with a “Go to MC3024” button; Project Load shows the “Markup compiler / MSBuild problems (root cause)” section; only ONE strategy ran (Output shows no `dotnet build`).
- [ ] Edit another file / reopen: no repeated generation while MainWindow.xaml is unchanged; after fixing and saving the XAML, generation runs and the fields appear (CS0103 gone).
- [ ] Open workspace A, then B: language-server log has no `Unexpected value kind: Null` stack.
- [ ] Debug: F8 steps over while paused; F8 jumps to the next build error when not debugging.

## 17 — Diagnostics appearance & inspection settings
- [ ] Settings ▸ Editor ▸ Inspections & Diagnostics ▸ Display: the live preview (C# / XAML tabs) shows all six categories and updates instantly while changing settings.
- [ ] Untouched settings: editor looks exactly as before (native squiggles, faded unused code, struck-through deprecated).
- [ ] Turn **Warning ▸ Show in editor** off → warning squiggles/hover/lightbulb vanish in a real C# file (and reappear when on) without restarting the server.
- [ ] Error underline = dotted + custom color/thickness 2 → real editor and preview agree; Islands Light colors are independent of Islands Dark (switch theme, colors follow).
- [ ] Deprecated: strikethrough on/off + strikethrough color; with underline + different strike color both are visible.
- [ ] “Fade unused code” off / opacity 0.3 works; “Show squiggles” master off hides all squiggles.
- [ ] Severity by Code: set **CS8618** to *Hint* → squiggle becomes dots; *Hidden* → gone; Reset restores. Workspace scope: override persists only for that workspace.
- [ ] Groups: hide **Nullable reference warnings** → CS86xx disappear; per-code override still wins over the group.
- [ ] Lightbulb on a diagnostic: “Configure ‘CSxxxx’ …” entries appear after the server's quick fixes; “Write severity to .editorconfig…” opens the dialog with a diff + warning.
- [ ] .editorconfig write: file keeps CRLF/BOM/formatting; toast “Restart language server” → after restart the real severity changed (build output too).
- [ ] Highlighting level: status-bar widget “⛔ n ⚠ n 💡 n” counts only visible categories; All / Errors only / Syntax only per file (also tab context menu ▸ Highlighting Level); other files unaffected.
- [ ] Gutter glyphs for errors; overview ruler marks off for warnings; minimap marks (with minimap on).
- [ ] Inline messages (error lens): off by default; current line / all lines; max 200 visible, no lag while scrolling; disabled in Power Save Mode.
- [ ] Sources: toggle build / XAML / C# off → their markers vanish; “Problems window uses editor filters” on → Problems follows; off → raw list.
- [ ] Presets: apply each built-in preset, save a custom one, export JSON, reset all, import JSON.
- [ ] Explorer red/yellow file decorations follow the filters (warnings hidden → no yellow underline).

## 10F — diagnostics strike-through + data tip
- [ ] Open a C# file with errors, warnings, suggestions (e.g. CS8618, IDE0005): only the squiggle you configured is drawn, the **text is not struck through**. If something is struck, it must be an `[Obsolete]` usage (CS0618) and Settings ▸ Inspections & Diagnostics ▸ Display ▸ Deprecated (Strikethrough off / Show off) or “Show deprecated” must remove it.
- [ ] Debug: pause at a breakpoint, hover a variable → the data tip appears directly under the line; move the pointer straight down into it (also slowly) → it stays; expand a node in its tree; the tip does not jump when the pointer crosses the next line; Esc / click in the editor / scroll closes it; pin (📌) still works.



## Agent 18 — Inlay hints & CodeLens (on-device tests)
1. Open a WPF/C# solution, wait until the status bar says “C#: Ready”. Run **Language Features Diagnostics…** (Find Action or status-bar menu). Check: server = Roslyn, “Inlay hints: server ADVERTISES textDocument/inlayHint”, provider registered, Monaco option `{"enabled":"on",…}`.
2. In the same view, table **workspace/configuration requests**: entries `csharp|inlay_hints.dotnet_enable_inlay_hints_for_parameters` … must be `ok` with values from Settings. Note any `UNKNOWN` row that contains `inlay` or `code_lens` and send the “Copy report” text back — this verifies the key names (⏭ code_lens keys unverified).
3. Settings ▸ Editor ▸ Inlay Hints: write `Foo(1, "x")` calls → parameter-name hints appear. Toggle “For literals” off → hints vanish within ~1 s without restart. Enable “Type hints for implicit var” → `: int` appears. Enable “For other parameters” → `Foo(a, b)` hints appear.
4. Display mode “Only while holding Ctrl+Alt”: hints hidden until Ctrl+Alt is held. “Off” hides them. Turn Power Save Mode on → hints vanish; untick “Disable in Power Save Mode” → they return.
5. Change font scale / opacity / a custom type-hint color: preview and the real editor must change (if the real editor ignores colors, report it — CSS variable override is ⏭ unverified).
6. Switch server to csharp-ls (Settings ▸ Language Servers, restart): the page and the status-bar menu must say inlay hints are unsupported; with “basic hints” on, literal arguments of methods declared in *open* files get `name:` hints.
7. CodeLens: Settings ▸ Editor ▸ CodeLens on. Open a class: “N references” appear above members as they scroll into view; click one → peek references. Interface members show “N implementations” → click → peek implementations. Toggle “References” off → lenses vanish and the diagnostics view shows no further `textDocument/codeLens` requests.
8. Resolve mode “On demand”: lenses show “…”; click resolves and opens. “Eager” resolves everything at once. Hide-when-zero and the per-kind filters (private, enums, constructors…) change lenses after ~0.5 s.
9. Separator: set to `·` → separators change (best effort). Colors/opacity/font scale change. Toggle via View ▸ Toggle CodeLens or Ctrl+Alt+Shift+L.
10. WPF: open `MainWindow.xaml.cs` next to a XAML with `Click="Save_Click"` → class lens “Go to XAML | N named elements”; handler lens “Used by Button.Click in MainWindow.xaml:12” (click opens the XAML line). Enable “WPF: bindings in XAML” → ViewModel properties show “N bindings in XAML”.
11. Git lens (off by default): enable, open a file in a repo → “Author, 3 days ago” on types/methods; click opens the commit in the log.
