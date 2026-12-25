using System.Runtime.CompilerServices;

// Startup recording must see the loader and JIT events of Main and of this first method.
return Fixture.Run("Startup", args, new { jittedMethod = "Boot.FirstMethod", busyMs = 300 }, () => new { value = Boot.FirstMethod() });

internal static class Boot
{
    [MethodImpl(MethodImplOptions.NoInlining)]
    public static int FirstMethod()
    {
        var clock = System.Diagnostics.Stopwatch.StartNew();
        var n = 0;
        while (clock.ElapsedMilliseconds < 300) n++;
        return n > 0 ? 1 : 0;
    }
}
