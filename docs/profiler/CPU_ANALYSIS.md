# CPU analysis: what the numbers mean

For people and for the in-app "Explain this" popovers (the **Short version** lines are written to be shown as they are).
Implementation: `tools/ProfilerHost.Core/Analysis/`. Protocol: [PROTOCOL.md](PROTOCOL.md).

## Sample
**Short version:** About every millisecond the profiler takes a photo of what each thread is doing. A method that shows
up in many photos took a lot of time.

The .NET runtime's sample profiler records the call stack of every managed thread at a regular interval. The interval is
not guaranteed (we saw medians of 1.0–1.4 ms on Linux), so durations come from **timestamps**: a sample stands for the
time since the previous sample of the same thread. The first sample of a thread, and one that follows a hole longer than
max(10 × median, 50 ms), stands for one median interval.

## Wall-clock time and "running only"
**Short version:** "All samples" counts waiting too: a sleeping method looks busy. "Running only" keeps the moments when
your code was actually executing.

Every time value is **wall-clock sample time**, never measured CPU time. Each sample is one of:

| Kind | Rule | Meaning |
|---|---|---|
| Running | the runtime says the thread is in managed code | executing |
| Waiting | outside managed code, and one of the top 4 frames is a known blocking method (`WaitClassifier.cs`) | sleep, lock, `.Wait()`, I/O |
| Native | outside managed code, not in the table | **cannot tell**: native work (P/Invoke) or a wait |

* `samples: "all"` = every kind. `samples: "running"` = Running only. It is a **CPU-like estimate**, not CPU usage: it
  ignores time when the operating system did not schedule the thread, and it leaves out CPU work done in native code
  (those samples are Native; `nativeSamples` shows how many).
* On .NET 8 a contended `lock` has no framework frame, so it shows as **Native** inside your method. .NET 10 shows
  `Monitor.Enter_Slowpath` and it is Waiting.
* A blocked thread that is still spinning is reported as running, because it is using the processor.

## Idle threads
**Short version:** The runtime keeps helper threads that do nothing most of the time. We hide them.

A stack is idle when it contains **no user code** and it is a parked thread-pool worker, the pool's gate or wait thread,
the timer thread, the I/O poller or the finalizer. The thread that the runtime creates to publish counters for our
recording (`CounterGroup.PollForValues`) is always hidden. `includeIdle: true` shows them; `summary.idleSamplesHidden`
says how many were left out. A user thread blocked in your own code is **not** idle.

## Self time and total time
**Short version:** *Self* is time spent in the method's own lines. *Total* also includes everything it called.

* Exclusive (self): samples where the method is on top of the stack.
* Inclusive (total): samples where the method is anywhere on the stack.
* **Recursion:** a sample counts once per method, so no method exceeds 100 %.
* Percentages are of the samples that pass the current filter (time range, threads, sample kind, idle). With one thread
  selected they are percentages of that thread. With several busy threads they are shares of the summed thread time.

## No call counts
**Short version:** The profiler cannot tell how many times a method ran, only how long it was seen running.

Ten thousand short calls and one long call can look the same. Call counts need instrumentation, which is out of scope.

## Inlining, optimisation and Debug builds
**Short version:** The compiler sometimes merges a small method into its caller. It then disappears from the profile and
its time is added to the caller.

Frames can be missing for inlined methods and tail calls. Debug builds inline almost nothing, but their timings are not
those of the app you ship: show the Debug warning from `session.target.configuration`.

## Deep stacks
**Short version:** Very deep call chains are cut off. The missing top is shown as "Deeper callers not recorded".

EventPipe records at most 100 frames and drops the **outermost** callers. Such stacks hang under the synthetic root
`[Deeper callers not recorded]`; `summary.truncatedStacks` counts their samples.

## Lost events and holes
**Short version:** If the computer could not keep up, some samples are missing and the numbers are less exact.

`lostEvents` is the runtime's total; it does not say when. `summary.gaps` lists stretches with no sample from any thread
(longer than max(10 × median, 100 ms)): a **suspected** place where data is missing, or a pause of the whole process.
`partial` is true when events were lost, the 8-million-sample cap was hit, or the recording was cut off.

## Threads
The runtime gives no thread names here, so threads have a **role**: UI thread, Main thread, Thread pool worker, Thread.
**UI thread (suspected):** confidence `high` when the stacks contain the WPF dispatcher loop or `Application.Run`,
`medium` for a main thread with window-procedure or dispatcher-operation frames.

## Source lines
**Short version:** To jump to your code the profiler needs the `.pdb` file that the build creates.

* Method → file and line range: portable or embedded PDB next to the assembly (or in `outputDirs`). The line returned is
  the first line of the method body.
* If the assembly was rebuilt after the recording, no location is given (the PDB id no longer matches).
* `#line` directives are honoured (the PDB stores the mapped location). `.g.cs`, `.designer.cs` and `obj/` files are
  flagged `isGenerated`.
* Windows PDBs are not supported: set `<DebugType>portable</DebugType>`.
* **Line level** (`cpu.lines`): self time by line, from the runtime's IL-to-native maps (already part of every recording
  profile). Only JIT-compiled code has them: ReadyToRun code does not. In optimised code a line is approximate.

## Method names
State machines, lambdas and local functions are renamed (`<Load>d__3.MoveNext` → `Load (async)`); `rawName` keeps the
original. "(async)" is recognised from the async method builder in the stack; otherwise "(iterator)".

## User code
Without `userModules` everything outside the .NET and WPF assemblies counts as user code, **including NuGet packages**.
The IDE should pass the assembly names of the solution's projects.
