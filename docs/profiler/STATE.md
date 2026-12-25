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

## Agent 02 — Host capture engine (branch `agent/profiler-02-host-capture`)
### Done
* `Capture/` + `Store/`: attach, launch with suspended startup, env-var fallback, five profiles, duration/size/buffer
  limits, lost-event count, RAM/disk checks, heavy-work gate, session store (atomic, locked, quota, crash recovery),
  live counters, `ProfilerHost collect` / `sessions list` (`CAPTURE.md`).
* Protocol: `session.start/stop/list/open/delete`, `live.subscribe/unsubscribe`, events; golden files; TS types and
  `startRecording`. `listProcesses` now reports `runtimeVersion`.
* 12 fixtures (`TESTING.md`).

### Decisions
| Decision | Why |
|---|---|
| Minimum target is **.NET 6** (was 10) | The relay brief says v1 = .NET 6+. Error hint, `env.check`, SPEC and strings updated. |
| Launch default = reverse diagnostic port | Stoppable and capped; the env-var method is neither. |
| Own 20-byte `ProcessInfo2` IPC call | NETCore.Client has it only as internal API; needed for runtime version and entry assembly. |
| Final state `saved`, one flat `session.start` shape, `lostEvents: null` = unknown | See `PROTOCOL.md`; no client had used the planned shapes. |
| Sessions dir comes per request (`sessionsDir`), CLI has `--data-dir`/`--out` | Keeps Agent 01's protocol; the host stays stateless about folders. |
| TraceEvent 4.0.2, native files deleted | Only the managed `EventPipeEventSource` is used. |
| Launched apps are not killed when a recording ends | It is the user's app. |

### Measured (Linux x64 sandbox unless said otherwise)
| What | Value |
|---|---|
| Host idle RSS 5 s after `env.check` + `listProcesses` (budget 60 MB) | 45 MB |
| Host peak working set, 30 s `full` recording of `CpuRatio` (budget 250 MB) | 86.8–88.0 MB, trace 2.5 MB, 0 lost |
| Host peak, short recordings via CLI | 59–75 MB |
| Published `win-x64` host, cross-published | 4.2 MB (1.39 MB zipped); was 568 KB before TraceEvent |
| Forced drop test (4 MB buffer, reader held back) | 221 317 events counted as lost |

The 30 s figure is for a single-threaded, mostly-CPU target; an allocation- or thread-heavy app produces larger traces.
The budget test also passed on Windows CI; its number was not printed there.

### Verified / unverified
* ✅ `dotnet test tools/ProfilerHost.Tests` on Linux (sandbox and CI): attach, launch (net8.0 + net10.0), env fallback,
  limits, target killed, cancel, busy, live counters, store, golden contract, stdio end-to-end, TraceEvent can read the
  traces (samples, rundown names, JIT/loader events, exactly 300 exceptions).
* ✅ CI `ci-check` green on `a58ea7f` (run 51839291464: Linux, Windows incl. WPF fixtures, desktop preview). The first
  Windows run (51838345610) found `app-output.log` staying open; fixed in `190718b`.
* ✅ `tsc --noEmit`, `tests/profiler`, registry golden, plugin and case checks (sandbox).
* ⏭ Unverified on a real Windows desktop: `E_ACCESS_DENIED` (elevated target), `E_ARCH_MISMATCH` with a real x86 app,
  paths > 260 chars, PerfView opening a trace, recording an interactive WPF app, low RAM/disk refusals.
* ⏭ Accuracy of fixture ratios (75/25 etc.) is **not** checked: there is no analysis yet.

### Open problems
* The env-var fallback cannot be stopped; if the app outlives the recording the trace has no method names (`partial`).
  `runtimeVersion` stays `null` for it.
* Attach to a `dotnet App.dll` process with a relative dll path: `exePath`, TFM and Debug/Release stay unknown.
* PID reuse is only guarded by holding the `Process` handle and (not on Linux) comparing the pid the runtime reports.
* The quota is enforced before and after a recording, not while it runs.
* `env.check { target }` from the protocol plan is not implemented.
* On Linux the diagnostics socket is searched in the host's `TMPDIR`; a target with another `TMPDIR` is "not .NET".

### Ideas
* `--selftest` could record 2 s of itself.
* Offer "Open in PerfView" for `trace.nettrace`.
