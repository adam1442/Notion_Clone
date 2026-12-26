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

## Agent 03 — CPU analysis (branch `agent/profiler-03-cpu-analysis`)
### Done
* `Analysis/Cpu` + `Analysis/Symbols`: trace → `cache/cpu.kca`, hot spots, call tree (top-down, bottom-up, hot path),
  callers/callees, flame, threads with UI-thread heuristic, lines, timeline series; range/thread/sample-kind/idle/my-code
  filters; portable-PDB source mapping. Protocol `analyze.start`, `analyze.progress`, `query`, `symbols.resolve`;
  CLI `analyze`. TS types and `host/cpuQueries.ts`. Fixture `SampleStorm`. `CPU_ANALYSIS.md`. No UI.

### Decisions
| Decision | Why |
|---|---|
| `TraceLog`, **no** own streaming parser | Prototype on 1.34 M samples: convert 2.1 s, 109 MB peak; convert + walk 3.5 s, 116 MB. Budget is 400 MB. It is also the only public API for EventPipe stacks. |
| `.etlx` deleted after the build | It is ~10 × the trace (161 MB for 15.5 MB). The 20-byte-per-sample cache is what is kept (26.6 MB for 1.36 M samples). |
| Second `EventPipeEventSource` pass for IL maps | `TraceLog` swallows method and IL-map events. Maps can precede their method event: paired per method id in order. |
| TraceEvent stays at 4.0.2 | Already pinned by Agent 02; everything needed is there. |
| Three kinds: running / waiting / native | "Outside managed code" can be native CPU work or a wait; only a table of known blocking methods is called waiting. |
| `samples` is its own parameter | The planned `mode` already means self/total, topDown/bottomUp. |
| Line-level attribution is always on, not a capture option | The IL-map keyword is already in the recording profiles. A traced `CpuRatio` run has 159 maps (only JIT-compiled methods); overhead was **not** measured with/without. |
| `cpu.threads` instead of `threads.list` | `threads.list` (Agent 04) will add lifetimes and states. |
| Analysis holds `.lock` and the shared heavy-work gate | Delete and quota cannot remove a session being analyzed; no capture during analysis. |

### Measured (Linux x64 sandbox, 2 CPUs; 30 s `SampleStorm`, 64 threads, 15.4 MB trace, 1.36 M samples)
| What | Value | Budget |
|---|---|---|
| Analyze, including process start | 3.0–3.2 s | 15 s |
| Analysis peak working set | 182–188 MB | 400 MB |
| `cpu.hotspots` first page (aggregates all samples) / cached | 79–98 ms / 0.4 ms | 100 ms |
| `cpu.calltree` / `flame` / `threads` / `timeline` after that | 5 / 5 / 42 / 21 ms | |
| Host RSS after analysis (serve mode) | **81–87 MB** (was ~190 before an explicit compacting GC) | 60 MB idle: **exceeded** until the idle stop |
| Published `win-x64` host, cross-published | 4.38 MB (1.47 MB zipped) | |

### Verified / unverified
* ✅ CI `ci-check` run 51845399833 (commit `23f2c11`): lint, desktop preview, Linux (127 host tests passed, 3 WPF
  skipped) and Windows (**130/130**). Sandbox: host tests, `tsc --noEmit`, `tests/profiler` + registry golden, plugin
  and case checks. (Run 51844506680 failed only because downloading `actionlint` returned HTTP 503.)
* ✅ Windows CI runner with the real `UiFreeze` WPF app: one UI thread, confidence high; `OnClickBlocking` 801 ms for an
  800 ms sleep; `GetMessageW` 1007 of 1009 self samples waiting; source path with drive letter.
* ✅ Windows CI budgets: 996 k samples, 1.6 s, 134 MB peak, first page 29 ms. Linux CI: 1.48 M, 3.4 s, 189 MB, 89 ms.
  Fixture ratios on CI: HotA 74.1–75.3 %.
* ⏭ Unverified: a real Windows desktop (only the CI runner), a WPF app with real user interaction, WinForms detection,
  other wait-table entries (sockets, console, files).
* ⏭ Waiting/native rules are verified on the fixtures only (sleep, `Task.Wait`, lock, pool idle).
* ⏭ The .NET 6 and 9 runtimes were not tried.

### Open problems
* Idle host stays at 81–87 MB after an analysis. Running the build in a child process (`ProfilerHost analyze`) would
  fix that and make cancellation immediate.
* TraceLog conversion cannot be cancelled; the background work finishes and holds the gate.
* Analysis of one session blocks queries for other sessions (one lock).
* Traces above ~100 MB were not measured; only the free-RAM and free-disk checks protect them. Samples cap at 8 M.
* NuGet packages count as user code unless `userModules` is passed.

## Agent 04 — runtime events analysis (`agent/profiler-04-runtime-events`)

### Done
`ProfilerHost.Core/Analysis/Events/` (GC, allocations, exceptions, lock contention, threads and pool starvation,
startup/JIT, counters, UI freeze detector, master timeline) behind 14 `query` views; `cache/events.kev`; TypeScript
types and `RuntimeQueries`; golden file per view; docs `GC_ANALYSIS.md`, `UI_FREEZE.md`. No UI.

### Decisions
| Decision | Why |
|---|---|
| One pipeline: the `TraceLog` loop also feeds `EventsBuilder`; the existing second streaming pass also collects JIT, loader and counter events | No third pass; event stacks go into the same trie as samples. |
| Own GC state machine, fed by event **id** and field name | Ids are stable across versions; testable without a trace. |
| Suspend/restart paired **per thread** | The sample profiler suspends the runtime every ~1.3 ms; its restart closed GC suspensions (found: pauses of 0). |
| `GCHeapStats` goes to the GC that just ended | It is logged after `GCEnd` for blocking GCs. |
| `timeline.series` moved to `RuntimeViews` (adds 8 series; `cpu.*` keep their meaning) | One aligned grid. `CpuViews` still answers it in unit tests but the service no longer routes there. |
| `result.info` + `Series.min` are omitted when null | CPU goldens unchanged. |
| `startup`/`full` profiles add keyword CompilationDiagnostic | R2R methods raise no method-load event; without it the share read as 0. |

### Measured
| What | Linux sandbox (2 CPUs) | Windows CI | Budget |
|---|---|---|---|
| First query of a 30 s `SampleStorm` trace (builds both caches) | 1.6–2.4 s | 1.1 s | |
| Each runtime view from cache, same trace | ≤ 16 ms | ≤ 6 ms | 100 ms |
| Exception storm: 120 300 thrown, 46 MB trace: analyze / peak | 2.1 s / 164 MB | 1.4 s / 149 MB | 400 MB |
| Same, slowest view (100 000 exceptions) | 40 ms | 23 ms | 100 ms |
| `events.kev`: storm sample / exception storm | 70 KB / 2.7 MB | 68 KB / 2.7 MB | |
| `serve` host: after hello / after capture / peak during analyze / 5 s after queries | 37 / 93 / 202 / **100 MB** | not measured | idle 60 MB: **exceeded** |
| Views over the protocol, first call (cold JIT) | 4–41 ms | | |

Cache build memory is inside the analysis peak above; it was not measured separately. Capture memory: see Agent 02.

Accuracy: `LeakItem` allocation estimate −3.7…+5.6 %; GC pause sum vs `GC.GetTotalPauseDuration()` within 6 %
(2.0/1.9, 2.2/2.1, 4.2/4.0, 3.7/3.6 ms); 800 ms WPF freeze measured 805 ms.

### Verified / unverified
* ✅ CI `ci-check` run 51857809291 (commit `22f5077`), Windows job: 159/159 host tests including the real WPF app:
  blocking = one `sleep`/high freeze on `Handlers.OnClickBlocking`, healthy = no freeze. Lint, Linux and desktop preview jobs green too.
* ✅ Sandbox: host tests, `tsc --noEmit`, `tests/profiler` + registry golden, plugin and case checks.
* ⏭ Unverified: a real Windows desktop; WPF apps with real input; WinForms freezes; `syncIo`, `lock` and `gc`
  freeze kinds on real traces (hand-made samples only); background/foreground GC on a real trace (hand-made only);
  Server GC; .NET 6, 9 and 11; x86 targets (`AllocationSampled` with 4-byte pointers is unit-tested only).

### Open problems and ideas
* Idle host memory is still above budget (~93 MB already after a capture, ~100 MB after queries).
* Committed memory and fragmentation: per-GC fragmentation only; committed is the 1 s counter.
* Thread names are not in the runtime events. Lock owner is only what `ContentionStart` reports.
* Freeze detection re-reads all samples on each `ui.freezes` / `timeline.markers` call (≤ 16 ms here; cache it if
  multi-million-sample traces need it).
* The `memory` profile has no sample profiler, so threads and freezes are empty: the UI must say why.

## Agent 05 — heap snapshots

### Done
* `ProfilerHost.Core/Heap`: `IHeapSource` with `pss` (Windows) and `dump` sources, ClrMD 4.2 isolated in
  `ClrMdSource.cs`, `.kheap` v1 (CSR graph, roots, previews, checksums), reachability/garbage, types/instances/object
  queries, type diff and growth trend, `snapshot.*`, `heap.*`, pre-flight, quota, progress, cancel.
* TypeScript: protocol types, `HeapQueries`, diff headlines, heap goldens. No UI.
* Tests: known answers on `AllocCount` (.NET 8 and 10), both leak fixtures, format, partial mode, budgets.

### Decisions and why
Evidence in `HEAP_SNAPSHOT.md` §1. PSS on Windows (pause 1.9–5.9 ms vs 1.3–1.6 s for a dump on the CI runner), dump on
Linux; no garbage claims for PSS after a forced collection (live registers, ClrMD #1535); `GCHeapCollect` keyword to
collect first; ClrMD 4.2.751201 (MIT) because 4.0 has no static/thread-static root kinds; its new dependency
`Azure.Core` stays (JIT needs it), Azure.Identity/MSAL are removed from the host output; no symbol servers.

### Measured
CI run 51907330621, Windows: `pss` 511 268 objects 3.7 s, pause 5.9 ms, host peak 99 MB; synthetic 2 M objects query
host peak 78 MB. Sandbox Linux: real 2 000 513 objects (`dump`) 4.9 s, pause 216 ms, host peak 190 MB (budget 450).
More in `HEAP_SNAPSHOT.md` §7.

### Verified / unverified
* ✅ CI run 51907330621 (commit `3153e27`): Windows 179/179 (PSS and dump), Linux, lint and desktop preview green.
* ✅ CI run 51908210847 (commit `d1c5ae6`, the last code change), Windows: 181/181 including the real WPF leak (20
  `LeakyWindow`, root `Theme.Changed`; pause `pss` 3.75 ms, `dump` 4.8 s). Its Linux job failed on a CPU test (below);
  all heap tests passed there.
* ✅ Sandbox: published host takes a snapshot; `tsc --noEmit`, profiler vitest, registry golden, repo checks.
* ⏭ Unverified: a real Windows desktop; 4 GB RAM PC; x86 and Arm64 targets; .NET 6, 9, 11; Server GC; single-file
  apps (expected to fail: no DAC beside them); targets running elevated; non-ASCII data paths with `createdump`.

### Open problems and ideas
* **Linux CI is intermittently red because of timing-sensitive CPU tests that predate this branch.** Control: run
  51909724861 on the unchanged `agent/profiler-04-runtime-events` failed `Attach_resolves_methods_compiled_before_and_
  during_the_recording` and `CpuRatio_splits_75_25_…(net8.0)`. On this branch: the Attach test failed in runs
  51906082692 and 51909004248, `Recursion_inclusive_time_never_exceeds_the_total` (73 % vs ≥ 80 %) in 51908210847;
  run 51907330621 was fully green. 8 local repeats (with and without the heap tests) passed. Likely cause for Attach
  (from the CI log, not proven): a `?!<unknown method>` row with very few samples reaches the top 10 below `HotA`/`HotB`
  (`System.Text.Json` generates methods when the fixture prints its result). Suggested fix: assert only on rows above a
  minimum sample share. Not changed here.
* No snapshot *during* a recording (heavy-work gate). If the UI needs "snapshot now" while recording, that rule has to
  be relaxed deliberately, because the forced GC and the pause would appear in the trace.
* Value previews: nested structs show as `{struct}`; decimals/DateTime/Guid are therefore not readable yet.
* Idle host memory (Agent 04's problem) not re-measured or addressed.
* A dump left by a killed host is only removed at the next snapshot (folders older than 15 min).

## Agent 06 — retention paths and leak analysis (`agent/profiler-06-leak-analysis`)
**Done:** `heap.paths`, `heap.dominators`, `heap.retainedByType`, `heap.topRetained`, `heap.leakCandidates`,
`heap.findings` (11 rules); `host/leakQueries.ts`, `insights/retentionFormat.ts`; `RETENTION.md`. No UI.

**Decisions**
* Lengauer–Tarjan, not Cooper–Harvey–Kennedy: CHK can go quadratic on circular linked lists.
* Forward BFS from all roots (no predecessor index): 12 bytes per object, one pass explains every object.
* Lasting roots are searched before stack and finalizer roots, so a local variable does not hide a static cause.
* Base class names are a new optional `.kheap` section (14); no format version bump. Value records keep 256 fields
  (`Window._disposed` is far down the list).
* Over budget = `partial` result, not an error code.
* Rules live in C# including their English text (like the error catalog); UI chrome strings are in `strings.ts`.

**Verified (Linux sandbox, .NET 8 and 10 runtimes):** hand graphs, random graphs vs brute force, synthetic rule cases,
live fixtures (static event path text, exact retained size of a 10 000-item list, +1 000/step candidates), goldens,
vitest, tsc. Numbers: `RETENTION.md` ▸ Measured.
**Unverified:** anything on a real Windows desktop; rules on a real WPF application (only fixtures and fake heaps).
**Open:** `wpf.*` heuristics have thresholds chosen by judgement, not tuned on real apps; base names of generic types
are matched by string; no `objectIndex` in `heap.instances` rows (use `address`).

### Agent 06 — CI evidence: older CPU accuracy tests are intermittent
One different `CpuAccuracyTests` case failed in several runs of this branch; the CPU capture and analysis code is
unchanged by Agent 06, and each job also passed on the same code.

| Test | Job | Run |
|---|---|---|
| `Recursion_inclusive_time_never_exceeds_the_total` (59 %, expects ≥ 80) | Linux | 51918874260 |
| `CpuRatio_splits_75_25_and_points_at_the_source(net8.0)` (runtime start-up frames) | Windows | 51919622241 |
| `Attach_resolves_methods_compiled_before_and_during_the_recording` | Windows, Linux | 51921043678, 51921788710 |
| `A_cancelled_analysis_leaves_no_cache_and_can_be_repeated` | sandbox (passes alone) | — |

On commit `fc823bc`: Linux passed in run 51921043678 (all my non-WPF tests), Windows passed 210/210 in 51921788710.
**Recommendation:** harden these tests before adding more to the suite.

## Agent 07 — UI shell, live monitor, Profile button (branch `agent/profiler-07-ui-shell-live`)
**Done.** Design kit (`ui/kit`: ScoreRing, MetricCard, Sparkline, TimeChart, Segmented, Badge, EmptyState, Skeleton, ExplainPopover, Kbd,
Stat, SectionCard, InlineAlert), the tool-window shell (target picker, Record/Stop, Simple/Advanced, rail, master timeline, Explain drawer,
trust and host-missing cards), the recording life cycle (pure state machine + injectable `Recorder`), live monitor (single subscription,
5-minute typed-array ring, unsubscribe when hidden, Power-Save rate), Overview (health ring behind `HealthSummary`, data-quality badge,
headline cards, top-3), Sessions page with quota, snapshot button, "Mark moment", IDE hooks (Profile split button in the Run widget,
`profiler.*` actions in Run and Tools ▸ Profiler menus, Explorer "Profile this project", `Alt+F5`, status-bar widget, notification,
"Open in Profiler" in the Performance Monitor). Details: [UI_SHELL.md](UI_SHELL.md).

**Decisions and why**
* Built app runs in the Run window as `dotnet <dll>` and the host *attaches*; only Startup uses the host's suspended `launch` (the Run
  window cannot own a process that the host must start suspended on its own diagnostic port).
* Projects are always built in the chosen configuration (default **Release**): Debug numbers mislead, and a build is cheaper than an
  explanation. Attached Debug apps get a warning only.
* "Find problems" uses the `full` capture profile (one recording must show CPU, GC, exceptions, allocations, freezes). It is the heaviest
  preset; Advanced users can pick `cpu`/`memory`.
* Only a 25-line status store lives in the main bundle (so the red dot works without loading profiler code); a static-import-graph test
  guards "profiler code is lazy" because the production build is a single file.
* Recording progress comes from host events (1/s), not from a UI timer. No timers run while hidden.
* Health score is a documented placeholder (`placeholder-v1`) behind `HealthSummarizer`; "unknown" gives no score rather than 100.
* Registry golden update is deliberate: `KK_WRITE_GOLDEN=1 npx vitest run tests/registries.golden.test.ts` (new switch in the test).

**Verified (how)**
* ✅ `tsc --noEmit` 0 errors; `vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts` 16 files / 171 tests (151 profiler + registry golden + plugin readmes) green
  in the Linux sandbox (chart maths, state machine incl. failure at each step, recorder with fake host incl. cancel during preparation /
  analysis, host death, app exit, error mapping, health thresholds, overview model, quota, targets, live feed batching / ring / detach race,
  selector re-render counts, jsdom panel in 7 states, lazy-import graph).
* ✅ CI run 51928914628 on `6e70d63`: Linux, Windows (210 xUnit tests + the new Windows end-to-end), desktop-preview and workflow lint green.
  The end-to-end (`tests/e2e/profilerPanel.e2e.ts`) ran for real on Windows: `Recorder` → real `ProfilerHost` → CpuRatio fixture (net8.0), 5 s
  recording → session saved → analyzed → Overview data with 6 cards and no failed query part; the test took 5.9 s.
* ⏭ Not verified: anything visual (no browser), DPR crispness, light theme colours, contrast of `--prof-*` text, keyboard use in the real
  WebView, the real Run-window attach flow and the Release build step on a desktop, host memory during the recording (not measured),
  `npm run build` in the sandbox (the single-file build is killed by the 2 GB RAM limit, exit 137; CI `linux` runs `verify:ci`).

**Open problems / ideas**
* "Mark moment" bookmarks are not stored in the session (needs a protocol request; `timeline.markers` already has the `bookmark` kind).
* Run-configuration arguments / environment are not forwarded to the profiled app.
* Targets: framework-dependent output only (`bin/<cfg>/<tfm>/<Assembly>.dll`); custom `OutputPath` / `ArtifactsPath` are not resolved.
* Live monitor reads `live.sample` while a recording runs, i.e. a second small EventPipe session in the app (host design: one per host).
* A Debug build of an attached app is only warned about. A "profile again in Release" button on that warning would be easy.


## Agent 08 - CPU views

**Done**
* Hot spots (paged `VirtualList`, host-side sort/search/filter, takeaway sentence, Running/All with explanation, My code only, thread selector, action strip, context menu), Call tree (`VirtualTree`, lazy children, hot path, bottom-up, collapse framework frames, heat basis, breadcrumbs, `*`), Flame graph (own canvas renderer, culling, zoom stack + animation, search dimming, keyboard, tooltip, PNG/SVG/text export, hatched merged boxes), Callers & callees (history), Threads, Compare (`cpu.diff`), Explain drawer sketches, coach marks, docs `UI_CPU.md`.
* C#: `cpu.diff` (`CpuDiff`, `CpuViews.Shares`, `CpuService.DiffAsync`), `FlameRow.Category/SelfMs`, `QueryParams.CompareSessionId`; goldens updated.

**Decisions and why**
* Zoom of the flame graph is a client-side window over one response (cheap, no round trip); the 5 000-box cap is per recording.
* Hot-spot pages are fetched from `renderRow` through a microtask (the list has no "visible range" callback); `PagedRows` makes each page be asked once.
* The shared filter is applied to `CpuQueries` during render (idempotent) so children never fetch with a stale filter, and `rev` is the refetch signal.
* `cpu.diff` keeps only one cache in memory at a time (weak PCs) at the price of reloading.
* `strings.cpu.ts` is not re-exported from `strings.ts`: the static-import-graph test would (rightly) pull the profiler text into the main bundle.

**Measured / verified**
* ✅ Linux sandbox: `tsc --noEmit` 0 errors; `vitest run tests/profiler` all green (incl. 29 logic + 15 jsdom + 3 query tests); C# `CpuDiffTests`, `GoldenTests`, `CpuUnitTests`, `CpuAccuracy*` 65 passed / 1 skipped (net10.0, local).
* ✅ 100 000-box hit-test x 2 000 lookups < 500 ms (asserted); 50 000-row Hot spots mount ~35 rows (asserted).
* ⏭ Not verified: anything visual, real WebView, PNG/SVG download, `npm run build` in the sandbox (killed by the 2 GB RAM limit; CI runs it), Windows/WPF.

**Open problems / ideas**
* See HANDOFF-08.md ▸ Known bugs / limits. Idea: golden file for `cpu.diff` rows read by both C# and vitest.

## Agent 09 — Memory, GC, Events, UI Freezes pages + master timeline
**Done**: all four pages and the multi-lane master timeline (`docs/profiler/UI_MEMORY_RUNTIME.md`), leak assistant, retention viewer, lazy dominator tree with progress/cancel,
snapshot toolbar with A/B, GC status chips with documented thresholds, freeze details with how-to-fix texts, e2e test for AllocCount / StaticEventLeak (+ CI step), `TimeChart.readout`.

**Decisions and why**
* GC events, exception groups and the event log are fetched once with hard caps (2 000 / 300 / 2 000) and filtered in the page: filters (generation, blocking, my code) are not host parameters. Types / diff / instances / dominators are host-paged.
* The event log is built from `timeline.markers` (the only index with GC, exceptions, lock waits, freezes and snapshots together) - not a raw trace view.
* Master timeline = one canvas + one on-demand rAF (no loop). The Overview and the strip share `useTimeline`; the strip loads its own data if the Overview has not.
* The heap tab list works without an open recording (quick snapshots), the other three pages need a recording.
* `0` on the timeline stops propagation: otherwise the panel's number shortcut would switch to Sessions.
* Type → code is a regex text search (no LSP): robust, but it opens the first declaration it finds.

**Measured / verified**
* ✅ Linux sandbox: `tsc --noEmit` 0 errors; `vitest run tests/profiler` 21 files / 240 tests green (65 new: timelineMath 10, memLogic 23, leakAssistant 6, memoryViews 26).
* ✅ jsdom: 50 000 types / 3 000 GC events / 2 000 log rows mount < 80 rows; Leak assistant round trip (A → act → B → results) with fake host; cancel of the dominator build.
* ⏭ Not verified: anything visual (no browser), DPR/theme colours, wheel zoom feel, the e2e test against the real host (CI Windows job is the first run), `npm run build` (sandbox RAM), WPF.

**Open problems / ideas**: see HANDOFF-09.md.

## Agent 11 — Deep IDE integration

**Done**
* Editor "Profiler lens" (heat bars per method, overview ruler + minimap marks, hover What/Why/Fix card, stale note), CodeLens contributor `profiler`, Explorer/tab badges with cached folder aggregation, findings in Problems (source `Profiler`), editor menu + 9 actions, Source Resolution Service, Run banner, status-bar gauge + lens chip, one-time Hot Reload notice, "Record again & compare" offer, remembered preset per project, Settings page with "Clean up recordings". Docs: `docs/profiler/IDE_INTEGRATION.md`.
* TS mirror of `insights.list` (`host/insightsQueries.ts`) + `'insights.list'` in the request map (Agent 10 only did the C# side; there is still no Insights page / wizard in the UI).

**Decisions and why**
* A tiny always-loaded half (`overlayRegister.ts`, `overlayStore.ts`, `pathKey.ts`, `RunBanner.tsx`) and a lazy half (controller, model, resolver, feed). The lazy-import test allow-list grew by exactly those files.
* The overlay is fed by the Profiler's *selected session* (not a separate picker): one source of truth, and Problems / lenses / badges clear together on switch or delete.
* Method ranges are re-located by name before every draw and dropped when not found: a hidden marker is better than a marker on the wrong line.
* Findings are Problems *warnings* at most by default, and excluded from the status-bar counters unless opted in (filter in `useProblemCounts`, so the Problems window itself still lists them).
* Overview of the heat steps and lens texts is in IDE_INTEGRATION.md; numbers are labelled wall-clock sample time / estimate.

**Verified (how)**
* ✅ `tsc --noEmit` 0 errors; `vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts` 27 files / 359 tests green (Linux sandbox). New: sourceMap 37 cases (Persian names, drive case, `\\?\`, UNC, >260 chars, NFC, generated, SourceLink, suffix/ambiguity, type/LSP/text fallbacks, caching), overlayModel ~50 (heat steps, lens text, locate/end line incl. 20 000-line file window, stale, decoration planning, folder aggregation, problem mapping/dedupe/cap, buildOverlay), controller (decorations created, **no churn** when nothing changed, follow edits, drop vanished method, clear on disable, **100 attach/dispose cycles: 0 listeners, 0 timers, decorations cleared**), plugin-disable leak test (actions, lens contributor, Explorer badge, Problems, overlay data all removed; registry snapshot equals the one before), preset memory, clean-up selection.
* ✅ Registry golden regenerated deliberately (9 actions, 1 status widget, 1 CodeLens contributor, new settings, editor-menu contributor).
* ✅ CI run 51947842210 on `4a762ba` (lint-workflows, linux, desktop-preview, windows all green). The Windows e2e (`tests/e2e/profilerPanel.e2e.ts`, now 2 tests, real host + CpuRatio) passed: `HotA` resolves to the fixture's `Program.cs` line 25 (by type/member and by host path), the overlay puts it in heat step 4 (> 40 % asserted; known answer ≈ 75 %). ProfilerHost.Tests 315 passed.
* ⏭ `npm run build` in the sandbox is killed by the 2 GB RAM limit (exit 137, after "5199 modules transformed"); CI `linux` runs `verify:ci`.
* ⏭ Nothing seen on a real screen (no browser): bar widths / colours / hover card / lens width / badges / banner, dark + light, DPI.

**Open problems / ideas**
* No line-level data → method-level heat only. No per-method allocation numbers in the host.
* Binding-error timeline markers skipped (see IDE_INTEGRATION.md ▸ Limits).
* `RunConfig.profilePreset` is declared (additive) but only the localStorage memory is read/written today.
* The Problems "Ignore" ignores the whole rule (by rule id), not one location.
* Idea: bookmark button inside the hover card (needs a trusted command link); right now `Profiler: Add Bookmark From Finding` is an action.

## Agent 12: polish, onboarding, Playground
Done: Insights page (Agent 10 had delivered only the host side); first-run tour (4 steps, Help ▸ Profiler Tour); 24 tips; goal
cards; Release helper; Learn drawer (7 articles, inline SVG files, lazy); shortcut dialog; Welcome card; Profiler Playground
(`templates/profiler-playground`, action *Create Profiler Playground…*); polish CSS; contrast audit; visual harness.
Decisions:
* The IDE's New Project dialog runs `dotnet new`, which cannot host an offline sample, so the Playground is bundled as raw files
  and created by an action (Tools ▸ Profiler, Welcome, Profiler start screen, tour, Learn). It is not listed in that dialog.
* `tests/templates.test.ts` covers plugin templates only; the Playground is covered by `tests/profiler/guide.test.ts` and
  `PlaygroundAcceptanceTests.cs`.
* The Overview score (TS heuristic) and `insights.list` health (host) are still two different things. Insights shows no score.
Verified: ✅ Windows CI (run 51951412653): Playground builds (net8 and net10) and all 7 scenarios give the expected finding
(net8 build). ✅ UI seen in headless Chromium on Linux. ⏭ Nothing seen on a Windows screen.
Measured: flame layout ≈ 0.1 ms, down-sampling ≈ 0.4 ms. Host memory budgets (§ weak PC) were **not measured** by this agent.
Open: see HANDOFF-12.
Final CI: run 51953573389 on 9ecfb47, all four jobs green; 14/14 Playground tests (7 planted, 6 fixed, 1 README check).
Bundle (`report-size`): base 3 072 963 B gzip → 3 087 226 B (+14 263 B, ≈ +14 KB); raw +54 641 B.
Re-run existing host tests in that CI (Linux): 2 M-object heap query peak 341 MB; dump of 515 k objects peak 189 MB.

## Agent 13 — Hardening and packaging (branch `agent/profiler-13-hardening-packaging`)
### Done
* Packaging: both portable workflows publish the host, run `--selftest` and fail without it in the ZIP; `ProfilerHost.version`;
  host targets net8.0.
* Limits under stress: host watchdog, per-user recording lock, janitor, disk-full report, low-memory mode, start diagnosis,
  heap text hidden by default, leak tests, CI budget table (`budgets.json`) on Linux and Windows, .NET 10 and 11 fixture legs.
* Docs: user guide, troubleshooting, security, limitations, developing, architecture, Windows checklist.
* Finishing pass: the .NET 11 GC-poll helper (`Thread.PollGC`) is folded into its caller (it showed as a hot spot of its
  own and made the recursion test fail once: 59.85 % instead of ≥ 80 %); SPEC budget status; HANDOFF-13.

### Deliverables against the task
The original Agent 13 task text was **not available** to the finishing session. This list is derived from SPEC.md
("Packaging, limits under stress, docs, Windows checklist"), HANDOFF-12 and the branch commits.

| Criterion | State |
|---|---|
| Portable ZIP contains the host, build fails otherwise | ✅ run 51964877262 (`3a4ba01`); ZIP inspected: 35 host files, 9.2 MB, 3.5 MB zipped |
| Release workflow with the same steps | ⏭ not run (running it publishes a release) |
| Memory budgets measured and enforced | ✅ run 51964854279, all within product budget on Windows and Linux |
| UI long tasks ≤ 50 ms | ❌ not measured (no browser) |
| Stress / failure handling | ✅ host tests on Linux and Windows CI |
| Docs | ✅ |
| Windows checklist written | ✅ — executing it on a real desktop: ❌ nobody has |
| CI green | ✅ run 51964854279, all six jobs |

### Verified
* Sandbox (Linux): host tests 327 passed, 21 skipped; fixture accuracy subset on .NET 11.0.0-rc.3: 42 passed, 6 skipped.
* The intermittent 59.85 % failure itself was not reproduced locally. What was reproduced: 11–13 % of samples in `PollGC`
  called from the loop around the recursion.

### Open
* HANDOFF-12 TODO 1–5 (Windows run through the IDE, screenshot review, Overview score vs `insights.list` health, copy pass /
  `strings.fa.ts`, `codeNav.ts` → `resolveSource`, timeline bookmarks) were not done.

## Agent 14 — Final review (branch `agent/profiler-14-final`)
**Done**: review and fixes in [FINAL_REVIEW.md](FINAL_REVIEW.md); one health score; wall-clock wording; version 0.2.0;
release notes. **Verified**: ✅ sandbox `tsc` 0 errors, profiler vitest 388 green, host tests 327 passed / 21 skipped;
✅ budgets on Linux CI (run 51970236893). ⏭ Nothing used by hand on Windows/WPF; UI long tasks not measured.

### Release 0.2.0 (agent 14)
* `main` merge `81f3ea6`, CI green (run 51972911148, six jobs). Release run 51974517476: success.
* ✅ https://github.com/adam1442/Notion_Clone/releases/tag/v0.2.0 — ZIP 10 126 978 bytes, SHA-256
  `19c4892aec83561ea450ce28f4e399fcbbc99c1086338d3849fcade6db48485c` (downloaded, matches `latest.json`), URLs answer 200,
  `tools/profiler-host/ProfilerHost.version` = 0.2.0.
* ⏭ The released app has not been started on a Windows desktop by anyone.
