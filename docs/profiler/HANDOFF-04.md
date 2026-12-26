# Handoff 04 → Agent 05

Branch from `agent/profiler-04-runtime-events`. Read `GC_ANALYSIS`, `UI_FREEZE`, `PROTOCOL` (Runtime views), `STATE`.

## Summary
Everything in a recording that is not CPU stacks can now be queried: GC, allocations (estimates), exceptions, lock
waits, threads and pool starvation (Suspected), startup/JIT, counters, UI freezes (Suspected) and the master timeline.
Known answers are asserted on fixtures. **There is no new UI.**

## File map (added)
```
tools/ProfilerHost.Core/Analysis/Events/   EventData (records, events.kev), EventsBuilder, FreezeDetector,
                                           EventMessages (row DTOs), RuntimeViews
tools/ProfilerHost.Tests/                  RuntimeUnitTests, RuntimeViewTests, RuntimeAccuracyTests,
                                           golden/runtime-view.*.json
src/features/profiler/host/runtimeQueries.ts   (+ types and PROTOCOL_KEYS in protocol.ts)
tests/profiler/runtimeQueries.test.ts
docs/profiler/GC_ANALYSIS.md, UI_FREEZE.md
```
Changed: `TraceReader`, `CpuService`, `CpuMessages` (params `points`, `thresholdMs`; `Series.Min`;
`QueryResult.Info`), `CaptureProfiles` (one keyword), fixtures `GcPressure`, `AllocCount` (`--churn N`), `Fixture`
(writes `<name>.actual.json`).

## Contracts others rely on
* `new RuntimeQueries(client, { sessionId, sessionsDir, workspaceKey })`: one method per view, `setFilter({ range,
  threads, userModules, outputDirs })`, `cancel()`. It does not call `analyze.start`: use `CpuQueries.analyze` for
  progress, or let the first query analyse.
* Pass `userModules` (the solution's assembly names): "your code", throw sites and freeze culprits depend on it.
* Timeline brush = `range` on every view. All series of one answer share `t`.
* Bookmarks and snapshot points: write `<session>/markers.json` (format in PROTOCOL.md).
* Regenerate runtime goldens: `KK_WRITE_GOLDEN=1 dotnet test tools/ProfilerHost.Tests --filter RuntimeViewTests`.
* Heavy work (your snapshots) must take the `HeavyWorkGate` from `HostService.Create`.

## Run tests
```bash
export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH     # SDK 10 + runtime 8
dotnet test tools/ProfilerHost.Tests -c Release -m:1 -p:UseSharedCompilation=false        # ≈ 3 min
dotnet test tools/ProfilerHost.Tests -c Release -m:1 --filter FullyQualifiedName~Runtime  # ≈ 50 s
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
npx vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts
```

## Known bugs and limits
`STATE.md` ▸ Agent 04 ▸ Unverified and Open problems. Most important: idle host ~100 MB (budget 60); several freeze
kinds and background GC are proven on hand-made events only; no thread names; allocation numbers are estimates.

## TODO for Agent 05, in order
1. Heap snapshots (ClrMD 4.x): `snapshot.take/list/delete`, `heap.types`, diff. Check free RAM; take the gate.
2. Write a `snapshot` entry into `markers.json` with the snapshot's time.
3. Route `heap.*` in `HostService` / `CpuService.QueryAsync` (like `RuntimeViews.Handles`); add goldens.
4. Retention paths; `Fixtures/AllocCount` (10 000 `LeakItem`), `StaticEventLeak`, `StaticEventLeakWpf`.
5. Still open from before: lower idle memory (analysis in a child process?), `env.check { target }`.
