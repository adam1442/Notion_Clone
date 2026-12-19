# Publish Wizard (agent 23)

Desktop publishing (WPF / WinForms / console / library) with `dotnet publish`, stored as standard `.pubxml` profiles. Web-hosting targets (Azure, FTP, Web Deploy, Docker …) are intentionally out of scope.

## Layout (`src/features/publish/`)
| File | Role |
|---|---|
| `model.ts` | `PublishProfile`, defaults, `isDesktopUi()`, the five presets (summary, size note, caveats) |
| `pubxml.ts` | `.pubxml` ⇄ profile with the format-preserving `MsbuildXmlEditor` (agent 22); `explicitArgs()` for runs without a saved profile |
| `profiles.ts` | list / load / save / duplicate / rename / delete in `Properties/PublishProfiles/` |
| `validate.ts` | pre-publish hints (error / warning / info) |
| `phases.ts` | pure: output folder resolution, phase label heuristics |
| `runner.ts` | pipeline: save all → clean → `dotnet restore -r` → `dotnet publish` → extra files → size scan → zip → history |
| `postActions.ts` | zip (PowerShell + `ZipFile.CreateFromDirectory`), smoke launch |
| `summary.ts` | bounded folder scan (count, bytes, N largest, exes) |
| `store.ts` | zustand state, bounded log ring (default 5 000 lines), history (≤10 per profile, ≤40 profiles) in `platform().store` |
| `PublishWizard.tsx`, `WizardForm.tsx` | dialog; `PublishPanel.tsx` is the lazy “Publish” tool window |

Entry points: Explorer ▸ project ▸ **Publish…**, **Build ▸ Publish…**, action `project.publish` (Find Action). Also `project.publishWindow`, `project.cancelPublish`.

## Profile format
Standard properties are used wherever MSBuild has them, so `dotnet publish -c Release -p:PublishProfile=<name>` and Visual Studio read the file:
`Configuration, Platform, PublishDir, PublishProtocol=FileSystem, _TargetId=Folder, TargetFramework, RuntimeIdentifier, SelfContained, PublishSingleFile, IncludeNativeLibrariesForSelfExtract, EnableCompressionInSingleFile, PublishReadyToRun, PublishTrimmed, TrimMode, InvariantGlobalization, DebugType, DebugSymbols, SatelliteResourceLanguages, DeleteExistingFiles`.
Kekenik-only values use `KkExtraFiles`, `KkVersion`, `KkZipAfter` (MSBuild ignores unknown properties). Existing files are edited in place: comments, order, EOL, BOM and unknown properties survive (checked in `scripts/resx-publish-checks.ts`).

## Command line
`dotnet publish "<proj>" -c <cfg> [-f <tfm>] [-r <rid>] --self-contained|--no-self-contained -nologo -tl:off -p:PublishProfile=<name>` plus the low-memory / verbosity flags of `DotnetService.flags()`.
Without a saved profile the profile values are passed as `-p:` properties and `-p:PublishDir=<abs>`. The version stamp is always a global `-p:Version=` (a pubxml `Version` would be imported too late for assembly attributes — assumption, not verified).
When a RID is set and `publish.autoRestore` is on, `dotnet restore <proj> -r <rid>` runs first (avoids NETSDK1047 “assets file doesn't have a target for …”).
Cancel = `TaskHandle.cancel()` (process tree kill through the platform job object).

## Trimming for WPF / WinForms
The wizard disables “Trim unused code” for projects whose `kind` is wpf/winforms (or `UseWPF` / `UseWindowsForms` = true) and `validate.ts` raises an error if a loaded pubxml still has it. Wording: *“not supported for WPF and WinForms apps (the SDK raises NETSDK1168 / NETSDK1175)”*. ⏭ The error ids come from the .NET documentation and were not reproduced on a device.

## Zip: why PowerShell + `ZipFile.CreateFromDirectory`
A JS zip would stream every file through the WebView (a 150 MB exe = 150 MB+ buffers on a weak laptop) and needs a deflate implementation (`CompressionStream` per file). The .NET call streams from disk in a child process. Windows PowerShell 5.1's `Compress-Archive` was rejected because it writes backslash entry names (breaks 7-Zip/Linux unzip) and has 2 GB limits; `ZipFile.CreateFromDirectory` writes forward slashes on .NET Framework ≥ 4.6.1 (Windows 10 1607+). The zip is placed next to the output folder (never inside it).

## Validation hints
Self-contained / ReadyToRun without RID, compression without self-contained (NETSDK1176), trimming without self-contained (NETSDK1102), multi-target without TFM (NETSDK1129), WPF single-file without `IncludeNativeLibrariesForSelfExtract`, InvariantGlobalization vs Persian/other cultures, satellite languages that omit cultures of the project's own `.resx` files, Debug configuration, cleaning the project folder. Error-level hints disable the publish buttons.

## Safety
“Clean output” deletes the output folder only when it is **inside** the project folder and not the project folder itself; otherwise `DeleteExistingFiles=true` is left to MSBuild and a log line says so.

## Settings (Settings ▸ Build, Execution, Deployment ▸ Publish)
`publish.autoRestore`, `publish.revealPanel`, `publish.logLines`, `publish.smokeSeconds`, `publish.topFiles`.

## Resource behaviour
Nothing runs until the wizard/panel is opened; the panel timer (1 s elapsed clock) exists only while a publish runs and the panel is mounted. Log ring and history are bounded.

## Not done / assumptions
* Sizes in presets are indicative text, the real size is measured after publishing.
* Progress is phase-label based (indeterminate bar) — MSBuild prints no percentages.
* No code signing, no ClickOnce/MSIX.
