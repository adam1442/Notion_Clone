# XAML ↔ code-behind: generated code sync + editor fallback (Agent 16)

## What is generated, and why the server may not see it
In WPF the fields for `x:Name` / `Name` elements and `InitializeComponent()` are **not in your source**. The MSBuild markup compiler (`MarkupCompilePass1` in `Microsoft.WinFX.targets`) writes them to `obj/<cfg>/<tfm>/<relative dir>/<File>.g.i.cs` (design-time) and `<File>.g.cs` (real build). A C# language server only knows them if its design-time project load (a) ran after a restore, (b) ran the markup pass and (c) included the outputs in the compilation. Typical failure: first open, new `x:Name`, or no build yet → `CS0103 The name 'btnSave' does not exist in the current context`. This is independent of our XAML parser.

Only **root-scope** names become fields. Names inside `DataTemplate`, `ControlTemplate`, `HierarchicalDataTemplate`, `ItemsPanelTemplate`, `Style` (and anything ending in `Template`) are not members and are never offered or reported. `x:Name` and `Name` both count; `x:FieldModifier` changes the modifier (default `internal`); non-UIElement objects declared directly in the scope (brushes, storyboards …) also get fields.

## Modules (`src/features/xaml/codebehind/`)
| File | Role |
|---|---|
| `names.ts`, `clr.ts`, `types.ts` | pure: root-scope name extraction (≤ 500), CLR type names for catalog types, change signature (class + names + handlers) |
| `filter.ts`, `transform.ts` | pure rules + the diagnostics hook (`registerDiagnosticTransform` in `lsp/stores/diagnosticsStore.ts`, applied to Problems **and** editor markers) |
| `nameMap.ts`, `members.ts` | code-behind ↔ XAML pairing (x:Class partial parts via `CsIndex`, fallback `X.xaml.cs`), member lists from catalog / `CsIndex` |
| `provider.ts`, `activate.ts` | Monaco completion / hover / go-to-definition for `csharp` (lazy) |
| `generated/inspect.ts` | state of `obj/**/*.g.cs`, `*.g.i.cs`, `project.assets.json` vs csproj / XAML mtimes + presence of every field |
| `generated/commands.ts`, `service.ts`, `lsNotify.ts`, `status.ts` | generation strategies, single-flight service, language-server notification/escalation |
| `triggers.ts`, `register.ts`, `StatusWidget.tsx` | open / save / diagnostics triggers, settings, actions, status bar |
| `projectLoad/*` | “Project Load” report + view |

## Generation (P1)
1. **Need** = WPF project (UseWPF or WindowsDesktop SDK) with `x:Class` XAML whose generated file is missing or lacks a field (`needs`). A merely *older* mtime is shown as `stale` but does not trigger on open (the markup pass may leave an identical file untouched); after a verified run the XAML mtime is remembered.
2. **Restore** if `obj/project.assets.json` is missing or older than the csproj (`dotnet restore`, low-memory flags).
3. **Strategies** (first one that yields files containing every name wins; success is decided by inspecting files, never by the exit code):
   * **a** `dotnet msbuild <proj> -t:ResolveReferences;MarkupCompilePass1 -p:DesignTimeBuild=true -p:BuildingProject=false -p:BuildProjectReferences=false -p:Configuration=Debug [-p:TargetFramework=<windows tfm>]`
   * **a2** `… -t:Compile -p:SkipCompilerExecution=true -p:ProvideCommandLineArgs=true` (what Roslyn's BuildHost runs)
   * **b** `dotnet build <proj> -c Debug --no-restore` (heavy; markup passes run before `csc`, compile errors are fine)
   All: `-nodeReuse:false -m:1 -p:UseSharedCompilation=false`, env `DOTNET_CLI_USE_MSBUILD_SERVER=0`, `MSBUILDDISABLENODEREUSE=1`; cancellable; timeout `xaml.generated.timeoutSeconds` per step; single-flight per project (a request during a run schedules one re-run).
4. **Notify**: `workspace/didChangeWatchedFiles` for the generated files (Created/Changed), the csproj and the assets file + a diagnostics re-pull.
5. **Verify** (only when raw diagnostics showed unresolved XAML names): wait 15 s for them to disappear → **escalate** (Roslyn: re-send `project/open`/`solution/open` via the profile; wait 20 s) → **restart the server** once (≤ 1 per 5 min, toast “Reloading C# language server to load XAML-generated code…”, setting `restartServerIfNeeded`). csharp-ls has no re-open message and goes straight to the restart.
6. Result shown in the status bar (progress / failure), a toast on failure (“Show log” → Project Load), details in Services ▸ Output ▸ **Project Load**.

### Triggers (never on keystrokes; skipped in Power Save unless manual)
`xaml.generated.autoSync`: `off` · `onOpen` (check once per project per session after the index is ready) · `onSave` (default; additionally regenerate after a XAML save whose *signature* — x:Class, names with type/modifier, event-handler attributes — changed) . Also: the same false diagnostic persisting in a code-behind file → regenerate if files are missing, otherwise only re-notify/re-open (90 s cooldown). Manual: `xaml.regenerateGeneratedCode` (Code menu, `.xaml` tab / Explorer / editor context menus, status-bar menu), `lsp.restoreAndReload`.

## Editor fallback (P2)
Active only for C# files with a paired XAML; off with `xaml.codebehind.fallback = false`.
* **Diagnostics**: CS0103 for an x:Name or `InitializeComponent`; CS1061/CS0117 only when the first quoted type is the code-behind class and the member is an x:Name → downgraded to **Hint** (“generated at build from XAML — regenerate to refresh”) (`suppressGeneratedNameErrors`; off = untouched). Anything else is never touched, including event-handler stubs. Because the hook sits in the diagnostics store, the server's raw list is kept (`getRawDiagnostics`) and the layer steps aside by itself the moment the server stops reporting.
* **Completion**: names (Field, detail = CLR type, doc = “Defined in X.xaml:LINE”, sorted after the server) and, after `name.` / `this.name.`, catalog **properties and events** of the type and its base chain (local controls: `CsIndex` members) with the note “members from XAML catalog (properties/events only) — build for full IntelliSense”.
* **Hover** (type, file:line, opening tag) and **Go to Definition** (→ the element's `x:Name` value in the XAML; always on, the server's answer would point into `obj/`).
* **Step-aside rule** for completion/hover: hidden when generated files are verified complete, the server is `ready` and nothing is being suppressed in that file (`isServerAware`).
* **Find References** on an x:Name in XAML now also lists identifier uses in the partial-class files (token match, best-effort). **Rename** of an x:Name (existing X2 flow) already updates whole-word identifier uses in the partial class files with the preview dialog.

## Settings (Languages & Frameworks ▸ XAML ▸ Code-behind)
`xaml.generated.autoSync`, `xaml.generated.timeoutSeconds`, `xaml.generated.restartServerIfNeeded`, `xaml.codebehind.fallback`, `xaml.codebehind.suppressGeneratedNameErrors`.

## Limitations
* Windows-only toolchain: the real MSBuild/WPF targets are not available in the browser preview; a simulated markup compile (`platform/web/simMarkup.ts`) and a demo-server rule (`lsp/demo/demoXaml.ts`) exercise the flow there. Nothing was run against a real WPF SDK — see PROGRESS.
* MSBuild `CallTarget` limitation: `DesignTimeMarkupCompilation` invokes `MarkupCompilePass1` through `CallTarget`; items it adds to `Compile` are not visible to the caller target in the same build. A design-time project load may therefore produce the files but still not compile them in. If that is what happens on your machine, the Project Load view shows *files present + server still reports names*, and the fallback layer remains active (this is exactly what it is for).
* Generation runs at normal process priority (no platform API for “below normal” without Rust changes).
* Member completion has no methods (catalog has properties/events only).
* Names declared in XAML that the catalog/CsIndex cannot resolve are `unknown`: they are completed/hover-ed but get no member list and no CLR type.

## Typical blocker: MC3024 (Name + x:Name)
`Name` and `x:Name` on the same element both set the `Name` property; the markup compiler stops (`MC3024`) and writes **no** generated file for that XAML, so all its fields are unknown to the language server. The editor flags it (`xaml.nameAndXName`, quick fix), and the generator reports the MSBuild line instead of trying heavier strategies. Automatic retries wait until a XAML file changes (D10E-2).
