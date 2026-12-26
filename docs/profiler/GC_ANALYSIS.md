# Runtime events: what the numbers mean

For people and for the in-app "Explain this" popovers (the **Short version** lines can be shown as they are).
Implementation: `tools/ProfilerHost.Core/Analysis/Events/`. Protocol: [PROTOCOL.md](PROTOCOL.md) ▸ Runtime views.
Freezes: [UI_FREEZE.md](UI_FREEZE.md).

## Garbage collection (`gc.events`)

### What is the GC?
**Short version:** .NET frees memory for you. From time to time it pauses your app, finds the objects nobody uses any
more, and reclaims their space.

### Generations: gen0, gen1, gen2
**Short version:** New objects start in gen0, which is cheap to clean. Objects that survive move to gen1 and then gen2.

* Many gen0 collections are normal: your app creates many short-lived objects.
* **What is a Gen2 GC?** A *full* collection: every managed object is examined. It is the most expensive kind. A few are
  normal; many of them usually mean long-lived objects keep piling up, large objects are created often, or somebody
  calls `GC.Collect()` (reason `Induced`).

### LOH and POH
**Short version:** Objects of 85 000 bytes or more go to the Large Object Heap. It is collected only with gen2, so
creating big arrays again and again is expensive.

The POH (pinned object heap) holds objects that must not move.

### Pause time and GC duration
**Short version:** *Pause* is how long your app stood still. **Why do pauses matter?** During a pause nothing runs: no
clicks, no animation. 50 ms is noticeable, 100 ms feels stuck.

* **Pause** = from the moment the runtime starts stopping the threads until they run again, summed over all the
  suspensions of that GC.
* **Duration** = GC start → GC end. A *background* GC works mostly while your app runs: it can last 100 ms and pause
  only a few. Never show duration as "the app was frozen".
* `type`: `blocking`, `background`, or `foreground` (a blocking GC that happens during a background one).
* The sample profiler also suspends the runtime (about once a millisecond). Those suspensions are **not** GC pauses
  and are not counted; suspend and restart are paired per thread.

### % time paused in GC
Sum of pauses ÷ length of the selected time. `gc.timeInGc` is the same per chart bucket. It is **not** the runtime
counter `time-in-gc`, which measures "share of time since the previous GC". On the `GcPressure` fixture our sum and
`GC.GetTotalPauseDuration()` differ by less than 6 % (4.2 ms / 4.0 ms); the test allows −25 % −10 ms … +35 % +10 ms because
the two are measured at slightly different points.

### Heap size, fragmentation, committed memory
* `sizeAfter` = gen0, gen1, gen2, LOH, POH after the GC (`GCHeapStats`). `sizeBefore` and `fragmentation` come from
  `GCPerHeapHistory`, summed over heaps; `null` when the runtime did not send it.
* **Fragmentation.** *Short version:* holes of free space between live objects.
* **Committed** memory (`committedBytes`, series `gcCommitted`) comes from the `gc-committed` counter (once a second),
  not from each GC.

## Allocations (`alloc.types`, `alloc.callsites`, `alloc.large`)

**Short version:** These numbers are **estimates from samples**: the runtime reports about one allocation in every
100 KB. Big consumers are accurate; small ones are rough or missing.

| Runtime | Source (`info.source`) | How a sample counts |
|---|---|---|
| .NET 10+ | `allocationSampled` (randomised) | probability p = 1 − (1 − 1/102400)^size; bytes += size / p, count += 1 / p |
| .NET 8/9 | `allocationTick` (every ≈ 100 KB) | bytes += `AllocationAmount`, count += amount / object size |

* Relative error is roughly 1/√samples: 600 samples ≈ ±4 %, 25 samples ≈ ±20 %, under 10 samples is only a hint.
* Measured on `AllocCount --churn 2000000` (truth 64.3 MB of `LeakItem`): .NET 10 +4.8 % to +5.6 %, .NET 8 −0.4 % to
  +0.4 %. `AllocationTick` is not randomised: a strictly periodic allocation pattern can bias it.
* This is what was **allocated**, not what is still **alive** (that needs a heap snapshot).
* `alloc.large` lists the large-object allocations that were *observed*, not all of them (100–120 of 200 on the fixture).

## Exceptions (`exceptions.group`, `exceptions.list`)

**Short version:** Every exception that was *thrown*, also the ones your code catches. Thousands per second slow an app.

* **First chance:** counted when thrown; we do not know whether it was caught. A rethrow counts again.
* Exact count (not sampled). At most 100 000 are kept in detail; `info.total` still counts all and `partial` is true.
* "Where": the first frame of **your** code; the line is the `throw` (or the call that threw) when a PDB is present.
* Messages are cut to 200 characters. They can contain user data: they stay in the local session folder.

## Lock contention (`locks.list`)

**Short version:** A thread wanted a `lock` that another thread was holding, and had to wait.

* A wait is recorded only when the runtime had to block the thread (a short spin that succeeds is not reported).
* Only `Monitor` / `lock` (and `System.Threading.Lock`); `SemaphoreSlim`, `Mutex` and others emit no contention events.
* `totalWaitMs` adds the waits of all threads, so it can exceed the length of the recording.
* **Who held the lock is usually not certain.** `ownerThreadId` is what the runtime reports at the start of the wait
  (`null` when it does not). We do not know what the owner was doing.

## Threads and thread pool (`threads.list`)

**Short version:** The thread pool is a team of worker threads. *Starvation* means all of them are stuck waiting, so new
work has to queue. The usual cause is `.Result` or `.Wait()` on async code.

* Thread **names are not available** (the runtime events carry none): threads have a role.
* Running / waiting / native percentages come from samples (see CPU_ANALYSIS.md).
* **Suspected** starvation: the pool raised its goal with reason `Starvation`, or with `CooperativeBlocking` to at least
  max(2 × processors, processors + 3). The processor count is that of the machine that analyses the trace.
* `threadpool-queue-length` is shown as a series; a counter once a second is too coarse to decide on its own.

## Startup and JIT (`startup.summary`)

**Short version:** .NET turns your code into machine code the first time a method runs (JIT). Precompiled code
(ReadyToRun) skips that step.

* Needs the `startup` or `full` profile and a **launch** (when attaching, startup already happened: values are `null`).
* `timeToMainMs`: from the start of the recording to `Main` being compiled. It does not include the time the operating
  system needed to create the process before the first event.
* JIT time: `MethodJittingStarted` → method loaded, summed over methods; parallel JIT is counted per thread.
* `precompiledMethods`: successful ReadyToRun lookups; `null` = not reported (never "0 %").
* Assembly load times come from `AssemblyLoadStart/Stop` (.NET 5+).

## Counters and timeline (`counters.*`, `timeline.*`)

* Counters are the runtime's `System.Runtime` EventCounters, about once a second. Names, display names and units are
  read from the trace. A short recording has few or no points. Private bytes are not among them (not shown).
* `timeline.series` shares one time grid (≤ 2 000 buckets). Level series carry the largest (`v`) and smallest (`min`)
  value of a bucket; rate series sum everything in the bucket, so bursts never disappear.
* `timeline.markers` merges more than 500 markers of one kind per time slice and keeps the longest (`count` says how many).
