# Insight rules (Agent 10)

A Finding is shown only when its **evidence** exists. Thresholds are **starting values, not yet calibrated**: Agent 10
tunes them against fixtures and keeps them as named constants. Severity: P problem, W warning, I info, H healthy.
`S` = confidence "suspected". No finding is produced from a recording shorter than 5 s or with > 5 % lost events
(show `data.lost` instead). Percentages of time are shares of wall-clock samples.

| id | Trigger (threshold) | Evidence | Sev | What → Why → Fix |
|---|---|---|---|---|
| `alloc.high-rate` | allocation > 100 MB/s for > 2 s | counter series, top alloc types | W | Creating lots of objects → more GC pauses → reuse objects, avoid LINQ/`string` concat in loops |
| `gc.frequent-gen2` | > 1 gen2 per 10 s | GC events | P | Full collections happen often → long pauses → keep long-lived data stable, pool large buffers |
| `gc.loh-churn` | LOH allocations > 20 MB/s or LOH grows and shrinks repeatedly | GC events, alloc types | W | Many big (≥ 85 KB) objects → expensive to clean, fragment memory → `ArrayPool<T>` |
| `gc.long-pause` | any pause > 100 ms | GC event | P | One GC stopped the app for N ms → visible stutter → reduce allocations / live data |
| `gc.time-share` | total pause > 10 % of duration | GC events | P | N % of time in GC → the app is not running then → see allocation hot spots |
| `gc.explicit` | `GC.Collect` induced > 2 times | GC reason | W | Code forces collections → pauses → remove `GC.Collect()` |
| `mem.monotonic-growth` | GC heap after gen2 rises ≥ 3 times, +20 % | GC events or 2 snapshots | P,S | Memory only grows → possible leak → take two snapshots and compare |
| `mem.native-gap` | working set > 3 × GC heap and > 300 MB | counters | I | Much memory is outside .NET objects → cannot be analyzed here → check images, native libraries, `IDisposable` |
| `mem.large-type` | one user type > 30 % of reachable bytes | snapshot | I | One type dominates → biggest saving is there → load less, virtualize |
| `mem.duplicate-strings` | duplicate strings > 10 MB | snapshot (counts only, no contents) | I | Same text stored many times → wasted memory → cache/intern |
| `ui.blocked` | UI thread busy > 100 ms (P if > 500 ms) | ui.freezes with culprit frame | P,S | The window could not respond → users see a freeze → move work off the UI thread (`await Task.Run`) |
| `ui.sync-over-async` | UI stack contains `Task.Wait`, `.Result`, `GetAwaiter().GetResult` | culprit frame | P,S | UI waits for async work → freeze or deadlock → `await` it |
| `ui.sleep` | `Thread.Sleep` on the UI thread | culprit frame | P | UI thread sleeps → freeze → `await Task.Delay` |
| `ui.sync-io` | file/network/database sync call on UI thread > 50 ms | stack | W,S | Slow I/O on the UI thread → freezes on slow disks → use `…Async` APIs |
| `ui.layout-heavy` | UI freeze mostly in WPF layout/measure frames | stacks | W,S | Too much UI to lay out → sluggish window → enable virtualization, simplify templates |
| `exc.storm` | > 50 exceptions/s for 2 s | exception events | P | Thousands of exceptions → very slow → check before (`TryParse`, `File.Exists`) |
| `exc.repeated-site` | ≥ 100 from one site | exception groups | W | Same error again and again → hidden bug + cost → fix the cause |
| `lock.contention` | total lock wait > 5 % of duration | contention events | W | Threads queue for a lock → no parallel progress → shorten the locked block |
| `pool.starvation` | thread-pool queue > 0 and thread count rising for > 5 s while pool threads wait | counters + stacks | P,S | Pool threads are blocked → everything waits → remove `.Result/.Wait()` |
| `cpu.hot-spot` | one user method self > 30 % (not waiting) | cpu.hotspots | W | Most busy time is here → best place to optimise → show method, suggest algorithm/caching |
| `cpu.busy-idle` | CPU % > 25 % of one core while no UI/app activity for 5 s | counters, stacks | W,S | Busy while idle → drains battery, slows PC → look for polling loops and short timers |
| `wait.mostly` | > 80 % of the main thread samples waiting | call tree | I | The app mostly waits → faster CPU will not help → look at I/O and locks |
| `build.debug` | target built without optimisation | env target info | I | Debug build → slower than real → profile Release |
| `gc.server-on-desktop` | Server GC on a WPF/desktop app | runtime config / GC events | W | Server GC uses much more memory → bad on 4 GB → `ServerGarbageCollector=false` |
| `start.slow` | first window > 3 s | startup recording | W | Slow start → first impression → defer work until after the window shows |
| `start.jit` | JIT time > 25 % of startup | JIT events | I | Time spent compiling → slower start → `ReadyToRun`, `TieredCompilation` |
| `leak.event-handler` | instances retained via a delegate field of a longer-lived object | retention path | P,S | An event still holds the object → never freed → unsubscribe (`-=`) or weak events |
| `leak.dispatcher-timer` | object retained by a running `DispatcherTimer` | retention path | P,S | A timer keeps it alive → call `Stop()` and remove `Tick` |
| `leak.static` | growing collection reachable from a static field | path + diff | W,S | A static list keeps everything → limit or clear it |
| `leak.window` | closed `Window` still reachable | snapshot + path | P,S | Closed window stays in memory → each open adds more → fix the reference shown |
| `data.lost` | lost events > 0 | session | W | Some data was lost → numbers may be wrong → record shorter, raise the buffer |
| `healthy.gc` | GC pause share < 3 % and no pause > 50 ms | GC events | H | Garbage collection is fine |
| `healthy.ui` | no UI block > 100 ms (needs an identified UI thread) | ui analysis | H | The window stayed responsive |
| `healthy.memory` | heap stable ± 10 % after gen2 | GC events | H | Memory is stable |
| `healthy.exceptions` | < 1 exception/s | events | H | No exception problems |
| `healthy.locks` | lock wait < 1 % | events | H | No lock problems |

## Message template
`title` (≤ 60 chars, contains the number) · `what` one sentence with measured values and the method · `why` one sentence ·
`fix` one or two steps, with a short code idea · `evidence[]` label/value pairs · `method` → "Go to code" ·
`view` + `range` → "Show evidence". "Suspected" findings say "Suspected:" first and what would confirm them.

## Sources for "Learn more" (verify the links when implementing)
* GC: https://learn.microsoft.com/dotnet/standard/garbage-collection/
* LOH: https://learn.microsoft.com/dotnet/standard/garbage-collection/large-object-heap
* Async guidance: https://learn.microsoft.com/dotnet/csharp/asynchronous-programming/
* WPF threading: https://learn.microsoft.com/dotnet/desktop/wpf/advanced/threading-model
* WPF performance: https://learn.microsoft.com/dotnet/desktop/wpf/advanced/optimizing-performance-controls
* Weak events: https://learn.microsoft.com/dotnet/desktop/wpf/events/weak-event-patterns
* Thread-pool starvation: https://learn.microsoft.com/dotnet/core/diagnostics/debug-threadpool-starvation
* Exceptions performance: https://learn.microsoft.com/dotnet/standard/exceptions/best-practices-for-exceptions

## Health score (suggestion)
100 − 20 per problem − 8 per warning, floor 0; "suspected" counts half. Show the formula in a tooltip; it is a
heuristic, not a measurement.
