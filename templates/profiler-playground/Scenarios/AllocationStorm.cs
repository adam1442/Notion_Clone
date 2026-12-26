using System.Buffers;
using System.Diagnostics;
using System.Text;

namespace ProfilerPlayground.Scenarios;

public static class AllocationStorm
{
    public static Task RunAsync(bool fix) => Task.Run(async () =>
    {
        var watch = Stopwatch.StartNew();
        while (watch.Elapsed < TimeSpan.FromSeconds(8))
        {
            if (fix) ExportWell();
            else ExportWastefully();
            await Task.Delay(30);
        }
    });

    private static int ExportWastefully()
    {
        // PLANTED PROBLEM: string += in a loop copies the whole text every time.
        var csv = "";
        for (var i = 0; i < 2000; i++) csv += i + ";";

        // PLANTED PROBLEM: new large arrays (85 KB or more) go to the Large Object Heap.
        var length = csv.Length;
        for (var i = 0; i < 50; i++) length += new byte[100_000].Length;
        return length;
    }

    private static int ExportWell()
    {
        var csv = new StringBuilder();                          // FIX: one growing buffer.
        for (var i = 0; i < 2000; i++) csv.Append(i).Append(';');
        var buffer = ArrayPool<byte>.Shared.Rent(100_000);      // FIX: reuse large arrays.
        ArrayPool<byte>.Shared.Return(buffer);
        return csv.Length;
    }
}
