# Kekenik Profiler (0.2.0)

Press one button and find out why your .NET or WPF app is slow, freezes or uses too much memory. Findings are written
in plain language, point at the line of code, say why it matters and how to fix it, and also tell you what is healthy.

- **Recordings:** CPU hot spots, call tree and flame graph, garbage collections, allocations, exceptions, lock
  contention, thread pool, start-up and UI freezes.
- **Heap snapshots:** types, differences between snapshots, why an object is still alive, retained size, suspected leaks.
- **In the editor:** heat bars, CodeLens, Problems entries and a Run-window button.
- **Small PCs:** low-memory mode turns on by itself; the profiler process only runs while you use it.

Open it with Tools ▸ Profiler (`Ctrl+Alt+Shift+O`). Apps must target .NET 6 or newer (.NET Framework is not supported),
the folder must be trusted, and the .NET 8 runtime or newer must be installed. Data stays on this PC: there is no
telemetry and nothing is uploaded. Heap snapshots can contain passwords and personal data, so think before sharing them.

User guide: `docs/profiler/USER_GUIDE.md`. Problems: `docs/profiler/TROUBLESHOOTING.md`.
