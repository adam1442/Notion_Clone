# TERMINAL · RUN/BUILD · PROBLEMS · NUGET · SERVICES (agent 5)

## Layout
```
src/features/dotnet/     commands.ts (pure builders) · dotnetInfo.ts (SDK/runtime/global.json, pure) · templateCatalog.ts
                         taskRunner.ts (LineRing, decoder, TaskRunner, registry) · service.ts (DotnetService) · toolSettings.ts (setting defs)
                         tools.css (all agent-5 styles, prefix kc-) · dev/{selfTests.ts,DotnetDev.tsx}   → route #/dev/dotnet
src/features/build/      msbuildParser.ts (pure) · buildService.ts · buildStore.ts · buildMarkers.ts · BuildPanel.tsx · IssueRow.tsx
src/features/run/        configStore.ts · runService.ts · RunWidget.tsx · EditConfigsDialog.tsx · RunPanel.tsx · ConsoleView.tsx
                         ansi.ts (pure) · logLinks.ts (pure) · openLink.ts · actions.ts · register.ts
src/features/terminal/   terminalStore.ts (sessions, PTY fan-out, detached buffer) · xtermView.ts (lazy xterm) · TerminalPanel.tsx
src/features/problems/   model.ts (merge, pure) · useProblems.ts · ProblemsPanel.tsx · widgets.tsx (status bar)
src/features/nuget/      nugetApi.ts (v3 + cache) · nugetMock.ts (offline demo data) · nugetService.ts · cpmEdit.ts (pure) · outdated.ts (pure) · NuGetPanel.tsx
src/features/services/   servicesStore.ts (memory polling) · ServicesPanel.tsx (tree + sparklines + Output viewer)
src/features/tests/      trx.ts (pure) · TestsPanel.tsx (minimal)
src/platform/web/        simDotnet.ts · simulatedShell.ts · simRegistry.ts · fakeProcess.ts  (SIMULATED backends, browser preview only)
```

## Action ids
| id | default keys | args |
|---|---|---|
| `run.run` / `run.stop` / `run.rerun` | Shift+F10 / Ctrl+F2 / Ctrl+F5 | – |
| `run.stopAll`, `run.editConfigurations` | – | – |
| `run.project`, `debug.project` | – | `{projectPath}` (debug = “arrives with netcoredbg”) |
| `build.solution` / `build.project` | Ctrl+F9 / Ctrl+Shift+F9 | project: `{projectPath?}` |
| `build.rebuildSolution/cleanSolution/rebuildProject/cleanProject`, `build.stop` | – | `{projectPath?}` |
| `build.nextError` / `build.prevError` | F8 / Shift+F8 | – |
| `build.demo.toggleError` | – | browser demo only |
| `project.removeReference` | – | `{projectPath, path\|id}` |
| `terminal.toggle` / `terminal.new` / `terminal.openAt` | Alt+F12 / Ctrl+Shift+` | openAt: `{path, isFile?}` (a file opens its folder) |
| `problems.open`, `services.open`, `services.showOutput {source:'lsp'\|'app'}`, `lsp.showLog` (overrides agent 3's dev-route hook) | – | – |
| `nuget.open`, `nuget.manage {projectPath}`, `nuget.install {projectPath,id,version?}`, `nuget.restore {projectPath?}`, `nuget.updatePackage`, `nuget.removePackage` | – | `{projectPath, id, version?}` |
| `tests.open`, `tests.runAll` | Ctrl+U Ctrl+L | – |

Tool windows: `terminal`, `run` (Alt+4), `build`, `problems` (Alt+6), `nuget`, `services` (Alt+8), `tests`. Status bar: `build-status` (“Building… 12 s”), `problem-counts` (⛔ n ⚠ n).

## TaskRunner (`dotnet/taskRunner.ts`)
`startTask({command,args,cwd,env,label,kind,maxLines=20000,token,onLine}) → { id, ring, pid(), write(), cancel(), done }`.
- Streams stdout+stderr through a **fallback decoder** (strict UTF-8 per chunk, `windows-1252` fallback for OEM/ANSI output) and a **line splitter** (CRLF/LF; a lone `\r` = overwrite, only the text after it is kept).
- `LineRing(max)` keeps the newest `max` lines, counts `dropped`; consumers show “N earlier lines were dropped”.
- `cancel()` = `ProcessHandle.kill(true)` (process tree). Cancellation tokens (`core/async`) are honoured.
- `useActiveTasks` / `taskRegistry` list live tasks (Services window; `cancel(id)`, `cancelAll()`).
`DotnetService.exec(cmd, opts)` resolves `dotnet` (`dotnet.path` setting → `ProcessService.which`), merges `dotnet.env`, and starts a task.

## Command builders (`dotnet/commands.ts`)
`dotnetCommands.{restore,build,clean,test,publish,run,new,newList,slnAdd,addPackage,removePackage,listOutdated,info,listSdks,listRuntimes}` → `{command,args,env}`. All MSBuild-based verbs get `-nologo -tl:off -consoleloggerparameters:[NoSummary;]ForceNoAlign -v:<m|n|d…>`; `env.MSBUILDTERMINALLOGGER=off` also set (covers `dotnet run`, which does not accept `-tl`). **Low-memory mode** (default on): `--disable-build-servers -nodeReuse:false -p:UseSharedCompilation=false -m:<n>`.

## MSBuild parser (`build/msbuildParser.ts`)
Recognised lines
```
C:\dir with spaces\سلام.cs(12,35[,12,40]): error CS1002: ; expected [C:\p\App.csproj[::TargetFramework=net8.0]]
MSBUILD : error MSB1009: …            error NETSDK1045: … [proj]           C:\p\a.csproj : error NU1101: … [sln]
Build succeeded. / Build FAILED.      N Error(s) / N Warning(s)            Time Elapsed 00:00:03.45
Restored C:\p\App.csproj (in 312 ms). Lib -> C:\p\bin\Debug\net11.0\Lib.dll
```
`BuildAccumulator.feed(line)` → `ParsedLine`; `snapshot()` → `{diagnostics, projects, result, elapsedMs, errorCount, warningCount}`. De-dup key = severity|code|file|line|col|message|project; repeats from the summary or other TFMs merge, TFMs collect in `tfms` (rendered “ (net8.0, net11.0)”). Relative paths are resolved against the project dir / cwd. Self-checks: `#/dev/dotnet`.

## Run configurations
Types `dotnet-project`, `launch-profile`, `dotnet-exe`, `compound`. Auto configs: every runnable project (`kind` console/web/wpf/winforms/worker/maui/blazor) + each `launchSettings.json` profile (`Project`; `Executable` → exe; IIS* shown disabled). Editing an auto config shadows it with a saved user config (same id). Persisted in KV key `run.configs` (user configs, selected id, last run per config). Project configs run `dotnet run --project … [--launch-profile n | --no-launch-profile] [-c] [-f] [--no-build] -- args`; with *build before run* the project is built first (Build window, diagnostics, markers) and `--no-build` is passed; a failed build never launches and focuses Build.

## Settings (declarative, `dotnet/toolSettings.ts`, `ALL_TOOL_SETTING_DEFS`)
`terminal.{scrollback=5000,gpuAcceleration=false,fontSize,defaultProfile,copyOnSelect,env,detachThreshold}` · `build.{verbosity=minimal,lowMemoryMode=true,maxCpuCount=cores-1,extraArgs,bufferLines}` · `run.{buildBeforeRun,openBrowser,consoleBufferLines}` · `nuget.{sources,includePrerelease,cacheTtlSeconds,offlineDemo}` · `dotnet.{path,sdkPreference,env}`. Read with `getSetting(key)` / `useSetting(key)`; values live in `useSettings.values[key]`.

## NuGet
v3 API via `HttpService` (service index → `SearchQueryService`, `PackageBaseAddress`), in-memory TTL cache, stale search results dropped by sequence number. Sources: `nuget.sources` + every `nuget.config` from the workspace root upwards (enabled http(s) sources; credentials never read). If the request fails (CORS/offline) and `nuget.offlineDemo≠never`, **offline demo data** is shown with a banner. CPM: when a `Directory.Packages.props` (not disabled) is found, install/update edits its `PackageVersion` and adds a version-less `PackageReference` to the project via `cpmEdit.ts` (formatting-preserving), then `dotnet restore`; otherwise `dotnet add/remove package`. After a change: `reloadProject`, `nugetEvents.packagesChanged`. Outdated check is on demand only (`dotnet list package --outdated --format json`).

## Simulated backends (browser preview — clearly labelled)
- `FakeProcess` runs `dotnet` through `simDotnet.ts`: `--version/--list-sdks (8.0.404, 11.0.100)/--list-runtimes/--info`, `build|publish` (MSBuild-minimal text, a CS0219 warning from the first `var x =` it finds, **CS1002 at Program.cs when “Simulate error” is on or a file contains `KC_BUILD_ERROR`**), `run` (console: ANSI + a localhost URL line + a `Program.cs:line 9` link; web projects: ASP.NET log with `Now listening on:` and run until killed), `test` (+TRX), `new`, `restore/clean`, `add/remove package`, `list package --outdated --format json`.
- `SimulatedShell` (PtyService) profiles pwsh/powershell/cmd/git-bash; built-ins `help ls|dir cd pwd cat|type echo clear|cls mkdir rm|del dotnet git status exit`; `dotnet build --simulate-error` forces the CS1002 demo error.
- `simRegistry` hands out fake PIDs and a random-walk memory per process (feeds `SystemService.memory().childBytes`, keyed by PID string).
Nothing in the terminal/run/build features assumes the simulation; agent 9 only has to implement `PtyService`, `ProcessService`, `HttpService`, `SystemService.memory()`.

## Dev route
`#/dev/dotnet` — 73 pure + runtime self-checks (builders, SDK/TFM derivation incl. `net11.0`, global.json roll-forward, templates, MSBuild parser, ANSI, links, CPM edits, outdated/nuget.config, TRX, LineRing/decoder/splitter, Problems merge, simulated shell).

## Next host (X3, DECISIONS X3-D1)
The preview platform serves a Next.js app from the repository root; the IDE is built here and shipped as a static file.
```
cd ide && npm install && npx tsc --noEmit && node scripts/xaml-x3-checks.mjs && npx vite build
cp dist/index.html ../public/ide/index.html      # the root page (src/app/page.tsx) redirects to /ide/index.html
```
