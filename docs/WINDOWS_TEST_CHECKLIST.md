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

## 9. Context menus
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
2. In the same view, table **workspace/configuration requests**: entries `csharp|inlay_hints.dotnet_enable_inlay_hints_for_parameters` … must be `ok` with values from Settings. Note any `server default` row that contains `inlay` or `code_lens` and send the “Copy report” text back — this verifies the key names (⏭ code_lens keys unverified).
3. Settings ▸ Editor ▸ Inlay Hints: write `Foo(1, "x")` calls → parameter-name hints appear. Toggle “For literals” off → hints vanish within ~1 s without restart. Enable “Type hints for implicit var” → `: int` appears. Enable “For other parameters” → `Foo(a, b)` hints appear.
4. Display mode “Only while holding Ctrl+Alt”: hints hidden until Ctrl+Alt is held. “Off” hides them. Turn Power Save Mode on → hints vanish; untick “Disable in Power Save Mode” → they return.
5. Change font scale / opacity / a custom type-hint color: preview and the real editor must change (if the real editor ignores colors, report it — CSS variable override is ⏭ unverified).
6. Switch server to csharp-ls (Settings ▸ Language Servers, restart): the page and the status-bar menu must say inlay hints are unsupported; with “basic hints” on, literal arguments of methods declared in *open* files get `name:` hints.
7. CodeLens: Settings ▸ Editor ▸ CodeLens on. Open a class: “N references” appear above members as they scroll into view; click one → peek references. Interface members show “N implementations” → click → peek implementations. Toggle “References” off → lenses vanish and the diagnostics view shows no further `textDocument/codeLens` requests.
8. Resolve mode “On demand”: lenses show “…”; click resolves and opens. “Eager” resolves everything at once. Hide-when-zero and the per-kind filters (private, enums, constructors…) change lenses after ~0.5 s.
9. Separator: set to `·` → separators change (best effort). Colors/opacity/font scale change. Toggle via View ▸ Toggle CodeLens or Ctrl+Alt+Shift+L.
10. WPF: open `MainWindow.xaml.cs` next to a XAML with `Click="Save_Click"` → class lens “Go to XAML | N named elements”; handler lens “Used by Button.Click in MainWindow.xaml:12” (click opens the XAML line). Enable “WPF: bindings in XAML” → ViewModel properties show “N bindings in XAML”.
11. Git lens (off by default): enable, open a file in a repo → “Author, 3 days ago” on types/methods; click opens the commit in the log.

## Agent 19 — debugger data tips, breakpoint visuals, Protocol Log (all ⏭ on device)
1. Set a breakpoint with no session: **filled red circle**, light red line tint, bold red line number; tooltip “Breakpoint at Program.cs:42 (Ctrl+F8 to toggle)”. Hover an empty gutter line: faint ghost circle.
2. Start debugging: circles stay filled once bound; a breakpoint on a blank line / comment shows a **hollow gray** circle with a reason tooltip (or moves to the next code line and the tooltip says “Moved by the debugger from line X to Y”). A breakpoint in a not-yet-loaded module turns filled when the module loads (this is the “unverified forever” fix — if it stays gray, open the Protocol Log and look for the `breakpoint` event).
3. Disable (right-click): hollow dimmed red. Conditional: filled with “?”. Log point: amber diamond. Mute Breakpoints: gray filled. Paused on a breakpoint line: yellow arrow over the circle + yellow line.
4. Fold a method containing a breakpoint: the marker appears on the fold header; unfold: back on its line. Resize font / use 125–200 % display scaling: glyph stays centred on the line. Enable word wrap: glyph on the first visual line.
5. Git change bars and breakpoints do not overlap; turning diagnostic gutter glyphs off in Settings does **not** hide breakpoints.
6. Right-click a gutter: Run to Here works in idle and paused states.
7. Paused: rest the pointer on a local (200 ms): data tip appears. Move the pointer across the gap (also diagonally, over other words) into the popup: it stays. Expand members with the mouse and with ←/→/↑/↓. Leave both: it closes after ~350 ms. Esc closes; scrolling, typing, F8/F7/F9 close it. Hovering `var`, `class`, a type name: nothing appears and Monaco's normal hover still works.
8. Only one popup at a time (no Monaco hover on top of the data tip).
9. 📌 pins the tip; drag it by its bar; it refreshes after each step; max 5; ✕ closes; ending the session removes all. Large list/collection: “Show 100 more…”. Long string: “show more”. “⧉ value/expr” and “👁 Watch” work.
10. Settings ▸ Debugger: dataTip delay/close delay/Ctrl-required; breakpoint tint on/off, colour, opacity, glyph size, ghost on/off take effect immediately in open editors.
11. Protocol Log: with `Debug Protocol Log` off there is no tab and View ▸ Tool Windows ▸ Debug Protocol Log offers “Enable and open”. Turn it on, start a session: requests/responses/events/stderr stream in; filter chips, search highlight, command dropdown, session dropdown, follow tail, pause capture, clear, pretty JSON detail, Copy message / Copy request + response, Export .jsonl (check the file), error row → double-click jumps to its request. Memory stays flat after a long session (2000-message cap).
12. Confirm D19-5 assumptions with the log: does `setBreakpoints` return `id`s, and does netcoredbg send `breakpoint` events when a module loads?


## Agent 20 — Local History, recovery, cleanup (on device)
**Local History**
1. Open a `.cs` file, edit, Ctrl+S three times with different text, once with identical text. Alt+Shift+H → 3–4 revisions (identical save adds none); first revision is “Original”. Folder `data\history\<hash>\…` contains `manifest.json` and `*.bin` (gzip: `1f 8b` header).
2. Select a revision → diff shows; **Revert to this revision** restores the file and keeps the pre-restore state as “Before restore”. **Put Label** shows the label in bold; **Copy revision text** pastes.
3. Change two places in a file, open History on an older revision, compare with current → two “Line N” buttons; **Apply hunk** reverts only that change (Ctrl+Z undoes it).
4. Select lines → Show Local History for Selection lists only revisions where those lines differ (best-effort note visible).
5. Edit a file externally (Notepad), save → a revision “External change” appears. Delete a file in the Explorer → File ▸ Local History ▸ Recover Deleted Files… lists it; recover → file is back. Delete the same file outside the editor → also listed.
6. Rename a symbol (Shift+F6) and Replace in Files → each touched file has a “Before …” revision. Git ▸ Roll Back / checkout a branch with local modifications → “Before git …” revisions.
7. Settings ▸ Editor ▸ Local History: set revisions per file = 3 and save 6 times → only 3 remain; set total cap = 10 MB with large files → *Prune now* shrinks the meter; *Clear history…* empties it. Files in `bin\ obj\` and files > 2 MB never appear. Persian text in comments round-trips in the diff/restore (UTF-8 with and without BOM, windows-1256).
8. Typing in a 5 000-line file stays smooth (no stutter at save time on the weak laptop); Task Manager shows no CPU while idle.
**Crash recovery / hot exit**
9. Edit 2 files without saving, wait 5 s, end the process in Task Manager. Restart: “Recover unsaved changes?” lists both with diffs; Recover Selected opens only the chosen as dirty tabs; save them. Repeat and press Discard All → nothing is offered next time.
10. Orderly close with dirty tabs → Save / Don’t Save / Cancel (also Close All Tabs and the window X). Cancel keeps the window. After Save/Don’t Save, `data\recovery\` has no `*.json` and no `session.lock`.
11. Settings ▸ Hot Exit: **Remember** → close with dirty tabs without a prompt, restart → tabs are back dirty with the typed text and a notification.
12. Make a file larger than the journal cap (set cap 5 MB, paste 6 MB) → one warning, no crash.
**Cleanup / format on save** (needs .NET SDK 6+)
13. Code ▸ Cleanup Code… on a file: Preview lists IDE/WHITESPACE findings (check the report really contains `FilePath/FileChanges`; if the file names are not matched, record the `--include` form that works). Run → files change, “Before cleanup” snapshot exists, notification **Undo cleanup** restores them. Output appears in the Build window; Cancel stops `dotnet.exe` (no orphan in Task Manager).
14. Project and Solution scope on a WPF solution (`.xaml` formatted, `.g.cs` skipped). Without an SDK on PATH the dialog explains it instead of failing.
15. Ctrl+Alt+Shift+L opens the dialog (CodeLens toggle is now Ctrl+Alt+Shift+Y). Format on save = `lsp`: save never waits more than ~3 s; = `lsp+usings`: usings sorted; = `dotnetFormatWhitespace`: file reloads a few seconds after save only when still clean.


## Agent 21 — Test Explorer (verify on Windows)
Prepare three tiny solutions: xUnit (`[Fact]`, `[Theory]+[InlineData]`, one failing assert), NUnit (`[Test]`, `[TestCase(1)] [TestCase(2)]`), MSTest (`[TestMethod]`, `[DataTestMethod]+[DataRow]`), each with Microsoft.NET.Test.Sdk and its adapter.
1. Open the solution → open a test `.cs` file → Unit Tests window lists the tests **instantly** (no build) with file/line; double-click navigates. Persian class/method names display right-to-left correctly.
2. Refresh (⟳): build runs through the Build window, `dotnet test --no-build --list-tests` output is parsed; tree unchanged or reconciled; no tests vanish for NUnit/MSTest (they list bare names). Note the real output in the Output tab and report differences.
3. Run a single test, a class, the project, All; counters/progress/spinner update live; tooltips/durations show; theory rows appear as children after the run.
4. The failing xUnit test: Details shows message + stack; **clicking a stack frame opens the file at that line**; a red marker appears at that line in the editor; gutter shows ✗; CodeLens title shows ✗ Run.
5. Rerun failed (Ctrl+U F in Rider keymap), repeat last (Ctrl+U L), run at caret (Ctrl+U R). Check chords in VS (Ctrl+R T …) and VS Code (Ctrl+; C …) schemes.
6. Cancel during a long test (`Thread.Sleep(60000)`): `dotnet`, `testhost` processes are gone from Task Manager.
7. Multi-target a test project (`net8.0;net9.0`): TFM dropdown on the project row; run uses `-f`.
8. **Debug Test:** set a breakpoint in a test, click 🐞 Debug (CodeLens or gutter Shift+click). Expected: Output tab shows “Host debugging is enabled… Process Id: N” → debugger attaches → breakpoint hit. **Record the exact text of the Process Id line** (`dotnet` or `testhost`?) and whether netcoredbg attaches. Wait > `tests.debugTimeoutSec` without attach → run cancelled, no orphan testhost.
9. Restart the app: previous results (✓/✗) are restored without re-running; `<appData>/cache/tests/*/runs` keeps only 5 TRX files.
10. Settings ▸ Build, Execution, Deployment ▸ Unit Testing: runOnSave on → save a test file → affected class reruns (not in Power Save). `maxCpuCount=1`, `.runsettings` path, env vars take effect.
11. Run widget ▸ Edit Configurations ▸ + ▸ “.NET Tests” with filter `FullyQualifiedName~CalcTests`; Run and Debug buttons use it.
12. Weak-machine check: with a 2000-test project the tree scrolls smoothly (windowed) and typing in test files stays responsive (live re-scan debounced 800 ms).

## Agent 22 — Project Properties, .csproj IntelliSense, launchSettings.json
1. Open a WPF solution. Double-click a project in the Explorer → “Project Properties” tool window opens (Setting `project.openEditorOnDoubleClick`; off → .csproj text opens). Alt+Enter with the Explorer focused does the same; verify it does not trigger “Show Context Actions” instead (known keymap overlap).
2. Application page: change OutputType Exe→WinExe, tick `net8.0-windows` + add custom TFM `net9.0-windows` → Apply. Open the .csproj: only those elements changed (diff in Local History: one entry “Edit project properties”), comments/indent/CRLF/BOM intact. Single TFM ↔ `TargetFrameworks` switches correctly.
3. Build page: Nullable=enable, NoWarn chips CS1591;CS8618, TreatWarningsAsErrors. Revert discards; Modified dot shows before Apply. View XML jumps to the element.
4. Directory.Build.props sets `LangVersion` → the Build page shows “from Directory.Build.props” + Override here; Apply asks for confirmation (setting `project.confirmBeforeEdit`) and writes only the project file.
5. A property that exists only inside `<PropertyGroup Condition=…>` shows “conditional — not editable here”; setting it adds an unconditional property and leaves the conditional group untouched.
6. Dependencies: add `Serilog` (offline: still works with typed version), Check for updates, Update, Remove. CPM project (Directory.Packages.props with ManagePackageVersionsCentrally): add → PackageVersion added there, project item has no Version. Add ProjectReference via the picker, add FrameworkReference.
7. Items: change an image from Resource→Content with Copy=PreserveNewest; file stays in the same ItemGroup order otherwise.
8. Launch Profiles: create file when missing; add/duplicate/rename/reorder/remove profile; env vars; raw JSON toggle (invalid JSON cannot be applied); comments in the file survive; Run ▸ configuration list shows the new profile without reopening the project.
9. IntelliSense in .csproj: `<` in PropertyGroup lists properties; `<Nullable>` values; TFM list includes installed SDK majors (net11.0 when SDK 11 installed) and -windows variants; `Include="Ser` lists NuGet ids (300 ms debounce; unplug network → single “NuGet is not reachable” hint, no errors); `Version="` lists versions with latest stable first; hover on a property/PackageReference; `$(` completion.
10. Diagnostics: `<Nullable>enabled</Nullable>` warns + quick fix; duplicate property; missing TargetFramework; PackageReference without Version (CPM off); UseWPF with net8.0. Quick fixes: Update package to latest, Move version to Directory.Packages.props, Add Nullable enable. Power Save Mode: diagnostics and NuGet completion switch off. Check the Problems panel (diagnostics may only show as editor markers).
11. launchSettings.json / global.json: `"` inside `profiles.X` lists keys, `commandName` values, `rollForward` values, `sdk.version` lists installed SDKs.
12. Persian text in a `<Description>` survives every edit; a UTF-16 project file is refused with a message.

## Agent 23 — Publish Wizard & .resx editor (⏭ everything below is unverified on a device)
### Publish
1. WPF sample (`net8.0-windows`): Explorer ▸ project ▸ **Publish…** ▸ preset *Single-file self-contained* ▸ Save & Publish. Expect: `Properties/PublishProfiles/<name>.pubxml` created; log streams in the *Publish* window with phase labels (Restoring → Compiling → Publishing); output folder contains one `.exe` (+ maybe native dlls only if “include native libraries” was off); summary shows file count, size, largest files.
2. Run the same profile from a terminal: `dotnet publish -c Release -p:PublishProfile=<name>` — same output (proves .pubxml compatibility). Open the .pubxml in Visual Studio if available.
3. Tick **Trim** on a WPF project: checkbox is disabled with the NETSDK1168/1175 wording; edit the pubxml by hand to `PublishTrimmed=true` and re-open: error hint, publish buttons disabled.
4. Set *Satellite languages* `en;fa`, publish self-contained folder: no `de/`, `fr/`, … folders (only `fa` and neutral). Compare file count with “keep all”.
5. **Create zip** (panel button, or “zip after publish”): `<Project>-<profile>-win-x64.zip` appears next to the output folder; open it with Explorer *and* 7-Zip (entry names with `/`), unzip and run the exe. Try a path containing Persian letters and a single quote.
6. **Smoke launch**: panel shows “still running after 5 s (killed)”; no orphan process in Task Manager (tree kill).
7. **Cancel** during a publish: process tree ends (check `dotnet.exe`/`MSBuild` in Task Manager), status “Cancelled”.
8. Multi-target project without a TFM: error hint NETSDK1129; with RID but `publish.autoRestore` off: info hint; ON: log starts with `dotnet restore … -r win-x64`.
9. Clean output with the output folder outside the project: log line says it was not cleaned by Kekenik.
10. History: publish twice; *History* section shows both rows (size/time); restart the app, history persists.
### .resx
11. Open `Strings.resx` (any WPF project) — grid opens; **XML** toggles to text and back. Edit a value, wait ~1 s: “Saved”, file changed only on that line (`git diff`), BOM/CRLF unchanged. Local History has an entry “Edit resources”.
12. fa/en round trip: **Add culture…** `fa`; type Persian values (RTL text displays correctly in the cell, columns stay LTR); “Only missing” filter; save; open `Strings.fa.resx` as XML and check UTF-8 text; reopen app.
13. CSV: Export, open in Excel (Persian text readable thanks to the BOM, delimiter matches your locale), edit, Import — values land in the right culture columns. Paste 3 rows copied from Excel.
14. Rename a key with usages in a `.cs` and a `.xaml` file: preview dialog lists both; confirm; build succeeds.
15. **Generate Designer** (public) on a real WPF project: `Strings.Designer.cs` + csproj metadata (`Generator`, `LastGenOutput`, `Compile Update … DependentUpon`) appear; project **compiles**; `Strings.Hello` works at runtime; `Strings.Culture = new CultureInfo("fa")` returns the Persian value. Repeat with an *internal* class and a key like `1st item` / `class`.
16. A hand-written `Strings.Designer.cs` (no `<auto-generated>`): generation asks before overwriting.
17. Extract to resource in C# (`MessageBox.Show("Hello")`) and XAML (`<Button Content="Save"/>` and a Persian `Content`): lightbulb / Ctrl+Alt+Shift+X; result compiles; XAML gets `xmlns:res`; undo (Ctrl+Z) reverts the code edit in one step.
18. `{x:Static res:Strings.` shows the keys (first request may be empty while the cache warms; retype one character).
19. Tools ▸ Find Missing Translations / Find Unused Resources: counts plausible; “jump” opens the grid on the row.

## Agent 25A — XamlPreviewHost (⏭ nothing below has been run on Windows)
Prerequisite: a CI artifact (or `dotnet publish tools/XamlPreviewHost -c Release -r win-x64 --self-contained false -o out`) and a .NET desktop runtime ≥ 8.
1. `tools\xaml-preview\XamlPreviewHost.exe --selftest` (from a terminal in that folder): exit code 0, `selftest.png` + `selftest.json` appear. The PNG: blue title “Real WPF rendering”, a “Design-time only text (promoted)” line, the Persian line right-aligned and shaped correctly, a bordered box, a red-tinted ≈160×28 placeholder, OK/Cancel buttons bottom-right on a checker background. JSON `warnings` mention the unknown type placeholder and `MissingBrush`; `ok:true`.
2. On a machine with only a newer runtime (e.g. .NET 11 desktop, no 8): the same command still starts (RollForward). Without any desktop runtime: Windows shows the standard “install .NET” prompt.
3. Protocol by hand (PowerShell): pipe `Content-Length: N` framed `{"type":"hello","id":1}` → response with version/runtime/wpfVersion. A `render` with `xamlText` of a plain `<Button Content="Hi"/>` returns a PNG (decode `pngBase64`), `layoutWidth/Height > 0`, one element `kk1`.
4. Render real files: a `Window`, a `UserControl` (with `d:DesignWidth/Height`), a `Page`, a standalone `ResourceDictionary` (gallery with swatches), `App.xaml` (gallery of Application.Resources).
5. Resources: a UserControl using `{StaticResource Brush}` from `App.xaml` → renders with the right color; with `MergedDictionaries` (relative `Source`, `pack://application:,,,/Themes/Colors.xaml`) → merged; a deleted dictionary → warning, render still succeeds; `{StaticResource Nope}` → warning “resolved dynamically”, render succeeds.
6. Error mapping: break the XAML (unclosed tag, unknown property `Foo="1"` on Button, bad `Grid.Row="x"`) → `error.line/col` match the **original** text even when `x:Class` / event handlers / multi-line attributes precede it; the line is correct for a file with CRLF and for one with Persian text.
7. Hit-test accuracy: render a Grid with nested panels; `hitTest` at a button centre → `chain[0]` is the button’s uid, followed by its panels; on an empty transparent area of a Grid → the Grid (rectangle fallback); `sourceMap[uid]` selects the right element in the editor. With `dpi:192` coordinates must be divided by `scale`.
8. Persian: `FlowDirection="RightToLeft"` text, a `FontFamily="/Fonts/#Vazirmatn"` (font file in the project) → shaped correctly; a bundled font that is missing falls back silently.
9. Images: `<Image Source="Assets/logo.png"/>` and `pack://application:,,,/Assets/logo.png` render; an `http://…` image is removed with a warning; after rendering, the PNG file can be deleted/overwritten in Explorer (no lock after the GC).
10. Unknown/third-party controls without assemblies: placeholders at the right size; the Visual Studio-style `{x:Type local:X}` style is dropped with a warning; no exception.
11. Cancellation: send 5 `render` requests quickly → only the last returns `ok:true`, the others `cancelled:true`. A `hitTest` sent between them does not cancel a render.
12. Watchdog: a XAML with an expensive template (e.g. 20 000 TextBlocks) and `options.timeoutMs:1000` → `timeout` error with `restart:true`; if the host does not return within 1.5 s it exits (check Task Manager).
13. Memory: 50 consecutive renders of a mid-size window (watch Task Manager): working set stays flat (≲ +50 MB after warm-up); after 150 renders (or > 700 MB) `restart:true` is returned.
14. PNG size: a 3000×2000 render at dpi 96 → `pngPath` in `options.tempDir` (not base64), only the last 3 files remain; 6000×6000 → size capped to 4096 px with a warning.
15. Untrusted vs trusted: `<ObjectDataProvider …/>` is removed with a warning when `trusted` is absent, and works when `trusted:true`.
16. **Phase 2 (experimental):** `trusted:true, loadAssemblies:true, assemblyPaths:[…\bin\Debug\net8.0-windows\MyApp.dll]` → a `local:MyControl` renders for real (no placeholder); `bin\…\MyApp.dll` can be rebuilt while the host runs (shadow copy); after a rebuild the next render returns `restart:true`; a path outside the project is refused with a warning; `loadAssemblies:true` without `trusted` loads nothing. `d:DataContext="{d:DesignInstance Type=local:MainViewModel}"` fills bindings; a VM that throws in its constructor gives a warning, not a crash. Report whether `pack://application:,,,/MyApp;component/Themes/X.xaml` and third-party libraries (MaterialDesign/HandyControl) render.


## XAML Preview (25B) — on-device tests
Prereq: portable ZIP from CI containing `tools\xaml-preview\XamlPreviewHost.exe`; .NET 8+ Desktop Runtime installed (except test 2).
1. **Host start/stop.** Open a WPF project, open `MainWindow.xaml`, press **Ctrl+Alt+P**. Expect the picture within a few seconds (first render is the slowest), Services ▸ *XAML Preview* shows state *ready*, a PID and a working set. Close the preview (hide the tool window), wait `idleStopMinutes` (set 1) → Task Manager shows no `XamlPreviewHost.exe`; Services state *stopped*. Re-open → it starts again. Close the IDE while the preview is open → no host process remains.
2. **Runtime missing.** On a machine/VM without the desktop runtime (or rename `dotnet` folder): open the preview. Expect **no modal .NET dialog** and the card “.NET Desktop Runtime missing” with `winget install Microsoft.DotNet.DesktopRuntime.8`, *Copy command*, *Download page*. Install, press *Retry* → renders.
3. **Missing host.** Rename `tools\xaml-preview`. Card “Preview host not found” naming the expected path; set `xaml.preview.hostPath` to the exe elsewhere → *Test host* shows version/runtime.
4. **Window + UserControl.** Render a `Window` (no chrome, content only) and a `UserControl` with `d:DesignWidth/DesignHeight`; Size ▸ presets / orientation / DPI 150 % change the picture size; *Auto size to content* measures.
5. **Edit → refresh timing.** Mode *On save*: edit, Ctrl+S → picture updates (“Out of date” badge while dirty). Mode *While typing*: ≈800 ms after the last keystroke; switch **Power Save on** → typing mode behaves like On save. Type quickly for 10 s → no queue build-up, previous picture stays until the new one arrives (no flicker).
6. **Click-to-source accuracy.** Click a nested Button/TextBlock → exactly that element is selected in the editor; Ctrl+click → only its opening tag; double-click a TextBlock → its `Text` value is selected. Check an element inside a Persian (RTL) text file and one inside a `DataTemplate`.
7. **Caret / Structure sync.** Move the caret through the XAML → green outline follows (≈100 ms). Hover rows in the Structure window → orange dashed outline.
8. **Errors.** Break the XML (`<Button` unclosed) and a property (`Width="abc"`): the list shows kind/message with the **original** line:col, click jumps there, a red squiggle appears (owner `xaml-preview`); fixing and saving clears it. Missing `StaticResource` → warning list entry, not an error.
9. **Dictionaries.** Preview a view that merges `Themes\Colors.xaml`; edit a brush there and save → the preview re-renders without touching the view. Same for App.xaml.
10. **Assembly loading.** Turn on *Load project assemblies*: the confirmation (“runs project code…”) appears once per workspace; *Cancel* → custom controls stay red placeholders; *Load and run* with an unbuilt project → “Build then preview” button works; after a build, custom controls render. *Forget assembly trust* asks again.
11. **Memory.** Trigger 100 refreshes (hold Ctrl+Alt+P / Refresh). Services shows host working set; the host restarts itself after its limit (`restart` hint → state returns to *ready* on the next render), IDE stays responsive; no orphan processes.
12. **Crash recovery.** Kill `XamlPreviewHost.exe` from Task Manager while previewing → state *restarting*, picture returns automatically (max 3 tries, then “Restart host”).
13. **Split Preview.** Toolbar ▸ columns: pane opens at the right of the editor, resize with the grip, editor stays usable; closing the tab / toggling removes it and the editor returns to full width.
14. **Export.** Copy image → paste into Paint (transparent areas preserved); Save PNG… writes a valid file (Persian path too).

## Agent 26 — Postfix, Bookmarks, MVVM (on-device tests)
Postfix
- [ ] In a `.cs` file type `items.` → list shows `foreach`, `var`, … below the Roslyn members; `items.fo` filters to `foreach`; Enter replaces `items.fo` with `foreach (var item in items) { }` and Tab cycles `item`.
- [ ] After a call `GetItems().`, an indexer `map["k"][0].`, `await Foo(1).`, `new List<int>().`, `a?.b.`, a generic call `x.Select<int>(y)[0].`, a parenthesized `(a + b).`, a string `"abc".`.
- [ ] Multi-line chain `items⏎    .Where(x => x.Ok)⏎    .` + `.var` → whole chain moves into `var … = …;` with correct indentation (also in a CRLF file).
- [ ] `.sel` selects the expression. Inside `// comment.` and `"str.` nothing is offered; Settings toggle changes that. Persian identifier `نام.` works.
- [ ] Settings ▸ Editor ▸ Postfix Templates: disable `.cw`, add a user template, export / import / reset, “Run self-tests” = 0 failed.
Bookmarks
- [ ] F11 toggles (gutter icon right of the breakpoint dot), `Ctrl+F11 3` sets number 3 (badge), `Ctrl+3` jumps; Shift+F11 lists; next/previous wrap.
- [ ] Type lines above → icon follows; close + reopen IDE → bookmarks and descriptions are back at the right lines; rename the file in Explorer → bookmarks follow; move to another folder too.
- [ ] Tool window: filter, F2 inline description (Persian text), double-click navigates, drag in list mode, Delete all asks. Search Everywhere finds a bookmark by description.
MVVM (sample `MainViewModel : ` with `public string Name { get; set; }`, a `Save()` method, a `CanSave()` method)
- [ ] Lightbulb / `Alt+Enter` / Refactor This: Implement INotifyPropertyChanged → confirm → builds; apply again → no longer offered; Ctrl+Z restores in one step.
- [ ] Convert to INPC property and back; Convert to [ObservableProperty] in a project **without** CommunityToolkit.Mvvm → package prompt → restore → edit → project builds; and back.
- [ ] Create [RelayCommand] (toolkit) / ICommand property + RelayCommand class (no toolkit); select `Item` → Generate ObservableCollection; Add partial. File-scoped and block namespaces, CRLF and tab-indented files.

## Agent 28 — Visual .editorconfig · Assets · Dependencies (verify on device)
**.editorconfig**
1. Open a real `.editorconfig` with comments, mixed `key=value`/`key = value`, CRLF and a BOM. Click “Visual editor”, change `indent_size`, add `csharp_prefer_braces`, remove one option (reset). Switch to Raw: only those lines changed (check Local History diff); comments, blank lines, spacing, EOL, BOM untouched; Ctrl+Z in Raw undoes the visual edit.
2. Section list: add `[*.{xaml,axaml}]`, duplicate, rename, reorder, delete (comment above goes with it). “N files” matches the Explorer; `root = true` toggle adds/removes the line at the top.
3. Pick a `.cs` file in “Effective for”: badges show the correct origin (a parent `.editorconfig`, section, line).
4. Save the file with `dotnet_diagnostic.CA1707.severity = error` (Analyzer page) → Problems/squiggles update in an open `.cs` file within a few seconds (watcher → Roslyn). Naming rule `_camelCase` private fields flags `Foo` and accepts `_foo`; `dotnet format`/VS honours the same file.
5. Presets (each of the four), Import from another file, “Create .editorconfig for this solution” in a folder without one. Persian comment lines stay intact.
**Assets**
6. In a WPF project with `Images\a.png`: Assets lists it as **None** with the “not in build” banner. Build action ▸ Resource → csproj diff shows `<None Remove>` + `<Resource Include>`; build succeeds; `pack://application:,,,/<Assembly>;component/Images/a.png` loads at runtime (`new BitmapImage(new Uri(...))`). Content + PreserveNewest copies to the output folder. Set back to None removes the lines.
7. Thumbnails for png/jpg/gif/bmp/ico/webp/svg; a > 20 MB image shows ⚠ and does not spike memory (Task Manager); scroll a 2 000-file folder smoothly.
8. Copy pack URI / relative URI; Insert `<Image>` at the XAML caret; drag a row into the XAML editor (drop position = caret); hover over `Source="/Images/a.png"` and over a C# `"pack://…"` literal shows the preview.
9. Rename with “update references” changes XAML/C#/csproj lines and the app still builds; Delete warns about usages and goes to the recycle bin; Find usages lists XAML/C#/csproj lines.
**Dependencies**
10. Solution with a cycle A→B→C→B: the graph shows a red dashed cycle and the cycle list; zoom/pan/Fit/export SVG+PNG (files appear next to the .sln and open in a browser).
11. Add `Newtonsoft.Json 12.0.1` to a project, restore, “Check vulnerable”: severity High, advisory link opens in the browser, badge on the node and in the header; Update → fixed version, re-check clears it. Check JSON parse also with the installed SDK version (`dotnet --version`) – report any shape difference.
12. Disconnect the network → the check ends with the “NuGet source is unreachable” message (no hang; Cancel works mid-run and kills `dotnet`). Before restore → “not been restored” message.
13. Two projects referencing different versions of one package → “conflict” badge, Consolidate to the higher version edits both projects (or Directory.Packages.props with CPM).

## Agent 24 — Hot Reload (`dotnet watch`) & WPF Binding Errors (verify on device)
Run `dotnet watch --help` and compare with `src/features/hotreload/patterns.ts` (`WATCH_FLAGS`); record differences in DECISIONS.
**Hot Reload**
1. WPF sample, Run ▸ *Run with Hot Reload*. Run tab shows `dotnet watch run --project … --no-launch-profile --non-interactive …`; status bar goes building → ready. Note the exact output lines; fix `RULES` if any state is wrong (⏭ strings unverified).
2. Change a method body (e.g. a `Title` string in a ViewModel), Ctrl+S → “🔥 Hot Reload: applying” then ready; the running window changes without restarting (window handle/PID the same).
3. Rude edit (rename a property used by XAML or change a method signature), Ctrl+S → with default settings the app restarts (state “building — restarting automatically”). Set `hotReload.rudeEdit = ask`: status item offers *Restart now / Keep running*; both answers work (⏭ stdin) — if not, record it.
4. Introduce a compile error: state “error”, the error appears in Build/Problems and as an editor squiggle, fixing it returns to ready and clears them.
5. XAML: change a `Text=` in a window XAML and save. Record whether dotnet watch reacts by itself (status tooltip shows “XAML: handled by dotnet watch” / “not handled”) and whether the live window updated. Try `xamlChangeBehavior` = restart / rebuildOnDemand (*Rebuild & Restart* in the status menu) / ignore.
6. `saveTrigger = autosaveAfterDelay`: edit a .cs file, do not save — it is saved after the editor autosave delay and applied; an unmodified file is never touched. `manual`: the action `Apply Hot Reload Changes` (Ctrl+Alt+Shift+F9) saves the modified project files so dotnet watch sees them.
7. Start a debug session, then *Run with Hot Reload* → refused with the explanation; the status bar shows “off while debugging”.
8. Stop (Ctrl+F2) and close the app: Task Manager shows no leftover `dotnet`/app processes; closing the IDE during a watch session also leaves none.
9. `hotReload.restartOnly` → command contains `--no-hot-reload`; `hotReload.lowMemory` off → no `--disable-build-servers` (use it if your SDK rejects the flag).
**Binding errors**
10. In a WPF app with a deliberately wrong `{Binding UserNam}`: lightbulb on `App.xaml.cs` shows “Enable WPF binding error output”; preview → Insert; Local History has a “Before enabling WPF binding error output” revision; running again says “already enabled”.
11. Run in Debug configuration: the Binding Errors window (and the status badge) shows “Path not found → TextBlock.Text”, count increments, repeated errors collapse into one row. Release build: no output (guarded by `#if DEBUG`).
12. Select the row: candidates list shows the XAML line with **High** confidence when the DataContext type matches; double-click opens it at that line. *Go to ViewModel type* opens the class; *Create property in ViewModel* adds the property (undo works).
13. Debug (F5) the same app: the same errors arrive (via the Run/Debug console); the panel hint says whether DAP forwarding was detected.
14. Persian: a binding with `Path=نام` / `Name="عنوان"` is listed and linked correctly. Converter failure (bad `ConvertBack`): *Open converter* opens the converter class.
15. “Ignore this pattern” hides the row and lowers the badge; Settings ▸ Tools ▸ Binding Errors lists the pattern and removing it shows the row again. “Clear on new run” empties the list on the next run.


## Agent 27 — Decompiler, External Tools, Scratch files (Windows, ⏭ all unverified)
**Decompiler**
1. Tools ▸ Decompiler ▸ *Install ILSpy Command-Line Tool* with the .NET SDK installed: the dialog streams `dotnet tool install ilspycmd --tool-path …\data\tools\ilspycmd`; afterwards `ilspycmd.exe` exists there. With an old SDK the error mentions pinning a version (Settings ▸ Tools ▸ Decompiler). Offline → “NuGet could not be reached”. Run it again → “already installed — use Update”.
2. In a project, Ctrl+click `Enumerable`/`Where` (`using System.Linq;`): a read-only tab “Enumerable [decompiled]” opens with the banner; typing does nothing; the caret is on the declaration / the `Where` overload; Find (Ctrl+F) and folding work. Repeat with a WPF type (`Window`, `Button`): real method bodies (not `throw null`). Repeat with a NuGet type (e.g. `JsonConvert`). Note which server (Roslyn / csharp-ls) answered and whether the text came from the server or ILSpy (banner text differs).
3. Run the same navigation a second time: instant (cache); `data\cache\decompiled\<hash>\*.cs` exists. Set cache limit to 10 MB, decompile many types: old files disappear.
4. Tools ▸ Decompiler ▸ *Decompile Assembly…* → pick a DLL: type list appears with filter; Enter opens the first match. **Export as Project…** → folder `<name>.decompiled` with a `.csproj`. A DLL > 8 MB shows the “Continue anyway” gate. Cancel during export kills `ilspycmd` (Task Manager).
5. Explorer: right-click a NuGet package node (restored) → Decompile…; right-click a `.dll` in bin → Decompile….
6. Record the real `ilspycmd -l c -l i …` output format; if the list is empty fix `parseTypeList` (ilspy.ts).
**External tools**
7. Settings ▸ Tools ▸ External Tools ▸ *Detect installed tools*: Add Windows Terminal / VS Code / Explorer. Create a tool: program `C:\Windows\System32\where.exe`, args `$FilePath$`, output *Output window*, on a file named `C:\Users\me\پروژه آزمایشی\نمونه فایل.cs`: the Run window prints the path intact (one argument, spaces + Persian).
8. Same tool with `$Prompt:Pattern$` asks for text; cancelling aborts. `$SelectedText$` containing `"` and `&` arrives unchanged (use `echo`-like tool such as a small .exe printing argv).
9. Output modes: hidden (toast), terminal (typed into PowerShell and cmd profiles), detached (VS Code opens, IDE stays responsive, no console window flashes — if one does, tell the next agent). “Run through shell” with an argument `a'b`. “Save all” and “Reload after run” (use a formatter).
10. Tools ▸ External Tools lists the tool; enable the Explorer / editor checkboxes → context menus show it; Keymap page: search “externalTool” and bind `Ctrl+Alt+1`; it runs. A workspace-scope tool asks for trust once.
11. Check suggestion arguments: `explorer /select,` (backslashes), `code -g file:line:col`, WinMerge/BCompare with the prompt, Snoop start, Notepad++ `-nLINE`.
**Scratch files**
12. `Ctrl+Alt+Shift+Insert` → C# Program → file appears under Explorer ▸ Scratches; the bar shows “Run Scratch”. `Ctrl+Shift+F10` runs strategy A (SDK < 10) or B (SDK 10+, after the probe): output incl. Persian text in the Scratch Console and Run window; last-run info is listed in the Scratches view.
13. Add `#:package Newtonsoft.Json@13.0.3` and use `JsonConvert`: runs under A and B. `//#:package` form works under A. Unknown package → `NU1101` listed in the console diagnostics. Syntax error → `CS…` entry; click jumps to the line.
14. Settings ▸ Tools ▸ Scratch Files: force A, force B on an old SDK (falls back to A with a note). “Check dotnet run file.cs Support” reports the SDK version and probe result.
15. Stop button during `while(true)`: process tree dies. Create >20 scratch runs of different files: `data\cache\scratch` keeps ≤ 20 folders. *Clean Up Scratch Build Cache* empties it.
16. Promote… a class scratch into a project subfolder: namespace equals `<RootNamespace>.<Sub.Folder>`. Delete/rename from the Scratches view; Search Everywhere “Scratch: …”.


## Agent 29 — Generated Sources, Entity Framework, Performance Monitor
**Generated sources**
1. Open the WPF sample solution, build. Explorer ▸ project ▸ **Generated** ▸ expand: *Markup* lists `MainWindow.g.cs`, `MainWindow.g.i.cs`, *Global usings*, *Assembly info*. Open `MainWindow.g.cs`: read-only, banner “Generated — do not edit”, *Open source markup* opens `MainWindow.xaml`. Typing does nothing; Delete/F2 on the node do nothing.
2. Rebuild while the node is expanded: list refreshes within ~2 s (no flicker, no CPU spike). Collapse and close the solution: no watcher remains (Resource monitor: no handle on `obj`).
3. Project context menu ▸ **Emit Generated Files…**: preview shows two `+` lines; accept; csproj keeps comments, BOM and CRLF; build with CommunityToolkit.Mvvm: `Generated/CommunityToolkit.Mvvm.SourceGenerators/…` appears under *Source generators*. Run again: preview shows `-` lines, accept: properties gone, original text restored byte-for-byte (compare in Git).
4. In a view-model with `[ObservableProperty]`: **Show Generated Code for This Class** (`Ctrl+Alt+Shift+G`) lists/opens the toolkit output; in `MainWindow.xaml.cs` it finds `MainWindow.g.cs`. Go to Definition on `InitializeComponent()` lands in the read-only `.g.cs` with the banner.
5. (P2) With emit off: Go to Definition on a generated member — if the server returns `roslyn-source-generated:`, text opens read-only; otherwise nothing breaks. Record the actual request/URI in DECISIONS.
**Entity Framework** (sample: console/WPF project + `Microsoft.EntityFrameworkCore.Sqlite`, an `AppDbContext`, no `Design` package)
6. Tools ▸ Entity Framework: DbContext project/startup/context are preselected; banner “dotnet-ef is not installed” (if so) → **Install… ▸ Portable**: log shows `dotnet tool install dotnet-ef --tool-path …\data\tools\dotnet-ef`, chip shows version. Settings ▸ Entity Framework ▸ tool location “dotnet ef only” re-detects.
7. Banner “does not reference …Design” → **Add package**; then **Refresh**: migrations list empty (“No migrations yet.”). Note the EF Core version used for Design = project version.
8. **Add Migration…** `Initial`: name validation blocks `2fast`; file opens in the editor; Local History has a snapshot of the folder (when files existed). Add a second one, then **Remove Last**: confirmation, files removed, snapshot rolled back.
9. **Update Database…** (SQLite file): Pending → Applied chips after refresh (check whether the installed tool prints `(Pending)`; whether `--json` was used is visible in the log). **Script…** idempotent to a file, opens it. **Drop Database…** asks twice; database file gone. Connection override is not in settings.json nor in the log (`"***"`).
10. Error guidance: remove the Design package → command shows the banner with the fix button; add a second DbContext → “More than one DbContext” → *Choose DbContext*; `--no-build` right after a code change → build-related guidance; Cancel during a long `database update` kills the tree.
11. Persian text in a migration name comment/log line renders correctly (log uses `dir=auto`).
**Performance**
12. Run the WPF app; open Tools ▸ Performance Monitor: after ~3 s CPU/working-set/private charts move; compare with Task Manager (CPU relative to machine). Hover shows values; Pause freezes; Copy CSV pastes ≥ 1 row per sample. Threads show n/a.
13. Hide the window (switch to another bottom tab): Task Manager shows no periodic activity from Kekenik; reopen: history preserved. Close the app: status “Process exited — history kept”, sampler stops. Power Save Mode on: interval ≥ 3 s.
14. Debug (F5) the app: selection switches to “Debugged process (PID n)” (needs netcoredbg `process` event; else use the PID field). Attach by PID of any exe works.
15. dotnet-counters: **Install (portable)**; note the mode shown (`monitor-json` / `collect` / `monitor-table`) and paste a few raw lines into DECISIONS. Start counters: GC heap, allocation rate, gen0/1/2, exceptions (throw a few), thread-pool queue move. Stop counters ends the process (no `dotnet-counters.exe` left). Run the *Counter Parser Self-Checks* action: 6 passed.


## Agent 30 — Workspace Trust, self-update, spell checker (verify on Windows)
**Trust**
1. [ ] Open a folder that is not in `trust.trustedPaths`: the dialog appears *before* the explorer fills; “Open in Restricted Mode” → banner “Restricted Mode — Trust this workspace…”, status-bar badge.
2. [ ] Restricted: Build/Run/Test/Publish/EF menus are greyed or show “Requires a trusted workspace” with **Trust…**; a new terminal is refused; Output ▸ Language Server says it was not started; XAML preview says “Restricted Mode…”; debug F5 refused; External Tools refuse; Scratch run refused. Editing, Find in Files, Settings, Git log/diff/status still work.
3. [ ] Restricted + Git: commit works, hooks do **not** run (put `echo HOOK>&2 & exit 1` into `.git\hooks\pre-commit` and confirm the commit succeeds with the one-time toast); with the folder trusted the hook runs and blocks.
4. [ ] Click **Trust…** → “Trust this folder”: banner disappears, terminal / build / language server start **without restarting the app**.
5. [ ] Choose “Trust parent folder (D:\Projects)”: a sibling project opened later is trusted without a prompt. A folder named `D:\Projects2\x` still prompts.
6. [ ] Settings ▸ Security ▸ Workspace Trust: list shows entries; Remove → new builds/terminals are refused at once; running terminal keeps running until closed; after restart the prompt returns.
7. [ ] `startupPrompt = untrustedOnly`: choose Restricted once, reopen → no prompt; `never` → opens restricted silently; `enabled = off` → everything works, no banner.
8. [ ] Open via drag & drop, via `KekenikCode.exe D:\path`, via File ▸ Open Recent and via startup restore: all prompt for an untrusted folder.
9. [ ] Welcome ▸ New Project still works (creates, trusts and opens the folder). Drag a single `.cs` file onto the window: editing works, Run is refused.
10. [ ] Edit the workspace settings file to contain `"security.workspaceTrust.enabled": false` → no effect (app-level only).

**Updates** (do this on a *copy* of the portable folder)
11. [ ] Without a manifest URL: Help ▸ Check for Updates… says it is not configured. `http://` URL is refused in Settings and in the dialog.
12. [ ] Publish a test release with the release workflow (or host `latest.json` + zip): Check shows version, notes, size, the unsigned warning. “Skip this version” silences auto-check; clear the setting to see it again. An older manifest needs the “Install anyway” checkbox.
13. [ ] Download: progress moves, Cancel stops it and removes `.part`; a manifest with a wrong sha256 → “SHA-256 … does not match”, file deleted; a manifest size larger than Settings ▸ Maximum download size → refused before downloading.
14. [ ] Restart and update: app closes, restarts as the new version; About shows it; `data\` untouched (settings, tools, logs present); `KekenikCode.exe.old` and `tools.old\` exist; `data\logs\update.log` ends with “done”.
15. [ ] Rollback: make the package invalid after hashing (e.g. host a zip whose `tools\` contains a locked file, or temporarily deny write on the folder); log shows FAILED + “restored the previous executable”, the old version starts again.
16. [ ] Antivirus / SmartScreen: note any prompt for `apply.ps1` / powershell (`-ExecutionPolicy Bypass -WindowStyle Hidden`) and for the relaunched exe.
17. [ ] Run the app from a folder inside a Job-restricted launcher (e.g. started from another tool) and confirm the helper still survives the exit (breakaway fallback path).

**Spell checker**
18. [ ] Settings ▸ Editor ▸ Spelling ▸ enable: Task Manager shows memory rising by roughly the page’s estimate for English; typos in comments/strings get dotted underlines; quick fix lightbulb offers 5 replacements, add to dictionary, ignore in file.
19. [ ] Put `fa.aff` + `fa.dic` in `data\dictionaries\fa\`, add `fa` to Languages: Persian comments are checked (ي/ك typed with Arabic letters are accepted as ی/ک); note memory with en + fa loaded and the false-positive rate on verbs.
20. [ ] Power Save Mode on → underlines disappear; a >2 MB file shows none; idle for the unload time → memory drops (dictionaries listed as nothing loaded).

## Agent 10J
10J-1. Delete `%USERPROFILE%\.nuget\packages\<some package used by a project>` (keep `obj/project.assets.json`), open the solution: within ~5 s a “Restoring NuGet packages…” notification appears, the Build window shows `dotnet restore`, afterwards the project loads (Language Server log: `Successfully completed load of …csproj`), the `KK-LOAD` information hints disappear and the red errors are gone without restarting. Repeat with the network off: an error notification with Retry / Build output / Language server log; no loop. Restricted Mode: a warning explains why nothing was restored.
10J-2. C# file in a loaded project: identifiers are coloured by the Rider scheme (Language Features dump: Semantic tokens “ADVERTISES … range”, provider registered).
10J-3. Rebuild the host; run `XamlPreviewHost.exe --dump-catalog %TEMP%\c.json` → file ≈ 0.5–1.5 MB, exit code 0. In a WPF XAML file `<DataGridR` completes `DataGridRow`; `<ListView.` / `<Viewport3D>` children complete; the app log shows `xaml reflect: WPF: N types reflected …` and, in a built project, `Project: …`.
10J-4. A page with a property WPF rejects (e.g. `Foo="{x:Static local:Missing.Value}"` or a bad `Width="abc"`) still renders; the warning list says “Property 'Foo' was ignored …”.
10J-5. Solution A → B → C: in A's XAML, types from C complete and bind-check; open a second workspace: the log shows no `indexed <old project>: types 0`.

## Agent 31 — Sidebar (tool window icons)
31-1. Fresh profile (delete the app data dir): stripe shows only Explorer, Commit, Git, Terminal, Run, Debug, Problems, Structure, Find; no dialog appears.
31-2. Upgrade an existing profile (copy an old `layout` store): after start the “Customize your sidebar” dialog appears, “Keep current” is selected and all icons are still in the stripe behind it. Esc → nothing removed, dialog does not return after restart. Pick “Minimal” + Apply → only 5 icons.
31-3. Right-click empty stripe area and each icon (left, right, upper and lower group): menu opens in < 50 ms, categories Project / Code / Run & Debug / Version Control / Tools / WPF & XAML / Other, ✓ marks, Alt+N text. Click several items: menu stays open, icons appear/disappear immediately. Esc / click outside closes. Restart: same icons.
31-4. Type in the menu: filter field is focused, list narrows, Enter toggles the first match; footer (Show All / Hide All Except Active / Reset to Default / Presets ▸ / Sidebar Settings…) stays visible at 768 px height.
31-5. Uncheck an open window (e.g. Git): panel closes, toast “Hidden ‘Git’” with Undo; Undo brings back icon AND panel.
31-6. Hidden window: Alt+N, View ▸ Tool Windows, Ctrl+Shift+A “Tool Window: NuGet”, “⋯ All Tool Windows” (and Ctrl+Alt+Shift+W) all open it; a dimmed dotted icon shows while open and disappears on close. “Keep in Sidebar” on its menu makes it permanent. Run ▸ Build/Debug auto-open their windows with a temporary icon when hidden.
31-7. Drag an icon within a group (blue insertion line), to another group, to the right stripe, onto an empty group. Move Up/Down and Move to ▸ from the icon menu give the same results. Moving an open window re-opens it on the new side. Restart keeps order/placement.
31-8. Window height 768 (and 600): icons that do not fit collapse into “⋯ N more”; the menu lists them with the open one checked; enlarging the window restores them. Compact stripe (28 px) shows more icons.
31-9. Settings ▸ Appearance & Behavior ▸ Tool Windows (search “sidebar”, “stripe”, “icons”): checkboxes, placement select, drag handle (also Up/Down on the handle), presets, Reset to default, compact/spacing/numbers/hover-reveal/tooltips options take effect live.
31-10. Hover-to-reveal on: stripes vanish; moving the pointer to the window edge shows them over the editor (no layout jump); Tab into the stripe reveals it.
31-11. Keyboard: Tab to the stripe (one tab stop), Up/Down/Home/End move, Enter/Space toggle, Menu key / Shift+F10 opens the stripe menu, screen reader announces toolbar / pressed.
31-12. Workspace override: open a WPF solution, Settings ▸ Tool Windows ▸ “Use current icons for this workspace only”, change icons, open another folder → app-wide icons; reopen the first → its own set. Enable “Choose the preset by project kind” and open a WPF solution without override → WPF preset applies once.
31-13. Light and dark theme, 125 % / 150 % / 200 % DPI: active icon background, hover, dotted temporary outline and number badges are crisp; Reduced motion / Power Save: no animation on drag visuals.
31-14. Settings export/import contains the `sidebar.*` keys.


## Agent 32 — UI overhaul (menus, dropdowns, dialogs, tokens)

Do each test in **Islands Dark and Islands Light**, at Windows scaling **100 %, 125 %, 150 %** (and once at 200 %).
* 32-1 **Menu crispness:** right-click in the editor. Borders, separators and text must be sharp (no blurry or doubled 1 px lines, no half-pixel text). Icons 16 px aligned in one column, labels aligned even where an item has no icon.
* 32-2 **Menu anatomy:** editor menu has ≤ 12 top-level rows; “Persian Text ▸” holds the two Persian helpers; shortcuts right-aligned and dim; disabled rows dimmed (no hover); open any menu with a checked item (View ▸ Tool Windows) — check mark in the icon column, no extra empty column.
* 32-3 **Open speed:** open a 100-item menu (Settings ▸ Tool Windows or Search Everywhere filter menus): it must appear instantly (< 50 ms). In DevTools (F12 with Advanced ▸ Enable DevTools) run `__kkMenuPerf()` and write the numbers into UI_GUIDE.md.
* 32-4 **Submenu hover bridge:** open Explorer ▸ New ▸ …; move the pointer *diagonally* from the item toward the submenu across the rows below — the submenu must stay open; hovering a different row without heading for the submenu switches after ≈ 120 ms; near the right window edge the submenu flips to the left.
* 32-5 **Keyboard:** arrows/Home/End/PageUp/PageDown, Right opens, Left/Esc closes one level, Enter/Space runs, **single letters** run `&`-mnemonic items (main menu ▸ File ▸ press the underlined letter), other letters type-ahead, Alt shows the underlines, Shift+F10 / Menu key opens at the focused element, focus returns to the opener after Esc.
* 32-6 **Long menus:** with the window ~500 px high, open the editor menu: chevrons appear, hover scrolls, nothing overflows the window; menus with > 12 entries show the filter field and typing filters.
* 32-7 **Persian:** a tab with a Persian file name (clean descenders, not clipped), a Persian label in Open Recent, a Persian row in a dropdown, a Persian tree node — correct shaping, right vertical metrics, columns still aligned.
* 32-8 **Dropdowns:** every former `<select>` (Find ▸ Scope, Git log branch filter, Tests TFM, Debugger thread, Cleanup profile, External Tools, History compare …) opens the styled menu below the button, same height as inputs, current value checked, Up/Down/Enter/Space open it, long lists get the filter.
* 32-9 **Settings ▸ Appearance:** Density (rows/menus/tabs resize live), Accent (presets + custom hex; primary button text stays readable), Corner style, Animations (None = no motion), Menus options (icons off removes the column; shortcuts off; unavailable items = hide). Settings rows: two columns, switch for booleans, number stepper, modified dot + reset icon.
* 32-10 **Dialogs:** Settings, New Project, Edit Configurations, History, Publish: header with ✕, body scrolls when the window is short (footer stays visible), Enter = primary, Esc closes, Tab stays inside, focus returns.
* 32-11 **Tooltips:** 500 ms delay, second neighbouring button shows faster, shortcut chip right-aligned, never clipped at the window edge.
* 32-12 **Scrollbars:** 10 px rounded thumb that grows on hover in trees, lists, dialogs and the Monaco editor; no layout jump when a scrollbar appears in tool windows.
* 32-13 **Monaco widgets:** completion list, hover, parameter hints, Ctrl+F widget, rename box: rounded corners, border, shadow and UI font consistent with menus; selected completion row readable in both themes.
* 32-14 **Contrast:** inactive-panel selection (select a tree row, click into the editor) still visible but dim; links/accent text readable in both themes; primary button with each accent preset.
* 32-15 **Tabs:** active indicator under the active tab; modified dot becomes ✕ on hover; Persian names; drag a tab (drop marker still visible).

## WPF roadmap W1 — XAML typing (needs the real desktop app / WebView2)
Everything below was proven in headless Chromium 161 + Monaco 0.58 and in the simulator; WebView2 (Windows) is UNVERIFIED.
1. [ ] (Automated: `node scripts/run-wpf-roadmap-checks.mjs`, suite *W1 typing harness*.)
2. [ ] In a `.xaml` file type `<Grid` then `>` → `</Grid>` appears after the caret; Ctrl+Z once removes both `>` and `</Grid>`.
3. [ ] Put the caret in `Button` of `<Button>…</Button>`, **immediately** type `x` (no pause) → both tags show `Buttonx`; Ctrl+Z once reverts both. Repeat from the end tag.
4. [ ] Select the whole name with a double-click and type `Border` → both tags renamed (also for `local:Foo` and `Grid.RowDefinitions`).
5. [ ] Backspace the whole name, then type a new one → both tags follow.
6. [ ] `<Button Content="x" ` + `/` → `/>`; `<Button` + `/` → `<Button/>`; `/` inside `Source="a/b"` stays a plain slash.
7. [ ] `Content` + `=` → `Content=""` with the caret inside and the suggest list open; `{` inside the quotes → `{}` with markup extensions listed.
8. [ ] Inside `<Button Content="a" Width="2"` press Enter → the new line starts under `Content`.
9. [ ] Type `</` below an unclosed element with an existing `</Grid>` on the next line → the unclosed element's name is completed.
10. [ ] Settings ▸ Editor ▸ XAML ▸ Typing: switch each toggle off → the matching behaviour stops (no reload).
11. [ ] Ctrl+/ on two selected XAML lines → one `<!-- … -->` around the selection (documented behaviour); a second Ctrl+/ unwraps.
12. [ ] A C# file in the same window: tag rename does not appear (linkedEditing stays off for non-XAML editors).

## WPF roadmap W2 (XAML language core)
1. **Grid shorthand, net10 project**: in a `net10.0-windows` WPF project type `<Grid ` → `ColumnDefinitions` / `RowDefinitions` appear (detail "string (shorthand) · .NET 10+"). Accept it, type `*, Auto, 2*`: the list offers tokens and the detail counts definitions. Build + run the app: the window loads with those columns.
2. **Same file in a `net8.0-windows` project**: warning `xaml.featureNeedsNet10` on the attribute name (and the completion entry shows "⚠ needs .NET 10+"); the app really fails at load time (XamlParseException) — confirms the gating text.
3. `Grid.Column="5"` with `ColumnDefinitions="*,*"` → warning "outside the declared columns (2 defined)". `ColumnDefinitions="*,,*"` → error on the empty entry. Attribute + `<Grid.ColumnDefinitions>` together → error (WPF reports a duplicate property).
4. Lightbulb on a Grid: "Convert Grid definitions to shorthand (.NET 10)" (only when every definition has just Width/Height) and "Expand shorthand Grid definitions"; undo restores the text in one step. Settings ▸ Editor ▸ XAML ▸ "Grid definitions: shorthand" = always/never/auto changes snippets (`grid2x2`, `gridrc`) and "Add missing Row/Column definitions".
5. `<StackPanel><Button ` → no `Grid.Row`, `DockPanel.Dock`, `Canvas.Left`; inside `<Grid>` they are at the top; typing `Grid.` inside the StackPanel lists them with "⚠ not applicable here". `Grid.Row="1"` under a StackPanel gets a hint.
6. `<Style TargetType="Button"><Style.Triggers><Trigger Property="` lists `IsMouseOver`, `IsPressed`, `IsKeyboardFocused`; `<Window.` lists only property elements; `ThemeMode="Dark"` on Window works in a net9+ project (Fluent look) and completes `None/Light/Dark/System`.
7. **Reflection dump** (needs the real host): `XamlPreviewHost.exe --dump-catalog out.json` → in `out.json` `Grid.Row` has `"target":"UIElement","attachedFor":{"children":["Grid"]}`, `ToolBar.OverflowMode` has `"descendants":true`, `IsMouseOver` has `"readOnlyDP":true`; an `[Obsolete]` property has `"obsolete":true` and is struck through in completion. Record dump time and file size in HANDOFF-W3.
8. FontFamily completion still lists the static fallback until W3 registers a font provider.


## WPF roadmap W3 — preview engine (needs Windows 10 + .NET Desktop Runtimes)
1. Install .NET 8 **and** 10 Desktop Runtimes. Open a project with `<Grid ColumnDefinitions="Auto,*">` → preview renders two columns; Settings ▸ XAML Preview shows "the host runs WPF 10". With only .NET 8 installed the Grid still renders (polyfill; a warning says so).
2. Project `net10.0-windows` previewed on a machine with only .NET 8: yellow banner "Preview runs on WPF 8 but this project targets net10.0-windows …", **Fix** opens the .NET 10 download page, **Copy command** = `winget install Microsoft.DotNet.DesktopRuntime.10`. Uninstall all runtimes → the red card names the project's major.
3. `ThemeMode="Dark"` on the Window (and on `Application` in App.xaml) with WPF ≥ 9: controls use the Fluent dark style; on WPF 8 a warning, Aero2.
4. Fonts: install a font **for the current user only** (double-click ▸ Install), type `FontFamily="` → the family is listed; hover shows ✔ installed; a misspelled family gets a hint "not installed"; the preview shows the font (a "installed for the current user only" warning may appear). Persian family names (localized) are accepted.
5. Project fonts: `/Fonts/#Vazirmatn`, `./Fonts/#Vazirmatn`, `pack://application:,,,/Fonts/#Vazirmatn`, `pack://application:,,,/MyApp;component/Fonts/#Vazirmatn`, `<Setter Property="FontFamily" Value="/Fonts/#Vazirmatn"/>` render with the font; a wrong family/folder gives a clear warning.
6. **XAML Preview: Diagnostics…** — copy the report (steps and meaning of each line: HANDOFF-W3 "Preview Diagnostics"). Probe an installed font ⇒ APPLIED; a missing one ⇒ "same as fallback".
7. Two editor tabs (W4 will use sessions): `previewHost` v2 — no UI yet; just verify nothing regressed (preview, hit-test, restart after killing the host process in Task Manager).
8. `XamlPreviewHost.exe --selftest --out out` → exit code 0, `selftest.png`, `selftest-grid.png` (3 columns), `selftest-fonts.txt`; `--diagnostics --font "Segoe UI"` prints the report. Or download the artifact of the GitHub workflow `ci-check`.
9. First `Fonts` completion after opening the preview: list contains the user/project fonts; the cache file `xaml-catalog\fonts.json` appears in the app-data folder.


## WPF roadmap W4 — preview sessions & design surface (Windows)
1. Open two `.xaml` files; in each tab click **Split** (top-right `Code | Split | Design`). Zoom one to 200 %, change its background/size, click an element in it → the other tab's picture, zoom and selection are unchanged. Switch tabs back and forth: each pane shows its own state instantly (no re-render when the file is unchanged).
2. Close a tab and reopen it: layout (Split/Design, side/stacked, pane width), zoom, size, DPI, background, theme/flow/culture are restored. Restart the IDE: same.
3. Rename a `.xaml` in the Explorer while its tab shows a split preview: the pane keeps its picture/zoom, re-renders under the new name; no leftover pane for the old name.
4. Tool window: *Follow active editor* switches with the tab; **Pin to this file** keeps showing that file while other files are edited; a file shown in a pane **and** the tool window renders once (Services ▸ XAML Preview ▸ *Preview sessions* counts one).
5. **Design** mode hides the code (Monaco comes back intact with caret/undo when you return to Code); **Stacked** puts the pane below; drag the grip.
6. Breadcrumb: select an element → `Window › Grid › … › Button#Save`; click a crumb → selection in the editor; **Zoom to**; **Isolate** (a nested element with `d:` attributes and an inherited `xmlns:local`): picture shows only that element, clicking it still selects the right source range; *show all* returns.
7. **View ▸ Flow Direction ▸ RTL** and **Language ▸ fa-IR** on a Persian UI: layout mirrors, numbers/dates in bindings follow the culture (needs the rebuilt `XamlPreviewHost.exe`). **Theme ▸ Dark** on WPF 9+/10: Fluent dark; on WPF 8 the item is disabled/warning.
8. Memory: open 6 large XAML files in split, watch Services ▸ *Preview sessions* (decoded MB ≤ cap, hidden sessions drop to 0 live). Task manager: the IDE does not grow while switching tabs for 2 minutes; hidden window ⇒ no preview CPU.
9. Keyboard on the focused surface: `+`/`-`/`0`/`1`, arrows, `Esc`, `Tab` cycling of overlapping elements; right-click menu: Go to XAML, Copy Element XAML, Copy as Image, Isolate, Show in Structure.
10. Kill `XamlPreviewHost.exe` while two panes are visible: both re-render once (active first); a hidden tab re-renders only when shown.

## WPF roadmap W5
Full numbered script with expected results and "what to send": `docs/wpf-roadmap/ACCEPTANCE.md`. Items that only a Windows 10 22H2 machine can confirm:
- [ ] Lightbulb (Alt+Enter) shows the W5 fixes on `xaml.virtualizationKiller`, `xaml.redundantAttribute`, `xaml.unusedResource`, duplicate `Name`/`x:Name`, Click→Command, Create command; each applies and Ctrl+Z undoes it in one step.
- [ ] Settings ▸ Editor ▸ XAML ▸ Diagnostics lists `xaml.inspections.*`; changing a severity/off updates markers without reopening the file.
- [ ] Power Save: emptyText/gridOverlap/unused-resource markers disappear; virtualization/redundant ones stay.
- [ ] C# 15 view model (`union`, `closed`, extension block, `field`) → no false XAML binding warnings; Roslyn LS shows no errors for them on SDK 11 (LangVersion preview).
- [ ] `net11.0-windows` WPF project: build, run, hot reload, breakpoint, bindings panel.
- [ ] `dotnet --list-sdks` with 8 + 11 installed → New Item/global.json uses the 11.x SDK actually installed (never an uninstalled one).
- [ ] Task Manager ceilings with 3 previews in Power Save (ACCEPTANCE §5).
- [ ] `npm run build` on a ≥ 3 GB machine (sandbox OOM, same as W2/W4 baseline); then `node scripts/check-bundle.mjs`.

## C# language server startup (real Roslyn)

1. [ ] Open a multi-project WPF solution with a `.cs` file (including a `*.xaml.cs`) already open. The log shows no `*.xaml.csproj has unresolved dependencies` and no extra restore for a single file; diagnostics, hover and breadcrumbs appear once the status is ready.
2. [ ] Time from start to “Language server ready” on a low-end PC, first run without `obj/` folders: the “did not report that the project finished loading” warning must not appear.
3. [ ] While it is still loading: type in the file, close another one, run Restart Language Server. After ready the file content is analysed as typed.
4. [ ] Services ▸ Output ▸ Language Features ▸ Copy report: `projects.dotnet_enable_file_based_programs = false`, Code lens has a provider line, cancelled requests are not `ERROR`.
5. [ ] Open a folder with only loose `.cs` files: completion and diagnostics still work.

## Kekenik Profiler — foundation (relay agent 01) ⏭ unverified on a real desktop
- [ ] Portable ZIP contains `tools\\profiler-host\\ProfilerHost.exe`.
- [ ] *Tools ▸ Profiler* (`Ctrl+Alt+Shift+O`) opens; in a trusted folder the status becomes **Ready** and the checks show plausible memory, disk and .NET values (compare with Task Manager / Explorer).
- [ ] Rename `tools\\profiler-host`: the window says **Not installed** and nothing else breaks.
- [ ] Restricted Mode: the window says the folder is not trusted; no `ProfilerHost` process appears.
- [ ] Close the window and wait `profiler.idleStopMinutes`: `ProfilerHost` disappears from Task Manager.
- [ ] Without a .NET 10+ runtime: a readable message, no modal “.NET required” dialog.
- [ ] Task Manager: idle working set of `ProfilerHost` ≤ 60 MB.
- [ ] Dark and light theme: the window is readable.
- [ ] Performance Monitor still picks the app process of a `dotnet run` session.

## Kekenik Profiler — capture engine (relay agent 02) ⏭ unverified on a real desktop
Run in a terminal with the packaged host (`tools\profiler-host\ProfilerHost.exe`):
- [ ] `collect --launch <your WPF app>.exe --profile startup --seconds 15 --out %TEMP%\kk` saves a session; the app window appears normally and stays open afterwards.
- [ ] `collect --pid <running .NET app> --seconds 10 --out %TEMP%\kk`: `state: saved`, `lostEvents: 0`, plausible `runtimeVersion` and `configuration`.
- [ ] An app started "as administrator" → `E_ACCESS_DENIED`; an x86 app → `E_ARCH_MISMATCH`; a .NET Framework app → `E_NOT_DOTNET`.
- [ ] A project path with Persian characters and longer than 260 characters records normally.
- [ ] Task Manager: `ProfilerHost` stays ≤ 250 MB during a 30 s recording of a busy app.
- [ ] `trace.nettrace` opens in PerfView.

## Kekenik Profiler — release candidate (relay agent 13) ⏭ all unverified on a real desktop

Do the whole list on Windows 10; repeat 14–15 and 24–25 on a 4 GB VM. Mark ✅ or ❌.

| # | Check | Expected | ✅/❌ |
|---|---|---|---|
| 1 | Unzip the portable package on Windows 10. | `tools\profiler-host\ProfilerHost.exe` and `ProfilerHost.version` exist. | |
| 2 | Help ▸ About. | Shows “Profiler component (ProfilerHost) 0.2.0”. | |
| 3 | Settings ▸ Updates ▸ check for updates. | Works as before (result or a clear message). | |
| 4 | Open the Profiler (Ctrl+Alt+Shift+O) in a trusted folder. | Status Ready; memory, disk and .NET values are plausible. | |
| 5 | Open it in a Restricted Mode folder. | Explains trust; no `ProfilerHost` in Task Manager. | |
| 6 | Rename `tools\profiler-host` and reopen. | “Component was not found” card; the rest of the IDE works. | |
| 7 | On a PC with only the .NET 8 runtime, open the Profiler. | It starts. | |
| 8 | On a PC without .NET 8+, open the Profiler. | Readable runtime message with a download link; no modal dialog. | |
| 9 | Block `ProfilerHost.exe` with the antivirus. | Message mentions antivirus; no crash. | |
| 10 | Task Manager: idle working set of `ProfilerHost` before the first recording. | ≤ 60 MB. | |
| 11 | Close the window, wait the idle time (3 min). | `ProfilerHost` disappears. | |
| 12 | Kill `KekenikCode.exe` in Task Manager while the Profiler is open. | `ProfilerHost` disappears within a few seconds. | |
| 13 | Create the Playground, build it. | Builds without errors. | |
| 14 | **4 GB VM:** open the Profiler. | Low-memory note appears once, in plain language. | |
| 15 | **4 GB VM:** record the Playground while watching Task Manager. | Default 20 s; host ≤ 250 MB; PC stays usable. | |
| 16 | 8 GB+ PC: record the Playground for 30 s. | Host ≤ 250 MB during capture, ≤ 400 MB during analysis. | |
| 17 | Scenario *Slow report*. | Finding `ui.blocked`; Go to code opens the right line. | |
| 18 | Scenario *Exceptions as control flow*. | `exc.storm` on Insights and Events. | |
| 19 | Scenario *Allocation storm*. | Allocation or LOH finding; GC page shows collections. | |
| 20 | Scenario *Waiting on async code*. | `ui.sync-over-async`, marked Suspected. | |
| 21 | Scenario *Leaky window*, then snapshot. | `leak.event-handler`, Suspected; “Why alive?” shows the chain. | |
| 22 | Scenario *Timer*, then snapshot. | `leak.dispatcher-timer`, Suspected. | |
| 23 | Scenario *Healthy baseline*. | No problem reported; healthy things are named. | |
| 24 | Take 3 snapshots and compare the first and last. | Diff opens; low-memory PC shows type counts only. | |
| 25 | Open every page: Overview, Live, CPU, Threads, Memory, GC, Events, Freezes, Insights, Sessions. | Each shows data or a clear empty state; no error boundary. | |
| 26 | CPU ▸ Flame graph: zoom, export PNG and SVG. | Smooth; files open. | |
| 27 | Object list and fields in Memory. | Text is hidden; numbers visible. Turn the setting on: text appears. | |
| 28 | Editor after a recording. | Heat bars, CodeLens, Problems (source Profiler), Explorer badge. | |
| 29 | Press Cancel during analysis and during a snapshot. | Stops within 1 s. | |
| 30 | Press Stop during a recording. | Saved and analyzed. | |
| 31 | Close the target app during a recording. | Session kept, says the app closed. | |
| 32 | End `ProfilerHost` in Task Manager during a recording. | Clear error; after restart the session is listed as Incomplete. | |
| 33 | Close the IDE during a recording, reopen. | Session saved or Incomplete; no orphan process. | |
| 34 | Start a recording in two IDE windows. | The second says another window is already recording. | |
| 35 | Record onto an almost full disk (small VHD). | Refused below 300 MB free, or stops and says the disk became full. | |
| 36 | Run the target as administrator and attach. | Access-denied message with a hint. | |
| 37 | Attach to an x86 app. | Architecture message. | |
| 38 | Project in a path with Persian letters and > 260 characters. | Build, record and Go to code work. | |
| 39 | Change the PC clock during a recording. | Duration stays correct. | |
| 40 | Dark and light theme, 100 / 125 / 150 %. | Readable, charts sharp, no overlap. | |
| 41 | Keyboard only: rail, tables, dialogs. | Everything reachable, focus visible. | |
| 42 | Open/close the Profiler and switch pages for 2 minutes; watch the WebView2 processes. | Memory returns to about the earlier level (note the values: ___ → ___ MB). | |
| 43 | After closing everything, wait 5 min. | No `ProfilerHost`; RAM returned. | |
| 44 | Settings ▸ Tools ▸ Profiler ▸ clean up recordings. | Sessions removed, size drops. | |
| 45 | Disable the Profiler plugin. | No profiler menu, lens, badge or process remains. | |
