namespace PaintApp.Core.Perf;

/// <summary>Lesson 42: reasons not to trust the numbers, as data. A number measured under a debugger or in a Debug build is not a measurement of the product.</summary>
public static class PerfEnvironment
{
    public static IReadOnlyList<string> Warnings(MachineInfo machine, string? surfaceVariable = null)
    {
        var list = new List<string>();
        if (!machine.Optimized) list.Add("The code is a Debug build (the JIT optimiser is off). Run in Release: times are several times too high.");
        if (machine.DebuggerAttached) list.Add("A debugger is attached. Start without debugging (Ctrl+F5).");
        if (machine.Cores < 2) list.Add("Only one logical core: background work and the lab compete for it.");
        if (!string.IsNullOrEmpty(surfaceVariable)) list.Add($"PAINTAPP_SURFACE={surfaceVariable} is set; the lab builds its own surfaces and ignores it, but the app does not.");
        return list;
    }
}
