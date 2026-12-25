# Kekenik Profiler

An integrated profiler for .NET 10+ and WPF apps, made for beginners and for small PCs.

**Status: foundation only.** The window (Tools ▸ Profiler, `Ctrl+Alt+Shift+O`) currently checks whether this PC is
ready: the profiler component, the installed .NET runtime, free memory and free disk space. It cannot record or
analyse anything yet.

The work happens in a separate program (`tools/profiler-host/ProfilerHost.exe`) that runs only while you use the
profiler and stops after a few idle minutes. It needs the .NET 10 runtime or newer and a trusted workspace.
Nothing is sent over the network.

Specification and design: `docs/profiler/`.
