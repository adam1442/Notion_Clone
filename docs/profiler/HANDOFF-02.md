# Handoff 02 → Agent 03 (CPU analysis)

Branch from `agent/profiler-02-host-capture`. Read `CAPTURE`, `PROTOCOL`, `DATA_MODEL`, `TESTING`, `STATE`.

## Summary
The host now records .NET 6+ apps (attach, startup launch, env-var fallback) into session folders, counts dropped
events, streams live counters and has a CLI. Fixtures with known answers exist. **Nothing analyses a trace yet and there
is no new UI.**

## File map (added)
```
tools/ProfilerHost.Core/Capture/  CaptureProfiles, TargetInspector (+DiagnosticsIpc), Recording (+SessionStartParams),
                                  LaunchedTarget, LiveMonitor, CaptureEngine (+HeavyWorkGate)
tools/ProfilerHost.Core/Store/    SessionStore (RecordingSettings, TargetInfo, SessionInfo)
tools/ProfilerHost/Cli.cs         collect, sessions list
tools/ProfilerFixtures/           12 fixtures, Shared/Fixture.cs, build.sh, build.ps1
tools/ProfilerHost.Tests/         CaptureSupport, CaptureTests, StoreTests, golden/{session.*,live.*}
src/features/profiler/host/       recording.ts (startRecording); protocol.ts extended
tests/profiler/recording.test.ts
docs/profiler/CAPTURE.md
```

## Contracts others rely on
* Trace: `SessionStore.SessionDir(sessionsDir, workspaceKey, sessionId)/trace.nettrace`; metadata via `SessionStore.Open`.
  Analysis writes `state: "analyzed"`, `sampleCount`, `sampleIntervalMsMedian` with `SessionStore.Write`.
* Heavy work: analysis and snapshots must run inside `HeavyWorkGate.Enter(...)`. Create **one** gate in
  `HostService` and pass it to `CaptureEngine` (its constructor already accepts it).
* TS: `startRecording(client, params, onState)` → `{ sessionId, pid, finished, stop() }`;
  `client.on('live.sample' | 'live.ended' | 'session.progress', …)`.
* Tests: `Bench`, `RunningFixture`, `Fixtures.Dll(name, tfm)`, `TraceFacts` in `CaptureSupport.cs`.

## Run tests
```bash
export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH     # SDK 10 + runtime 8 (dotnet-install.sh)
dotnet test tools/ProfilerHost.Tests -c Release -m:1 -p:UseSharedCompilation=false
npm ci --ignore-scripts --no-audit --no-fund
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
npx vitest run tests/profiler tests/registries.golden.test.ts
node scripts/check-plugins.mjs && node scripts/check-case-collisions.mjs
```

## Known bugs and limits
See `STATE.md` ▸ Agent 02 ▸ Open problems.

## TODO for Agent 03, in order
1. Add `Analysis/` reading `trace.nettrace` with TraceEvent (start from `TraceLog` for stacks; **measure its memory** on a
   30 s `full` trace against the 400 MB budget — TraceLog writes an `.etlx`, put it in the session's `cache/`).
2. `analyze.start` / `analyze.progress`, then `query` for `cpu.hotspots`, `cpu.calltree`, `cpu.callers`, `cpu.flame`.
   Time is **wall-clock sample time** from timestamps; mark waits; count recursion once per sample.
3. Assert on fixtures: `CpuRatio` 75/25 ± 5, `Recursion` ≤ 100 %, `SleepWait` shown as waiting. `CpuRatio` runs one
   thread; the other managed threads are idle and must not distort the percentages of the busy one.
4. `symbols.resolve` (portable PDB via `System.Reflection.Metadata`; `file`/`line` null when missing or mismatched).
5. For Agent 04: decode `AllocationSampled` (event 303) by hand, see `CAPTURE.md`.
6. Still open from the plan: `env.check { target }` (use `TargetInspector`), arch/permission tests on real Windows.
7. When the IDE starts recording (Agent 07): pass `<appDataDir>/profiler` as `sessionsDir`, the hashed workspace key of
   `ARCHITECTURE.md` as `workspaceKey`, and map the existing profiler settings to `RecordingSettings`.
