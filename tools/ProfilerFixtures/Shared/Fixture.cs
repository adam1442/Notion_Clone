using System.Diagnostics;
using System.IO;
using System.Text.Json;

/// <summary>
/// Common protocol of every fixture:
///   --selfcheck      print the ground truth and exit
///   --gate           after READY wait for a line on stdin before doing the work (so a profiler can attach first)
///   --hold &lt;s&gt;       after the work stay alive until a stdin line (not end-of-file) or s seconds
///   --out &lt;dir&gt;      where expected.json is written (default: the app folder)
/// stdout: `READY {json}` then `DONE {json}`.
/// </summary>
public static class Fixture
{
    public static int Run(string name, string[] args, object expected, Func<object?> work)
    {
        var truth = JsonSerializer.Serialize(new { fixture = name, expected });
        if (args.Contains("--selfcheck"))
        {
            Console.WriteLine(truth);
            return 0;
        }
        var dir = Value(args, "--out") ?? AppContext.BaseDirectory;
        try
        {
            Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir, $"{name}.expected.json"), truth);
        }
        catch (IOException) { /* two instances at once: the content is identical */ }
        Console.WriteLine("READY " + JsonSerializer.Serialize(new { fixture = name, pid = Environment.ProcessId }));
        Console.Out.Flush();
        if (args.Contains("--gate")) Console.ReadLine();

        var clock = Stopwatch.StartNew();
        var actual = work();
        Console.WriteLine("DONE " + JsonSerializer.Serialize(new { fixture = name, elapsedMs = clock.ElapsedMilliseconds, actual }));
        Console.Out.Flush();
        try { File.WriteAllText(Path.Combine(dir, $"{name}.actual.json"), JsonSerializer.Serialize(actual)); }
        catch (IOException) { /* two instances at once */ }

        if (int.TryParse(Value(args, "--hold"), out var seconds) && seconds > 0)
        {
            // A launched app has no input (end-of-file): that is not "stop holding".
            var line = Task.Run(() =>
            {
                if (Console.ReadLine() is null) Thread.Sleep(Timeout.Infinite);
            });
            line.Wait(TimeSpan.FromSeconds(seconds));
        }
        return 0;
    }

    public static string? Value(string[] args, string option)
    {
        var i = Array.IndexOf(args, option);
        return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
    }

    public static int Number(string[] args, string option, int fallback) =>
        int.TryParse(Value(args, option), out var n) ? n : fallback;
}
