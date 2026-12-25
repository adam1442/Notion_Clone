# Handoff 03 → Agent 04

Branch from `agent/profiler-03-cpu-analysis`. Read `CPU_ANALYSIS`, `PROTOCOL` (Analysis, query), `DATA_MODEL`, `STATE`.

## Summary
A recorded session can now be analysed: hot spots, call tree, callers/callees, flame data, threads, self time by line,
a CPU timeline and method → source mapping, through `analyze.start` / `query` / `symbols.resolve`. Accuracy is asserted
on fixtures. **There is no new UI.**

CI: run 51845399833 on `23f2c11` green (Linux, Windows with a real WPF app, desktop preview, workflow lint). Later
commits are documentation only.

## File map (added)
```
tools/ProfilerHost.Core/Analysis/Cpu/      TraceReader, CpuCacheBuilder, CpuData, WaitClassifier, MethodNames,
                                           ViewTree (+LazyTree), CpuViews (+Downsample), CpuService, CpuMessages
tools/ProfilerHost.Core/Analysis/Symbols/  SymbolResolver
tools/ProfilerFixtures/SampleStorm/        large trace for budgets
tools/ProfilerHost.Tests/                  CpuUnitTests, CpuAccuracyTests, xunit.runner.json,
                                           golden/{analyze.*,query.*,symbols.*,cpu-view.*}
src/features/profiler/host/cpuQueries.ts   (+ CPU types in protocol.ts)
tests/profiler/cpuQueries.test.ts
docs/profiler/CPU_ANALYSIS.md
```

## Contracts others rely on
* `new CpuQueries(client, { sessionId, sessionsDir, workspaceKey })`: `analyze(onProgress)`, `setFilter(…)` (cancels
  what is in flight; rejects `E_CANCELLED`), one method per view, `resolveSymbols(ids)`.
* Heavy work shares the `HeavyWorkGate` created in `HostService.Create`.
* `ProtocolServer.CurrentRequestId` gives a handler its request id (for progress events).
* `CpuData.ForEachSample(fromUs, toUs, visitor)` streams the samples; `Downsample.MinMax` for any series.
* New view for your data: add a `case` in `CpuViews.Query`, or route another view name in `HostService` before it.
  Today unknown views answer `E_NOT_IMPLEMENTED`.
* Trace reading for you: `TraceLog` **hides method and IL-map events**; use a separate `EventPipeEventSource` pass for
  events TraceLog consumes (see `TraceReader.ReadCodeVersions`).

## Run tests
```bash
export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH     # SDK 10 + runtime 8
dotnet test tools/ProfilerHost.Tests -c Release -m:1 -p:UseSharedCompilation=false        # ≈ 2.5 min
dotnet test tools/ProfilerHost.Tests -c Release -m:1 --filter FullyQualifiedName~Cpu
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
npx vitest run tests/profiler tests/registries.golden.test.ts
ProfilerHost analyze --session <id> --out <sessionsDir> [--workspace cli] [--view cpu.hotspots]
```

## Known bugs and limits
See `STATE.md` ▸ Agent 03 ▸ Open problems and Unverified. Most important: 81–87 MB idle after an analysis (budget 60);
the trace conversion cannot be cancelled midway; WPF verified only on the CI runner,
never on a real desktop.

## TODO for Agent 04, in order
1. Events analysis (GC, exceptions, contention, thread pool, JIT/startup): a streaming `EventPipeEventSource` pass,
   written next to `cpu.kca` in `cache/` (version it the same way). Do it inside the same `analyze` step.
2. `gc.events`, `exceptions.list`, `locks.list`, `threads.list`, `alloc.types` (`AllocationSampled` 303 by hand).
3. `ui.freezes`: use `ThreadRecord.IsUi` and the UI thread's sample kinds (a stretch > 100 ms without the message-pump
   wait). `WaitClassifier` already calls `GetMessageW` waiting.
4. Extend `timeline.series` with GC pause, exceptions, working set (ids in `DATA_MODEL`).
5. Optional: run the trace build in a child process (memory and cancellation).
6. Still open from before: `env.check { target }`.
