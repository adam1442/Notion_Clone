using System.Runtime.CompilerServices;

namespace ProfilerPlayground.Scenarios;

public static class SyncOverAsync
{
    public static async Task RunAsync(bool fix)
    {
        for (var i = 0; i < 3; i++)
        {
            if (fix) await LoadCustomersAsync();   // FIX: await keeps the window responsive.
            else LoadCustomersBlocking();
            await Task.Delay(500);
        }
    }

    // PLANTED PROBLEM: GetResult() blocks the UI thread until the async work ends.
    [MethodImpl(MethodImplOptions.NoInlining)]
    private static void LoadCustomersBlocking() => LoadCustomersAsync().GetAwaiter().GetResult();

    // Stands for a slow database or web call. ConfigureAwait(false) avoids a real deadlock here.
    private static async Task LoadCustomersAsync() => await Task.Delay(1500).ConfigureAwait(false);
}
