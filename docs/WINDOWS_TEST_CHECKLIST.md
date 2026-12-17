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
