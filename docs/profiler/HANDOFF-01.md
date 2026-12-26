# Handoff 01 → Agent 02 (Host capture engine)

Branch from `agent/profiler-01-foundation`. Read `SPEC`, `ARCHITECTURE`, `PROTOCOL`, `DATA_MODEL`, `TESTING`, `STATE`.

## Summary
Contracts and skeletons are in place. The host answers `hello`, `env.check`, `listProcesses`, `host.log`, `cancel`,
`shutdown`; the IDE has a placeholder window showing host status and checks. **Nothing records or analyses yet.**

## File map
```
docs/profiler/*
tools/ProfilerHost/{Program.cs,ProfilerHost.csproj}
tools/ProfilerHost.Core/{HostService,HostLog,EnvCheck,Processes}.cs, Protocol/{Messages,Errors,LineReader,ProtocolServer}.cs
tools/ProfilerHost.Tests/{ServerTests,GoldenTests,EndToEndTests}.cs, golden/*.json
tools/ProfilerFixtures/README.md
src/plugins/builtin/profiler/
src/features/profiler/{register,settings,strings,targets}.ts, host/, store/, views/
tests/profiler/{protocolGolden,client,panel}.test.ts
```
Changed: `builtin/catalog.ts`, `shell/registrationOrder.ts`, `performance/{targets.ts,PerfPanel.tsx}`, golden
registries, `WINDOWS_TEST_CHECKLIST.md`, three workflows.

## APIs others rely on
* C#: `HostService.Create(input, output, log)`; `server.Register(type, (params, ct) => Task<object>)`;
  `server.EmitAsync(event, data)`; throw `ProtocolException(code, message)`; `ErrorCatalog.Create`.
* TS: `profilerHost.request(type, params, {timeoutMs, signal})`, `.on(event, cb)` (`live.sample` is latest-wins),
  `.hold()` (keep the host alive while recording), `.setVisible()`, `.envCheck()`, `.restart()`, `.stop()`;
  `useProfilerHost(selector)`; `useRunTargets()`, `useManualPid`, `pickAppProcess(procs)`.

## Adding a message type (checklist)
1. DTOs in `Messages.cs`; handler in `HostService`; add to `ProtocolInfo.Capabilities`, remove from `Planned`.
2. Types in `protocol.ts` (`Requests`, `PROTOCOL_KEYS`).
3. Golden request + response; mapping in `GoldenTests.cs`; capability list in `hello.response.json`.
4. Update `PROTOCOL.md`.

## Run tests
See `TESTING.md` ▸ Commands. CI: `export GITHUB_TOKEN=…; node scripts/gh-ci.mjs runs`.

## Known limits
See `STATE.md` ▸ Open problems and Unverified.

## TODO for Agent 02, in order
1. Fixtures `CpuRatio`, `SleepWait`, `AllocCount`, `Exceptions`, `GcPressure` (`net10.0`), printing `ready <pid>`.
   Decide how CI builds them (the `tools/**` filter already triggers).
2. `Capture/`: `session.start {attach}` with `StartEventPipeSessionAsync` (64 MB buffer), stream to `trace.nettrace`,
   `session.stop`, duration/size caps, target-exit handling, `session.state` events. Add the heavy-work gate (`E_BUSY`).
3. `Store/`: `session.json` (atomic writes), list/open/delete, quota. Check RAM/disk with `EnvCheck` before starting.
4. Lost events: pin TraceEvent (record it in `ARCHITECTURE.md`) or read them at stop; never omit `lostEvents`.
5. `live.subscribe` + `live.sample` (≤ 1/s).
6. Attach checks: runtime version and arch (`E_UNSUPPORTED_RUNTIME`, `E_ARCH_MISMATCH`), fill `runtimeVersion`.
7. `launch` + startup suspend: prototype `DiagnosticsClientConnector.FromDiagnosticPort` first; `ReversedDiagnosticsServer`
   is internal. Fall back to the `DOTNET_EnableEventPipe*` variables if it fails.
8. Measure peak working set for a 30 s recording (budget 250 MB) and put the number in `STATE.md`.
