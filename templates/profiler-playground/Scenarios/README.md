# Profiler Playground scenarios

Each button plants one problem. Press **Record** in the Kekenik Profiler, press **Run** in the app, then read the results.
Tick **Fix**, record again and compare. Command line: `ProfilerPlayground --auto <id> [--fix]`.

| id | Button | Expected finding | Where to look | How to check |
|---|---|---|---|---|
| `slow-report` | Slow report | `ui.blocked` | UI Freezes, CPU | recording |
| `leaky-window` | Leaky window | `leak.event-handler` | Memory | heap snapshot |
| `forgotten-timer` | Timer that never stops | `leak.dispatcher-timer` | Memory | heap snapshot |
| `allocation-storm` | Allocation storm | `alloc.high-rate` or `gc.loh-churn` | GC, Memory | recording |
| `exception-flow` | Exceptions as control flow | `exc.storm` | Events | recording |
| `sync-over-async` | Waiting on async code | `ui.sync-over-async` | UI Freezes | recording |
| `healthy` | Healthy baseline | none | Overview | recording |

Leaks only show in a **heap snapshot**: after running the scenario, open Memory and press **Take snapshot**.
Leak and UI findings are marked **Suspected**: the profiler infers them, it does not prove them.
