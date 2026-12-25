# Profiler testing

## Commands
```bash
npm ci --ignore-scripts --no-audit --no-fund
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
npx vitest run tests/profiler src/features/profiler tests/registries.golden.test.ts
node scripts/check-plugins.mjs && node scripts/check-case-collisions.mjs && npm run lint:workflows
# .NET SDK 10+ (curl -sSL https://dot.net/v1/dotnet-install.sh | bash -s -- --channel 10.0)
dotnet test tools/ProfilerHost.Tests -c Release -m:1 -p:UseSharedCompilation=false
dotnet run --project tools/ProfilerHost -c Release -- --selftest
```
CI: linux job = `verify:ci` + ProfilerHost xUnit; windows job = host build, `--selftest`, xUnit.

## Layers
| Layer | Where |
|---|---|
| Protocol loop over in-memory pipes | `ServerTests.cs` |
| Real process over stdio | `EndToEndTests.cs` |
| C# ⇄ TS contract | `golden/*.json` + `GoldenTests.cs` + `tests/profiler/protocolGolden.test.ts` |
| Client: correlation, timeout, cancel, crash, malformed, back-pressure, idle | `tests/profiler/client.test.ts` |
| Panel render (jsdom) and row logic | `tests/profiler/panel.test.ts` (`tests/**` must be `.ts`, not `.tsx`) |

Adding a golden file: add the request/response pair, the DTO mapping in `GoldenTests.cs` and the key list in
`PROTOCOL_KEYS`. Changing registrations (actions, settings, windows) needs a deliberate update of
`tests/golden/registries.main.json`.

## Capture tests and fixtures
```bash
dotnet test tools/ProfilerHost.Tests -c Release            # builds the fixtures too; ~70 s incl. one 30 s recording
dotnet test tools/ProfilerHost.Tests -c Release --logger "console;verbosity=detailed"   # prints peak memory
tools/ProfilerFixtures/build.sh                            # fixtures only (build.ps1 on Windows, incl. WPF)
```
.NET 8 runtime optional (its test is skipped without it). WPF tests are skipped outside Windows.

Every fixture accepts `--selfcheck` (ground truth as JSON), `--gate` (wait for a stdin line before the work),
`--hold <s>`, `--out <dir>`; it prints `READY {json}` and `DONE {json}` and writes `<name>.expected.json`.
Targets: `net8.0;net10.0`; WPF ones `net10.0-windows`.

| Fixture | Known answer (for analysis agents) | Checked today (capture only) |
|---|---|---|
| `CpuRatio` | `HotA` : `HotB` = 3 : 1 iterations → 75 / 25 % **±5 points** | samples, both names in rundown |
| `SleepWait` | sleep, delay and lock wait, 1.5 s each; waiting, ≤ 10 % CPU | recorded |
| `AllocCount` | keeps exactly 10 000 `LeakItem` + `byte[64]` each, 1 000 strings | allocation events exist |
| `GcPressure` | 5 forced gen2, 200 × 100 000-byte LOH arrays, 2 M small objects | ≥ 5 GC starts; size cap |
| `Exceptions` | 300 = 150 InvalidOperation + 100 Argument + 50 Format, from `Thrower.Throw` | **exactly 300** events |
| `Contention` | 4 threads × 25 acquisitions × 10 ms, `Locker.Fight` | contention events exist |
| `ThreadPoolStarve` | 4 × CPUs blocked work items, `Starver.Block` | recorded |
| `StaticEventLeak` | 500 `Subscriber`s held by `Publisher.Changed` (suspected) | recorded |
| `StaticEventLeakWpf` | 20 closed `LeakyWindow`s held by `Theme.Changed` | recorded (Windows) |
| `UiFreeze` (WPF) | `Handlers.OnClickBlocking` ~800 ms; `--healthy` none | recorded (Windows) |
| `Recursion` | 200 frames of `Recurse.Down`; inclusive ≤ 100 % | recorded |
| `Startup` | `Boot.FirstMethod` (~300 ms) | JIT events of `<Main>$` and `FirstMethod`, loader events |

Still to add with their analysis: tiny-buffer lost events, `DispatcherTimer` leak, x86 target, long paths.

Never write "verified" without saying how: `✅ verified (how)` / `⏭ unverified on Windows/WPF`.
