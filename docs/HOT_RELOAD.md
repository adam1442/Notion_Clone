# HOT RELOAD (`dotnet watch`) — Agent 24

Run mode **“Run with Hot Reload (dotnet watch)”** for project / launch-profile run configurations (WPF, console, web). C# edits are applied to the running process by `dotnet watch`; this app starts it, reads its output, shows the state and drives saves/restarts.

## Files (`src/features/hotreload/`)
| File | Role |
|---|---|
| `patterns.ts` | **The only place with `dotnet watch` text/flags**: `WATCH_FLAGS`, `WATCH_ENV`, ordered `RULES` table (regex → state), `classifyWatchLine`, `xamlAction`. Replace entries after checking a real run. |
| `plan.ts` | `buildWatchPlan(config, appArgs, options)` → `dotnet watch run --project <p> [--no-launch-profile \| --launch-profile <n>] [--non-interactive] [--no-hot-reload] [--quiet\|--verbose] <extra> [-c] [-f] [--disable-build-servers -p:UseSharedCompilation=false] -- <args>` |
| `service.ts` | zustand store `useHotReload` (per run session), state machine, save-trigger/XAML watchers (only while a session is live), `apply`, `restart`, `answer`, `rebuildNow`; compile errors go to Build/Problems through the existing `BuildAccumulator` + editor markers. |
| `widget.tsx` | Status bar “🔥 Hot Reload: ready / applying / needs restart / error” (+ menu) and the Run tab header chip. |
| `register.ts`, `settings.ts`, `selfChecks.ts` | actions, `hotReload.*` settings, self-checks (palette: “Hot Reload: Run Pattern Self-Checks”). |

Integration points (small edits): `run/runService.ts` (`RunService.run(config, { hotReload })`, `RunSessionMeta.hotReload`, line tap, `planRun(c, hot)`), `run/configStore.ts` (`RunConfig.hotReload`), `run/EditConfigsDialog.tsx` (Hot Reload select), `run/RunPanel.tsx` (chip), `run/RunWidget.tsx` (menu entry), `platform/web/simWatch.ts` (**demo only**, labeled).

## State machine
`starting → building → ready ⇄ applying → ready`, `needsRestart` (rude edit / XAML pending), `error` (compile errors or Hot Reload failure), `waiting` (app exited or build failed; watch waits for a change), `stopped` (process ended). With `hotReload.rudeEdit = restart` a rude edit shows “building — restarting automatically”; with `ask` the status item offers **Restart now / Keep running — restart when ready** and writes `y`/`n` to the watch process stdin.

## Settings (`hotReload.*`)
`enabled`, `restartOnly` (`--no-hot-reload`), `rudeEdit` (`restart` = `--non-interactive` + `DOTNET_WATCH_RESTART_ON_RUDE_EDIT=1`, or `ask`), `saveTrigger` (`onSave` default · `autosaveAfterDelay` uses the editor’s autosave delay but only saves *dirty* project files (cs/xaml/razor/cshtml/css/js) under a live session’s project · `manual` = action **Apply Hot Reload Changes** `hotReload.apply`), `xamlChangeBehavior` (`restart` default · `ignore` · `rebuildOnDemand`), `xamlDetectMs`, `verbosity`, `lowMemory`, `extraArgs`.

## XAML
Not assumed to hot reload. After a saved `.xaml` the service waits `xamlDetectMs`; if **dotnet watch itself reacted** (File changed / Building / applied lines) nothing else happens (`xamlSeen = watch`, shown in the status tooltip). If it stayed silent (`xamlSeen = none`): `restart` → kill tree + rerun, `rebuildOnDemand` → state “needs restart” with **Rebuild & Restart**, `ignore` → nothing. ⏭ The real behavior is to be recorded from a device run (see the checklist).

## Debugging interplay
`run.hotReload` and the run-widget item are refused while a debug session is active (netcoredbg has no Hot Reload); the message and the status-bar text say so and point to “Run with Hot Reload” as the alternative.

## Process cleanup
Runs through `startTask` (`killTreeOnExit`, `kill(true)` = tree kill, Windows job object backs it). Restart = tree kill + new session. Nothing polls: timers exist only for a pending XAML detection and a pending autosave, and watchers are removed when the last session ends.

## Verified vs assumed
* ✅ (this environment, node bundle) 21 self-checks: pattern table on sample lines, ANSI tolerance, command builder; `tsc`, `npm run build`.
* 🟡 Strings/flags come from Microsoft Learn (`dotnet watch`) and dotnet/sdk PR 23318 (“Hot reload of changes succeeded”, “File changed”, “Unable to apply hot reload because of a rude edit”, “Waiting for a file to change before restarting”, prompt text), `--non-interactive` (.NET 7+), `--no-hot-reload`, `DOTNET_WATCH_RESTART_ON_RUDE_EDIT`. Newer SDKs print “C# and Razor changes applied”, also matched. **Not run against a real SDK here** (no .NET SDK, no Windows).
* ⏭ `--disable-build-servers` / `-p:UseSharedCompilation=false` forwarded through `dotnet watch run` (turn off `hotReload.lowMemory` if rejected). stdin answers in `ask` mode. XAML behavior. Hot Reload for WPF with the installed SDK.
