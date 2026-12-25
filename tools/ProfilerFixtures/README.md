# Profiler fixtures (to be built by Agent 02 and later)

Small apps with **known answers**. No fixture exists yet. The catalogue and the accuracy criteria are in
[`docs/profiler/TESTING.md`](../../docs/profiler/TESTING.md).

| Project | TFM | Scenario | Expected answer |
|---|---|---|---|
| `CpuRatio` | net10.0 | `Heavy()` does 3× the work of `Light()` | share 75 % / 25 % (±5 points) |
| `SleepWait` | net10.0 | `Thread.Sleep` vs a busy loop | sleep is labelled *wait*, never CPU |
| `AllocCount` | net10.0 | keeps exactly 10 000 `Widget` instances | heap snapshot reports 10 000 |
| `EventLeak` | net10.0 | subscribers held by a static event | retention path: static → delegate → subscriber |
| `Exceptions` | net10.0 | throws a fixed number of exceptions | exact count per type |
| `LockContention` | net10.0 | two threads fight over one lock | contention reported on that call path |
| `GcPressure` | net10.0 | short-lived and large-object allocations | gen0 and LOH activity |
| `UiFreeze` | net10.0-windows (WPF) | `Thread.Sleep(500)` and `.Result` on the UI thread | freeze ≥ 500 ms with the culprit frame |
