# Kekenik Profiler — known limitations

**Method**
* Sampling, not instrumentation: there are no call counts, and very short methods can be missed or look bigger or smaller.
* Times are **wall-clock sample time** (running *or* waiting threads), not CPU time. The waiting/native split is a rule table.
* The JIT inlines methods; an inlined method's time appears in its caller. Results are per method, not per line.
* A running thread is sampled where the runtime can stop it (safepoint bias). Part of a tight loop's time can show as the
  calling method's own time instead of the method it calls; on .NET 11 this was up to 40 % in one CI test run.
* Allocation numbers are **sampled estimates** (exact per-object tracking is not used).
* UI freezes are inferred from samples (WPF's own ETW events are not available through EventPipe). Resolution = sample spacing.
* Leak and UI findings are heuristics: **Suspected**. Thresholds were chosen by judgement, not tuned on large real apps.
* A heap snapshot pauses the app and may be partial for very large heaps (it says so). ClrMD stack roots of a live process
  are not reliable.

**Not supported**
* .NET Framework, .NET Core 3.x / .NET 5.
* Native (unmanaged) memory and native stacks; "native gap" is only a difference of two numbers.
* WPF render/layout timeline.
* x86 targets (no x86 host is shipped), attaching to elevated apps from a normal IDE.
* Remote machines, containers.

**Product**
* Nothing has been checked by a person on a real Windows desktop or a 4 GB PC yet (see [STATE.md](STATE.md)).
* There is no automatic stop when recording overhead saturates the app's CPU. Measured slow-down of a CPU-bound fixture on
  a 2-CPU Linux sandbox: `cpu` 10 %, `full` 12 %, `memory` within noise.
* The `.NET 11` support rests on a preview CI leg that may fail; check its summary.
* Killing the host in the first seconds of a **Startup** recording can leave the app suspended.
* Idle host memory after an analysis stays around 80–100 MB until the idle stop (budget 60 MB is met only before the first
  analysis).
* Findings of earlier IDE runs do not know which assemblies are yours; "Ignore" hides a whole rule.
* "Mark moment" bookmarks appear on the live chart and during recording, but are not saved with the session.
* In the Memory page, "go to code" for a type or field is a text search in `.cs` files (the first declaration wins).
* UI responsiveness (no task over 50 ms) has not been measured in a real WebView.
* The app is built as one inlined HTML file, so the profiler's interface code is loaded with the app, not only when its
  window opens. No profiler process runs and no profiler work is done until you use it.
* English only.
