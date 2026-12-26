# Kekenik Code 0.2.0

## What's new

### Kekenik Profiler (built-in plugin, *Tools ▸ Profiler*, `Ctrl+Alt+Shift+O`)
For .NET 6+ and WPF apps (.NET 8, 10 and 11 are covered by automated tests; 11 on a preview runtime).
* One button (`Alt+F5`) builds, launches and records; you can also attach to a running app.
* Plain-language findings (**Insights**): what is wrong, where, why it matters, how to fix it, and what is healthy.
* CPU (hot spots, call tree, flame graph, callers/callees), memory (snapshots, compare, retention paths, retained
  size, leak assistant), GC, exceptions, locks, thread pool, startup/JIT, UI freezes, master timeline, live counters.
* IDE integration: editor heat bars, CodeLens, Problems entries, status bar, "go to source".
* Onboarding: tour, tips, Learn drawer and the **Profiler Playground**, a WPF sample with deliberate problems.

## Requirements
* Windows 10 x64 (or newer) with the Microsoft Edge **WebView2** runtime.
* **.NET 8 runtime or newer** for the profiler component (`tools\profiler-host`, included in the ZIP).
* A .NET 6+ target app. Building projects needs the .NET SDK.

## How to update
*Settings ▸ Updates ▸ Check for updates*, or unzip the new ZIP and keep your `data` folder.

## Read this first: what has not been verified
The profiler is tested with fixture apps of known answers on Linux and Windows CI (including a real WPF app driven
through the profiler component). **Nobody has yet used it by hand on a Windows desktop or a 4 GB PC.** Layout,
light/dark colours, DPI scaling, UI responsiveness (long tasks) and attaching to real-world apps are unverified.
Use the *Profiler* sections of [WINDOWS_TEST_CHECKLIST.md](WINDOWS_TEST_CHECKLIST.md).

## Known limitations
* Times are **wall-clock sample time**, not CPU time. Allocation numbers are sampled estimates. Leak and freeze
  findings are **Suspected** (heuristics).
* Not supported: .NET Framework, .NET Core 3.x / .NET 5, x86 targets, native memory, WPF render timeline.
* After an analysis the profiler component can use 80–100 MB until it stops when idle (target was 60 MB).
* "Mark moment" bookmarks are not saved with the session. English only.

Full list: [profiler/KNOWN_LIMITATIONS.md](profiler/KNOWN_LIMITATIONS.md).
