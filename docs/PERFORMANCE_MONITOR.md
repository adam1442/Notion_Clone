# Live Performance Monitor (Agent 29, part 13/14)

Code: `src/features/performance/`; Rust: `system_process_stats` in `src-tauri/src/system.rs` (see RUST_NOTES). Tool window id `performance` (Tools ▸ Performance Monitor, `Ctrl+Alt+Shift+M`).

## Phase 1 — no external tools
* Targets: running **Run** sessions (`useRuns`, status `running`, pid known), the **debuggee** (DAP `process` event `systemProcessId`, cleared when the session goes idle), or any **PID typed in** the toolbar. The newest running session is selected automatically (`performance.autoSelect`).
* Each sample asks the host for the whole process tree (`SystemService.processStats`, Rust/sysinfo): CPU % (sum; relative to the machine by default, `performance.cpuScale`), working set, private bytes (sysinfo `virtual_memory` = commit charge on Windows ⏭ verify), thread count (**not available** → shown as n/a; sysinfo does not report it on Windows). Hosts without the command fall back to `SystemService.memory()` (memory only, CPU n/a).
* Canvas line charts (`LineChart.tsx`, no dependency), right-aligned window (`performance.windowMinutes`, default 5), hover readout, Pause/Resume, Clear, **Copy CSV**, process-tree table.
* Resource rules: the sampler lives only while `PerfPanel` is mounted (the tool window host unmounts hidden windows) and a session exists; `setTimeout` chain (no overlapping calls), 2 s default (≥ 3 s in Power Save Mode), no sample while the page is hidden; stops when the process tree is empty; typed-array ring buffer with fixed capacity; the first sample is a warm-up (sysinfo needs two refreshes for CPU).

## Phase 2 — .NET counters (optional)
Detection order: setting `performance.counters.path` → `<data>/tools/dotnet-counters` → PATH → `~/.dotnet/tools`; **Install (portable)** uses `dotnet tool install dotnet-counters --tool-path`. The mode is probed at runtime: `monitor --help` containing `--format` ⇒ `monitor … --format json` (JSON lines); else `collect --help` with `--format` ⇒ `collect --format json -o <data>/cache/perf/…` tailed every refresh and rotated at 2 MB; else the plain `monitor` table is parsed. Parsing (`counterParse.ts`) is tolerant (names or display names; bytes → MB). Gauges + charts: GC heap, allocation rate, gen0/1/2 collections, exceptions, thread-pool queue/threads, lock contentions (rate counters show per-interval value and a running total). No “GC now”. Counters start manually (or `performance.counters.autoStart`, never in Power Save Mode) and stop with the session/window.

## Leak hunting
Not in scope (no snapshots). The help panel explains `dotnet-gcdump collect -p <pid>`, `dotnet-dump`, PerfView / Visual Studio Diagnostic Tools; `performance.leakTool` names an External Tools entry that gets a **Run leak-hunting tool** button.

## Verified vs assumed
* ✅ tsc/build; counter parser self-checks (*Performance Monitor: Run Counter Parser Self-Checks*).
* ⏭ On device: sysinfo CPU numbers vs Task Manager, private bytes semantics, DAP `process` event from netcoredbg, dotnet-counters flags/JSON shape of the installed version, `$(PID)` availability for the leak tool.
* The browser preview returns synthetic numbers (`WebSystem.processStats`, names end with “(demo)”).
