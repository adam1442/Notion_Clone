# Kekenik Profiler — architecture

Status legend: **[built]** exists and is tested; **[planned]** design for a later agent.

## Process model
```
 Kekenik Code (Tauri)                         ProfilerHost (.NET console, on demand)      Target app
 ┌──────────────────────────┐  stdin  JSONL  ┌───────────────────────────────┐  diag IPC  ┌──────────┐
 │ WebView: React panels    │ ─────────────▶ │ ProtocolServer                │ ─────────▶ │ .NET 6+  │
 │  ProfilerHostClient      │ ◀───────────── │  capture · analyze · query    │ ◀───────── │ runtime  │
 │ Rust: ProcessService     │  stdout JSONL  │  stderr = diagnostics only    │ EventPipe  └──────────┘
 └──────────────────────────┘                └──────────────┬────────────────┘
                                                            ▼
                                        <data>/profiler/<workspaceKey>/<sessionId>/
```

## Folders
```
src/plugins/builtin/profiler/   thin plugin: manifest, icon, README, activate            [built]
src/features/profiler/
  register.ts  settings.ts  strings.ts  targets.ts                                       [built]
  host/        protocol.ts  client.ts  transport.ts  locate.ts                           [built]
  store/       hostStore.ts (zustand; subscribe with selectors)                          [built]
  views/       ProfilerPanel.tsx  model.ts  profiler.css (placeholder panel)             [built]
  charts/  insights/  ide/                                                               [planned]
tools/ProfilerHost/             exe: CLI, GC settings                                    [built]
tools/ProfilerHost.Core/        all logic, platform neutral                              [built]
  Protocol/  Messages, Errors, LineReader, ProtocolServer
  HostService.cs (registers handlers)  EnvCheck.cs  Processes.cs  HostLog.cs
  Capture/  Store/                                                                        [built]
  Analysis/Cpu/  TraceReader → CpuCacheBuilder → CpuData (cache) → ViewTree/CpuViews; CpuService  [built]
  Analysis/Symbols/  SymbolResolver (portable PDB)                                        [built]
  Heap/      IHeapSource, ClrMdSource (only ClrMD file), SnapshotBuilder, KHeap format, HeapViews, SnapshotService   [built]
tools/ProfilerHost.Tests/       xUnit + golden/*.json                                    [built]
tools/ProfilerFixtures/         apps with known answers                                  [built]
tests/profiler/                 vitest                                                   [built]
```
Pure logic lives outside components (there is no browser in the relay sandbox): e.g. `views/model.ts`.

## Package pins
| Package | Version | Why |
|---|---|---|
| `Microsoft.Diagnostics.NETCore.Client` | **0.2.756701** | Newest stable on nuget.org when pinned. Public API used: `GetPublishedProcesses`; later `StartEventPipeSession(Async)`, `ResumeRuntime`, `DiagnosticsClientConnector`. |
| `Microsoft.Diagnostics.Tracing.TraceEvent` | **4.0.2** | Newest stable when pinned. Capture uses `EventPipeEventSource` (lost events, live counters); analysis uses `TraceLog`, the only public way to EventPipe stacks (measured: [STATE](STATE.md), Agent 03). Its native ETW/PDB libraries are deleted after build. |
| `Xunit.SkippableFact` | 1.4.13 | tests only |
| `Microsoft.Diagnostics.Runtime` (ClrMD) | not added (Agent 05) | Stay on **4.x** (relay decision). |
| xunit 2.9.2, runner 2.8.2, Test.Sdk 17.11.1 | tests | Same as `XamlPreviewHost.Tests`. |

Notes on 0.2.756701: it has **no public process-info API**, so `listProcesses` reads command line and architecture from
the OS (`/proc` on Linux; `NtQueryInformationProcess` + `IsWow64Process2` on Windows) and reports `runtimeVersion:
null`. `ReversedDiagnosticsServer` is **internal**.

## Host runtime settings
`net10.0`, `RollForward=LatestMajor`, Workstation non-concurrent GC, `TieredPGO=false`, `InvariantGlobalization=true`.
The IDE also sets `DOTNET_GCConserveMemory=5` when spawning.

## Threading model of the host
* One **reader** loop (stdin) parses and dispatches. It never does work itself.                               [built]
* Every request runs on the thread pool with its own `CancellationTokenSource`; ≤ 16 in flight.               [built]
* One **writer** at a time (semaphore); `Console.Out` is redirected to stderr.                                [built]
* A single **heavy-work gate**: at most one of {recording, analysis, heap snapshot}; others get `E_BUSY`.     [gate built; recording uses it]
* Recording: one dedicated task copies the EventPipe stream straight to `trace.nettrace` (no parsing on the hot path);
  live counters use a second, tiny EventPipe session.                                                        [built]
* Handlers must check the token at least every 100 ms of work.

## Lifecycle
| Event | Behaviour |
|---|---|
| Start | Only on a request from the UI (lazy). Requires enabled + trusted workspace, re-checked on every request (a running host is stopped when either is lost). `hello` must answer in 20 s. [built] |
| Locate | setting `profiler.hostPath` (`.exe`, or `.dll` run via `dotnet`) → `<exeDir>/tools/profiler-host/ProfilerHost.exe` → dev builds only: `<repo>/tools/ProfilerHost/bin/{Debug,Release}/net10.0/`. [built] |
| Idle | No visible profiler view, no pending request, no `hold()` for `profiler.idleStopMinutes` → `shutdown`, then kill. [built] |
| stdin EOF | Host cancels work and exits 0 within 2 s. [built] |
| Crash | Pending requests fail with `E_HOST_EXITED`. No background restart: the next request starts a new host. 3 crashes in 5 min → refuse until the user presses *Restart profiler*. [built] |
| Corrupt output | A bad line is ignored; 10 in a row or a line > 1 MB kills the host. [built] |
| Crash during a recording | The partial `trace.nettrace` stays; the session is marked `incomplete`. [built] |

## Data flow
```
record : UI ─session.start─▶ host ─StartEventPipeSession(64 MB)─▶ target ══stream══▶ trace.nettrace
                             host ─live.sample events (≤ 1/s, latest wins)─▶ UI
analyze: UI ─analyze.start─▶ trace.nettrace ─▶ one pass ─▶ cache files (compact binary/JSON) ─▶ analyze.progress
view   : UI ─query{view,range,offset,limit}─▶ read cache ─▶ one page (≤ 500 rows, ≤ 2 000 points)
heap   : UI ─snapshot.take─▶ ClrMD process snapshot ─▶ snapshots/<id> ─▶ query heap.*
```

## Session store                                                                                        [built]
```
<appDataDir>/profiler/
  <workspaceKey>/                 16 hex chars of SHA-256(lower-cased forward-slash workspace root)
    <sessionId>/                  yyyyMMdd-HHmmss-xxxx
      session.json                see DATA_MODEL.md; written first, rewritten atomically
      trace.nettrace              raw EventPipe stream (input of every analysis; readable by PerfView)
      cache/                      versioned analysis outputs; safe to delete and rebuild
      snapshots/<snapshotId>/     meta.json + object index
```
All JSON is UTF-8 without BOM. Paths use forward slashes on the wire. Handle non-ASCII names and paths > 260 chars.
Quota `profiler.sessionQuotaMB`: delete oldest sessions first, never the one in use.

## Finding the right process
`dotnet run` starts a `dotnet` host (plus MSBuild/compiler servers) that then starts the app. The IDE knows the root
PID from the Run session (`useRunTargets`). `pickAppProcess` (now in `features/profiler/targets.ts`, shared with the
Performance Monitor, behaviour unchanged) walks the process tree from `SystemService.processStats`, skips console
helpers and a `dotnet` process that has children, and takes the largest working set. Profiler flow: get the tree for
the Run PID → intersect with `listProcesses` (only .NET processes answer diagnostics) → `pickAppProcess`. If more than
one candidate remains, let the user choose. Wait up to 15 s for the app to appear after *Run*.

## Startup profiling                                                              [built: see CAPTURE.md]
The app must be suspended before its first managed code.

**A. Reverse diagnostic port (preferred).** The host listens on a port and starts the app with
`DOTNET_DiagnosticPorts=<port>,suspend` (port: a pipe name on Windows, a socket path elsewhere). With this library
version use the public `DiagnosticsClientConnector.FromDiagnosticPort("<port>", ct)`: start it listening, launch the
target, await the connector, start the EventPipe session on `connector.Instance`, then `ResumeRuntime()`. Port strings: `<port>,listen` (host) and `<port>,connect,suspend` (app), ✅ verified on Linux. Children inherit the variable, so for
`dotnet run` **build first, then start the produced apphost directly** (`dotnet build`, then the `.exe`).

**B. Environment variables (fallback, no connection needed).** `DOTNET_EnableEventPipe=1`,
`DOTNET_EventPipeOutputPath=<file, {pid} allowed>`, `DOTNET_EventPipeConfig=<Provider:Keywords:Level,…>`,
`DOTNET_EventPipeCircularMB=<n>`, `DOTNET_EventPipeOutputStreaming=1`. Simple and robust, but the runtime writes until
exit, there is no live progress, and limits cannot be enforced by the host (watch the file size and tell the user).

## Analysis notes for later agents
* Samples come from `Microsoft-DotNETCore-SampleProfiler`: **managed threads, running or waiting**. That is wall-clock
  sample time. Derive durations from sample timestamps; never assume 1 ms. CPU % comes from process counters.
* Runtime events: `Microsoft-Windows-DotNETRuntime` (GC, exceptions, contention, threading, JIT/loader keywords).
  Verify keyword values and the .NET 10 sampled-allocation event against current Microsoft docs before use.
* WPF's own ETW provider is not available through EventPipe. UI freezes are therefore **inferred**: find the UI thread
  by `Dispatcher` frames; a run of samples > 100 ms in which it is not in the message-pump wait is a freeze. Report the
  resolution (sample spacing) with the duration.
* ClrMD walks the whole heap, including dead objects. Report *reachable* numbers by traversing from roots.
* Read `lostEvents` from the trace and copy it into `session.json` and every summary.
