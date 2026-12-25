# Profiler relay — state (append-only: one section per agent)

## Agent 01 — Foundation (branch `agent/profiler-01-foundation`)
### Done
* Specification set in `docs/profiler/`.
* `tools/ProfilerHost{,.Core,.Tests}`: JSON-lines server, `hello`, `env.check`, `listProcesses`, `host.log`, `cancel`,
  `shutdown`; CLI `serve | --selftest | --version`; golden contract files.
* Plugin `kekenik.profiler`, placeholder tool window, action, 8 settings; TS protocol/transport/locate/client/store.
* `pickAppProcess` + target discovery moved to `features/profiler/targets.ts`; Performance Monitor re-uses it.
* CI and both portable workflows build, test and package the host.

### Decisions
| Decision | Why |
|---|---|
| Shortcut `Ctrl+Alt+Shift+O`, not `…+P` | `…+P` is `git.createPatch` in the Rider and VS keymaps. |
| Profiler settings have scope `app` | A workspace file must not choose the executable that gets started. |
| No background restart after a crash | No surprise processes on weak PCs; next request restarts, max 3 crashes / 5 min. |
| `analyze.cancel` is not implemented; use `cancel` | One cancellation mechanism. |
| `runtimeVersion: null` in `listProcesses` | The NETCore.Client version has no public process-info API. |
| Arm64 + unknown process machine → `arch: null` | An emulated x64 process cannot be told apart with this API; do not guess. |
| RAM figure is `estimate: true` | Taken from the GC's memory info. |

### Measured
| What | Value | Where |
|---|---|---|
| Host RSS after `hello` | 36 MB | Linux x64 sandbox |
| Host RSS 5 s after `env.check` + `listProcesses` (budget 60) | 46 MB | same |
| `hello` / `env.check` / `listProcesses` round trip | 121 / 46 / 23 ms | same, one run |
| Published `win-x64` framework-dependent host | 568 KB (260 KB zipped) | cross-published on Linux |
| Capture / analysis / heap budgets | not measurable yet | Agents 02–06 |

### Verified / unverified
* ✅ `tsc --noEmit` 0 errors; `tests/profiler`, registry golden, plugin checks, workflow lint (sandbox).
* ✅ `dotnet test tools/ProfilerHost.Tests` 28/28 (sandbox; CI Linux; CI Windows), `--selftest` OK on Windows CI
  (runtime 11.0.1), including command line and arch via P/Invoke.
* ✅ CI `ci-check` green (run 51834318346, commit `066a7d0`); portable build run 51833469952 packaged
  `tools/profiler-host`.
* ⏭ Unverified on Windows/WPF: the window itself, spawning through the Tauri `ProcessService`, idle stop, trust flow,
  themes. Nobody has seen the UI rendered. Full `npm run build` runs out of memory in the sandbox (CI builds it).
* ⏭ The release workflow's new steps were not run (running it publishes a release).

### Open problems
* **The feasibility report could not be downloaded (HTTP 404)**; `FEASIBILITY.md` is a placeholder.
* Changing `profiler.hostPath` while a host is running takes effect after the host stops or is restarted.
* The stripe/action icon is the generic `history` icon (same as Performance).
* `--prof-*` colours have not been contrast-audited.
* Insight thresholds are uncalibrated starting values.

### Ideas
* Let `--selftest` also record 2 s of itself once capture exists.
* Offer "Open in PerfView" for `trace.nettrace`.
