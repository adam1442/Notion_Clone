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

## Fixtures (Agent 02 and later, `tools/ProfilerFixtures/`, `net10.0`; also run on net11.0 when installed)
Each fixture prints `ready <pid>` to stdout, runs its scenario until stdin closes or a time limit, and documents its
expected numbers in code.

| Fixture | Scenario | Accuracy criterion |
|---|---|---|
| `CpuRatio` | `Heavy()` = 3 × `Light()` on one thread | 75 % / 25 % of their samples, **±5 percentage points** |
| `Recursion` | recursive method | inclusive ≤ 100 %, no double counting |
| `SleepWait` | `Thread.Sleep` + busy loop | sleeping frames **labelled wait, not CPU** |
| `AllocCount` | keeps exactly 10 000 `Widget`s | snapshot reports **exactly 10 000** |
| `EventLeak` | static event holds subscribers | **correct root path**: static field → delegate → subscriber |
| `TimerLeak` (WPF) | running `DispatcherTimer` | path names the timer; finding "Suspected" |
| `Exceptions` | 500 × one type, 20 × another | exact counts |
| `LockContention` | two threads, one lock | contention attributed to the method |
| `GcPressure` | short-lived + LOH allocations | gen0 and LOH activity reported |
| `ThreadPoolStarvation` | blocking `.Result` in pool work | starvation suspected |
| `SlowStartup` | 1 s sleep in a static constructor | visible in the startup recording |
| `UiFreeze` (WPF, `net10.0-windows`) | `Thread.Sleep(500)`, `.Result` | freeze ≥ 500 ms − resolution, culprit named |

Also test: target exits mid-recording, lost events surfaced (tiny buffer), limits stop the recording, Persian and long
paths, x86 target with x64 host (`E_ARCH_MISMATCH`), .NET 8 target (`E_UNSUPPORTED_RUNTIME`).

Never write "verified" without saying how: `✅ verified (how)` / `⏭ unverified on Windows/WPF`.
