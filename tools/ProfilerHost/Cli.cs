using System.Text.Json;
using ProfilerHost.Core;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;

/// <summary>
/// Headless commands for CI and debugging. stdout = JSON lines (the same events and session.json as the protocol).
/// collect  (--pid N | --launch app [-- args…]) [--profile cpu] [--seconds 10] [--method port|env] (--out dir | --data-dir dir)
/// sessions list (--out dir | --data-dir dir) [--workspace key]
/// analyze  --session id (--out dir | --data-dir dir) [--view cpu.hotspots] [--filter x] [--limit n] [--samples running]
/// </summary>
internal static class Cli
{
    public const string Usage =
        "  ProfilerHost collect (--pid N | --launch <exe|dll> [-- args]) [--profile quick|cpu|memory|startup|full]\n" +
        "                       [--seconds 30] [--max-file-mb 1024] [--method port|env] --out <dir> [--workspace cli]\n" +
        "  ProfilerHost sessions list --out <dir> [--workspace cli]\n" +
        "  ProfilerHost analyze --session <id> --out <dir> [--view cpu.hotspots] [--filter text] [--limit 30] [--samples running]";

    public static async Task<int> RunAsync(string[] args)
    {
        var separator = Array.IndexOf(args, "--");
        var appArgs = separator < 0 ? [] : args[(separator + 1)..];
        var options = separator < 0 ? args : args[..separator];
        string? Option(string name)
        {
            var i = Array.IndexOf(options, name);
            return i >= 0 && i + 1 < options.Length ? options[i + 1] : null;
        }
        int Number(string name, int fallback) => int.TryParse(Option(name), out var n) ? n : fallback;

        var dir = Option("--out") ?? (Option("--data-dir") is { } data ? Path.Combine(data, "profiler") : null);
        if (dir is null) return Fail("--out or --data-dir is required.\n" + Usage);
        dir = Path.GetFullPath(dir);
        var workspace = Option("--workspace") ?? "cli";

        try
        {
            if (args[0] == "sessions")
            {
                if (args.Length < 2 || args[1] != "list") return Fail(Usage);
                foreach (var s in SessionStore.List(dir, workspace, 0, 200).Sessions) Write(s);
                return 0;
            }

            if (args[0] == "analyze")
            {
                using var cpu = new CpuService(new HeavyWorkGate(), (name, data) => Task.CompletedTask, new HostLog(Console.Error));
                Write(await cpu.QueryAsync(new QueryParams
                {
                    View = Option("--view") ?? "cpu.hotspots", SessionId = Option("--session") ?? "", SessionsDir = dir, WorkspaceKey = workspace,
                    Filter = Option("--filter"), Limit = Number("--limit", 30), Samples = Option("--samples"),
                }, 0, CancellationToken.None));
                return 0;
            }

            var launch = Option("--launch");
            var parameters = new SessionStartParams
            {
                Mode = launch is null ? "attach" : "launch",
                Pid = launch is null ? Number("--pid", 0) : null,
                ExePath = launch is null ? null : Path.GetFullPath(launch),
                Args = appArgs,
                Cwd = Option("--cwd"),
                Method = Option("--method"),
                SessionsDir = dir,
                WorkspaceKey = workspace,
                Settings = RecordingSettings.Default with
                {
                    DurationSeconds = Number("--seconds", 30),
                    MaxFileMB = Number("--max-file-mb", 1024),
                    Profile = Option("--profile") ?? "quick",
                },
            };
            var log = new HostLog(Console.Error);
            await using var engine = new CaptureEngine((name, data) =>
            {
                Write(new { @event = name, data });
                return Task.CompletedTask;
            }, log);
            var recording = await engine.StartAsync(parameters, CancellationToken.None);
            // Ctrl+C stops and saves instead of losing the recording.
            Console.CancelKeyPress += (_, e) => { e.Cancel = true; recording.RequestStop(); };
            var session = await recording.Completion;
            Write(session);
            return session.State == "saved" ? 0 : 1;
        }
        catch (ProtocolException e)
        {
            Write(new { error = ErrorCatalog.Create(e.Code, e.Message) });
            return 1;
        }
    }

    private static void Write(object value) => Console.WriteLine(JsonSerializer.Serialize(value, Json.Options));

    private static int Fail(string message)
    {
        Console.Error.WriteLine(message);
        return 2;
    }
}
