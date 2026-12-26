using System.Text;
using System.Text.Json;
using ProfilerHost.Core;
using ProfilerHost.Core.Protocol;

// ProfilerHost serve        stdio protocol (docs/profiler/PROTOCOL.md)
// ProfilerHost --selftest   hello + env.check + listProcesses through the real server loop; exit code 0 = healthy
// ProfilerHost --version
// ProfilerHost collect | sessions list | analyze   (Cli.cs)
var command = args.Length > 0 ? args[0] : "";

switch (command)
{
    case "--version":
        Console.WriteLine($"ProfilerHost {ProtocolInfo.HostVersion} (protocol {ProtocolInfo.Version}, .NET {Environment.Version})");
        return 0;

    case "serve":
    {
        var stdin = Console.OpenStandardInput();
        var stdout = Console.OpenStandardOutput();
        var log = new HostLog(Console.Error);
        Console.SetOut(Console.Error); // a stray Console.Write must not corrupt the protocol
        log.Info($"ProfilerHost {ProtocolInfo.HostVersion} serving, pid {Environment.ProcessId}");
        var server = HostService.Create(stdin, stdout, log);
        using (var stop = new CancellationTokenSource())
        {
            var watchdog = Lifetime.WatchAsync(Lifetime.ParentPid(), Lifetime.IdleLimit(), server.IdleFor, stop, log);
            await server.RunAsync(stop.Token);
            await stop.CancelAsync();
            await watchdog;
        }
        return 0;
    }

    case "--selftest":
        return await SelfTestAsync();

    case "collect" or "sessions" or "analyze":
        return await Cli.RunAsync(args);

    default:
        Console.Error.WriteLine("Usage: ProfilerHost serve | --selftest | --version\n" + Cli.Usage);
        return 2;
}

static async Task<int> SelfTestAsync()
{
    var requests = new StringBuilder()
        .Append("""{"v":1,"id":1,"type":"hello","params":{"protocolMin":1,"protocolMax":1,"client":{"name":"selftest","version":"0"}}}""").Append('\n')
        .Append(JsonSerializer.Serialize(new { v = 1, id = 2, type = "env.check", @params = new { dataDir = Path.GetTempPath() } })).Append('\n')
        .Append("""{"v":1,"id":3,"type":"listProcesses"}""").Append('\n')
        .ToString();

    var replies = new Dictionary<long, JsonElement>();
    // Requests run concurrently and end-of-input cancels them, so they are sent one at a time.
    foreach (var request in requests.Split('\n', StringSplitOptions.RemoveEmptyEntries))
    {
        var input = new HoldOpenStream(Encoding.UTF8.GetBytes(request + "\n"));
        var output = new SignalStream(input.Release);
        await HostService.Create(input, output, new HostLog(Console.Error)).RunAsync().WaitAsync(TimeSpan.FromSeconds(30));
        var reply = JsonDocument.Parse(output.ToArray()).RootElement.Clone();
        Console.WriteLine(reply.GetRawText());
        replies[reply.GetProperty("id").GetInt64()] = reply;
    }

    var ok = replies.Count == 3 && replies.Values.All(r => r.GetProperty("ok").GetBoolean());
    // The host is itself a .NET process, so a working listProcesses must see it.
    ok = ok && replies[3].GetProperty("result").GetProperty("processes").EnumerateArray().Any(p => p.GetProperty("isHost").GetBoolean());
    Console.WriteLine(ok ? "selftest: OK" : "selftest: FAILED");
    return ok ? 0 : 1;
}

/// <summary>Input that yields its bytes and then stays open until the reply was written.</summary>
internal sealed class HoldOpenStream(byte[] data) : MemoryStream(data)
{
    private readonly TaskCompletionSource _done = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public void Release() => _done.TrySetResult();

    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        var n = base.Read(buffer.Span);
        if (n == 0) await _done.Task.WaitAsync(cancellationToken);
        return n;
    }
}

internal sealed class SignalStream(Action flushed) : MemoryStream
{
    public override Task FlushAsync(CancellationToken cancellationToken)
    {
        flushed();
        return Task.CompletedTask;
    }
}
