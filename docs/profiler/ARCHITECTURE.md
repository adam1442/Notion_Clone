# Kekenik Profiler — architecture

Describes the implementation as of relay agent 13. **[built]** = exists and is tested (mostly on Linux and CI; see
[STATE.md](STATE.md) for what is unverified on a real Windows desktop).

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
src/plugins/builtin/profiler/   thin plugin: manifest (0.2.0), icon, README
src/features/profiler/
  register.ts settings.ts strings*.ts     registration (only these and ide/{actions,status,overlayRegister} load at start)
  host/       protocol, client, transport, locate, classify (start failures), version, typed queries
  model/      pure logic: presets, lowMemory, targets, health, quota, recording machine
  session/    recorder, snapshot, paths, IDE wiring     store/   zustand stores
  views/      lazy pages: overview, live, cpu, threads, memory, gc, events, freezes, insights, sessions, settings
  ide/        editor overlay, CodeLens, Problems, navigation, source resolution, status widget, Run banner
  cpu/ memory/ runtime/ insights/ timeline/ ui/kit (canvas charts)   onboarding/ learn/ playground/
tools/ProfilerHost/             exe: serve, --selftest, CLI; writes ProfilerHost.version
tools/ProfilerHost.Core/        Protocol/ Capture/ Store/ Analysis/{Cpu,Events,Symbols} Heap/ Insights/ Lifetime.cs
tools/ProfilerHost.Tests/       xUnit + golden/*.json + Perf metrics
tools/ProfilerFixtures/         apps with known answers
templates/profiler-playground/  WPF app with planted problems
tests/profiler/  tests/e2e/     vitest; Windows end-to-end against the real host
```
Pure logic lives outside components (there is no browser in the relay sandbox): e.g. `views/model.ts`.

## Package pins
| Package | Version | Why |
|---|---|---|
| `Microsoft.Diagnostics.NETCore.Client` | **0.2.756701** | Newest stable on nuget.org when pinned. Public API used: `GetPublishedProcesses`; later `StartEventPipeSession(Async)`, `ResumeRuntime`, `DiagnosticsClientConnector`. |
| `Microsoft.Diagnostics.Tracing.TraceEvent` | **4.0.2** | Newest stable when pinned. Capture uses `EventPipeEventSource` (lost events, live counters); analysis uses `TraceLog`, the only public way to EventPipe stacks (measured: [STATE](STATE.md), Agent 03). Its native ETW/PDB libraries are deleted after build. |
| `Xunit.SkippableFact` | 1.4.13 | tests only |
| `Microsoft.Diagnostics.Runtime` (ClrMD) | **4.2.751201** | Stay on **4.x** (relay decision). Used only in `Heap/ClrMdSource.cs`. |
| xunit 2.9.2, runner 2.8.2, Test.Sdk 17.11.1 | tests | Same as `XamlPreviewHost.Tests`. |

Notes on 0.2.756701: it has **no public process-info API**, so `listProcesses` reads command line and architecture from
the OS (`/proc` on Linux; `NtQueryInformationProcess` + `IsWow64Process2` on Windows) and reports `runtimeVersion:
null`. `ReversedDiagnosticsServer` is **internal**.

## Host runtime settings
`net8.0` (host and core; runs on .NET 8 or newer), `RollForward=LatestMajor`, Workstation non-concurrent GC, `TieredPGO=false`, `InvariantGlobalization=true`.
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
| Locate | setting `profiler.hostPath` (`.exe`, or `.dll` run via `dotnet`) → `<exeDir>/tools/profiler-host/ProfilerHost.exe` → dev builds only: `<repo>/tools/ProfilerHost/bin/{Debug,Release}/net8.0/`. [built] |
| Idle | No visible profiler view, no pending request, no `hold()` for `profiler.idleStopMinutes` → `shutdown`, then kill. [built] |
| stdin EOF | Host cancels work and exits 0 within 2 s. [built] |
| Parent gone / forgotten | The host watches its parent process id and exits when it ends; it also exits after 65 idle minutes (`Lifetime.cs`). [built] |
| One recording | A per-user lock file in the temp folder: a second IDE window gets `E_BUSY`. [built] |
| Janitor | At the start of a recording: quota, old `*.tmp`/`*.etlx` files, leftover snapshot folders. Never during analysis. [built] |
| Packaging | Portable ZIP: `tools/profiler-host/` (framework-dependent win-x64, about 9 MB, 3.3 MB zipped, no ReadyToRun: it was 8.4 MB zipped for ~0.1 s faster start). Both workflows fail without it. [built] |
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
