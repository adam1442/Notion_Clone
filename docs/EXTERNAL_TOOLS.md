# EXTERNAL TOOLS (Agent 27)

Code: `src/features/externalTools/`. Settings ▸ Tools ▸ External Tools.

## Data
`externalTools.tools` (app scope) and `externalTools.workspaceTools` (workspace scope) hold arrays of
`{ id, name, program, args, cwd, env, output, saveAll, reload, throughShell, scope, inToolsMenu, inExplorerMenu, inEditorMenu }`.
The settings page offers a table (Add / Edit / Duplicate / Delete / Run / Import / Export as JSON) and a *Detected tools* list.

## Macros
`$FilePath$ $FileDir$ $FileName$ $FileNameWithoutExtension$ $ProjectFile$ $ProjectDir$ $SolutionFile$ $SolutionDir$ $SelectedText$ $LineNumber$ $ColumnNumber$ $ClipboardText$ $Prompt:Label$ $Env:NAME$`.
Path macros use the OS separator (backslashes on Windows — `explorer /select,` needs them). A macro that has no value in the current context aborts the run with a readable message.

## Safety (no shell injection)
1. The **argument template is split into argv first** (whitespace, `"…"`, `'…'`), **then** macros are expanded inside each token. A value with spaces, quotes, `&`, Persian letters… is always exactly one argument.
2. The process is spawned with an argument array (`ProcessService.spawn/run`); `cmd /c` is never used.
3. *Run through shell* is opt-in and uses PowerShell with every argument single-quoted literally (`'` → `''`). In **Terminal tab** mode the command line is typed into the shell with PowerShell- or cmd-style quoting depending on the tab’s profile.
4. Programs without a path are resolved with `which`; an unknown program gives a message, not a crash.
5. Workspace-scope tools ask once per workspace (stored in the KeyValueStore, like the XAML-preview trust, D-25B-4) before the first run.

## Output modes
- **Output window**: a session in the Run tool window (`startCustomRun` in `run/runService.ts`: ring buffer, stop, tree-kill, tab replaced on re-run).
- **Terminal tab**: new terminal at the working directory, command typed in.
- **Hidden**: `process.run` (10 min timeout), toast on success / failure with the first stderr lines.
- **Detached GUI**: `spawn` with `killTreeOnExit: false`.
*Save all before run* / *Reload files after run* (clean open documents are re-read from disk).

## Where tools appear
Every tool registers action `externalTool.<id>` → Find Action / Search Everywhere, the keymap page (bind any shortcut), **Tools ▸ External Tools** (checkbox *Show in Tools menu*), Explorer context menu and editor context menu (checkboxes per tool). Also: *Configure External Tools…*, *Run Last External Tool*, *Compare Current File with External Tool…* (setting `externalTools.diffTool`; **not yet wired into the Git panel**).

## Detected suggestions
Windows Terminal (`wt`), Explorer, VS Code (`code`), Visual Studio (`devenv`), Snoop, ILSpy, dotPeek, WinMerge, Beyond Compare, KDiff3, PowerShell, Notepad++ — found via PATH and well-known folders; one click adds a prefilled tool. The exact CLI arguments of each third-party tool are **assumptions** (see checklist).
