# Profiler capture engine

Code: `tools/ProfilerHost.Core/Capture/`, `Store/`. Wire format: [PROTOCOL.md](PROTOCOL.md).

## Targets
| | How |
|---|---|
| `attach` | `ProcessInfo2` over the diagnostics IPC (runtime version, entry assembly), then `StartEventPipeSessionAsync`. |
| `launch`, method `port` (**default**) | Listen with `DiagnosticsClientConnector.FromDiagnosticPort("<port>,listen")`, start the app with `DOTNET_DiagnosticPorts=<port>,connect,suspend`, start EventPipe, then `ResumeRuntime`. |
| `launch`, method `env` (fallback) | `DOTNET_EnableEventPipe=1`, `DOTNET_EventPipeConfig`, `DOTNET_EventPipeOutputPath`, `DOTNET_EventPipeCircularMB` (hex), `DOTNET_EventPipeOutputStreaming=1`. |

**Why the port is the default:** it captures from the first managed method *and* can be stopped, capped and watched. With
the variables the runtime writes on its own until the process exits: no stop, no progress, no size limit before exit. If
the recording ends while such an app still runs, the session is `partial` (method names are only written at exit). The
fallback is for cases where the app cannot connect to our port.

The app is started directly (`dotnet App.dll` or the apphost, never `dotnet run`), its output goes to
`app-output.log` in the session (first 1 MB, only while recording), and it is **not** killed when a recording ends. It is killed only when the
launch itself fails.

Refusals: `E_TARGET_NOT_FOUND`, `E_NOT_DOTNET` (no diagnostics port), `E_ACCESS_DENIED`, `E_UNSUPPORTED_RUNTIME`
(< .NET 6), `E_ARCH_MISMATCH` (app and host CPU types differ), `E_BUSY` (another recording), `E_LOW_MEMORY` (< 300 MB
free), `E_LOW_DISK` (< 300 MB free). Below 700 MB RAM / 1 GB disk the recording starts with a warning.

## Profiles (`CaptureProfiles.cs`)
`RecordingSettings.profile`, or chosen from the wizard goals (`startup` → startup; cpu + memory → full; cpu → cpu;
memory → memory; otherwise quick). Every profile has the counters provider and requests the **rundown** (method names of
everything on the stacks, written when the session stops) and stacks.

| Profile | Sample profiler | Runtime provider level | Runtime keywords |
|---|---|---|---|
| `quick` | yes | Informational | GC, Exception, Stack, Contention |
| `cpu` | yes | Informational | quick + Loader, Jit, NGen, JittedMethodILToNativeMap, Contention, Threading |
| `memory` | no | .NET 10+: Informational; older: **Verbose** | GC, Exception, Stack, GCHandle, Type; .NET 10+: AllocationSampling |
| `startup` | yes | Verbose | GC, Exception, Stack, Contention, Loader, Jit, NGen, ILToNativeMap, AssemblyLoader, Compilation |
| `full` | yes | Verbose | union of the above; .NET 9+: WaitHandle |

Providers:
* `Microsoft-DotNETCore-SampleProfiler`, keywords `0xF00000000000`. Samples managed threads **running or waiting**:
  *wall-clock sample time*, not CPU time. No sampling rate is assumed anywhere; raw timestamps are stored.
* `Microsoft-Windows-DotNETRuntime` (name used on every OS).
* `System.Runtime`, argument `EventCounterIntervalSec` (setting `counterIntervalSeconds`, default 1).
* Optional (`networkEvents`, off): `System.Net.Http`, `System.Net.NameResolution`, `System.Net.Security`,
  `System.Net.Sockets`.
* Optional (`gcSurvival`, off, expensive): keyword `GCHeapSurvivalAndMovement`.

Keywords (from [`ClrEtwAll.man`](https://github.com/dotnet/runtime/blob/main/src/coreclr/vm/ClrEtwAll.man)): GC `0x1`,
GCHandle `0x2`, AssemblyLoader `0x4`, Loader `0x8`, Jit `0x10`, NGen `0x20`, Contention `0x4000`, Exception `0x8000`,
Threading `0x10000`, JittedMethodILToNativeMap `0x20000`, Type `0x80000`, GCHeapSurvivalAndMovement `0x400000`,
Stack `0x40000000`, Compilation `0x1000000000`, WaitHandle `0x40000000000`, AllocationSampling `0x80000000000`.

**Allocations.** .NET 10+ emits `AllocationSampled` (event id **303**, randomised sampling); TraceEvent 4.0.2 has no typed
parser for it ([perfview#2385](https://github.com/microsoft/perfview/issues/2385)), so check `ID == 303` and decode the
payload. Older runtimes emit `GCAllocationTick` (about every 100 KB, Verbose). Both are **sampled estimates**.

References:
[diagnostics IPC protocol](https://github.com/dotnet/diagnostics/blob/main/documentation/design-docs/ipc-protocol.md) ·
[EventPipe](https://learn.microsoft.com/dotnet/core/diagnostics/eventpipe) ·
[well-known providers](https://learn.microsoft.com/dotnet/core/diagnostics/well-known-event-providers) ·
[dotnet-trace](https://learn.microsoft.com/dotnet/core/diagnostics/dotnet-trace) ·
[counter definitions](https://github.com/dotnet/runtime/blob/main/src/libraries/System.Private.CoreLib/src/System/Diagnostics/Tracing/RuntimeEventSource.cs)

## Safety rails
| Rail | Behaviour |
|---|---|
| Duration | `durationSeconds` (default 30) ends normally. `0` records until stop; `maxDurationSeconds` (300, ≤ 3600) then stops with `limitHit: duration`. |
| Size | `maxFileMB` (1024), also ≤ half the free disk. Stop is requested at 90 % so the rundown fits; `limitHit: fileSize`, `truncated`. Far beyond the cap (+50 %, at least +32 MB) the rest is dropped. |
| Buffer | `bufferMB` 64 (4–256), allocated **in the target**. |
| Lost events | Counted after stop from the trace's sequence numbers (`lostEvents`). `null` = the file could not be read to the end; never a made-up 0. |
| Stop hangs | 30 s for stop and for draining, then the session is disposed and marked `partial`. |
| Target exits | `limitHit: targetExited`, data kept. |
| Exclusive work | `HeavyWorkGate`: analysis and snapshots (later agents) must enter it too. |
| Host shutdown | stdin closed / `shutdown`: the recording is stopped and saved first. |

## Sessions on disk
`<sessionsDir>/<workspaceKey>/<sessionId>/{session.json, trace.nettrace, app-output.log, .lock}`. `session.json` is
written atomically. `.lock` is held while recording, so no host deletes it. A `recording` session without a holder
becomes `incomplete`. Quota (`quotaMB`, 2048) deletes the oldest sessions of all workspaces, before and after a
recording; only folders containing `session.json` are touched.

## Live counters
`live.subscribe` opens its own small session (counters only, 4 MB buffer, no rundown). One subscription per host.
`live.sample` at most once per interval (≥ 1 s); if the IDE has not taken the previous one, the new one is dropped and
counted in `droppedSamples`. `workingSetBytes` and `gcHeapBytes` come from counters in MB (10⁶ bytes).

## Command line
```bash
ProfilerHost collect --launch bin/Debug/net10.0/App.dll --profile cpu --seconds 10 --out /tmp/sessions -- app args
ProfilerHost collect --pid 1234 --profile memory --seconds 10 --data-dir <ide data dir>
ProfilerHost sessions list --out /tmp/sessions
```
stdout = JSON lines; the last line of `collect` is `session.json`. Ctrl+C stops and saves.

## Note (Agent 04)
`startup` and `full` also enable keyword `0x2000000000` (CompilationDiagnostic) for `R2RGetEntryPoint`, the source of
the precompiled-method count. The `memory` profile has no sample profiler: CPU, thread and freeze views are empty.
