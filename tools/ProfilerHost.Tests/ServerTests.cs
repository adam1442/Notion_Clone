using System.IO.Pipelines;
using System.Text;
using System.Text.Json;
using ProfilerHost.Core;
using ProfilerHost.Core.Protocol;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>Drives the server loop over in-memory pipes.</summary>
internal sealed class Harness : IAsyncDisposable
{
    private readonly Pipe _in = new();
    private readonly Pipe _out = new();
    private readonly LineReader _replies;
    public ProtocolServer Server { get; }
    public Task Run { get; private set; } = Task.CompletedTask;

    public Harness(Action<ProtocolServer>? configure = null)
    {
        Server = HostService.Create(_in.Reader.AsStream(), _out.Writer.AsStream(), new HostLog());
        configure?.Invoke(Server);
        _replies = new LineReader(_out.Reader.AsStream(), 4 * 1024 * 1024);
        Run = Task.Run(() => Server.RunAsync());
    }

    public async Task SendRaw(string line) => await _in.Writer.WriteAsync(Encoding.UTF8.GetBytes(line + "\n"));
    public Task Send(long id, string type, object? parameters = null) =>
        SendRaw(JsonSerializer.Serialize(new { v = 1, id, type, @params = parameters }));

    public async Task<JsonElement> Read()
    {
        var (status, line) = await _replies.ReadAsync().WaitAsync(TimeSpan.FromSeconds(20));
        Assert.Equal(LineStatus.Line, status);
        return JsonDocument.Parse(line).RootElement.Clone();
    }

    public async Task CloseInput() => await _in.Writer.CompleteAsync();

    public async ValueTask DisposeAsync()
    {
        await CloseInput();
        await Run.WaitAsync(TimeSpan.FromSeconds(10));
    }
}

public class ServerTests
{
    private static string Code(JsonElement reply) => reply.GetProperty("error").GetProperty("code").GetString()!;
    private static object Hello(int min = 1, int max = 1) => new { protocolMin = min, protocolMax = max, client = new { name = "test", version = "1" } };

    [Fact]
    public async Task Hello_reports_version_and_capabilities()
    {
        await using var h = new Harness();
        await h.Send(1, "hello", Hello(1, 7));
        var r = (await h.Read()).GetProperty("result");
        Assert.Equal(1, r.GetProperty("protocolVersion").GetInt32());
        Assert.Equal(Environment.ProcessId, r.GetProperty("pid").GetInt32());
        Assert.Contains("env.check", r.GetProperty("capabilities").EnumerateArray().Select(e => e.GetString()));
    }

    [Theory]
    [InlineData("not json")]
    [InlineData("[1,2]")]
    [InlineData("{\"v\":1,\"type\":\"hello\"}")]
    [InlineData("{\"v\":1,\"id\":\"x\",\"type\":\"hello\"}")]
    public async Task Malformed_lines_get_an_error_and_the_loop_continues(string line)
    {
        await using var h = new Harness();
        await h.SendRaw(line);
        Assert.Equal("E_BAD_REQUEST", Code(await h.Read()));
        await h.Send(2, "hello", Hello());
        Assert.True((await h.Read()).GetProperty("ok").GetBoolean());
    }

    [Fact]
    public async Task Oversized_line_is_rejected_and_the_next_one_works()
    {
        await using var h = new Harness();
        var reply = h.Read();
        await h.SendRaw(new string('x', ProtocolInfo.MaxLineBytes + 10));
        Assert.Equal("E_TOO_LARGE", Code(await reply));
        await h.Send(2, "hello", Hello());
        Assert.True((await h.Read()).GetProperty("ok").GetBoolean());
    }

    [Theory]
    [InlineData("nope", "E_UNKNOWN_TYPE")]
    [InlineData("analyze.cancel", "E_NOT_IMPLEMENTED")]
    [InlineData("hello", "E_BAD_REQUEST")] // no params
    public async Task Error_codes(string type, string expected)
    {
        await using var h = new Harness();
        await h.Send(5, type);
        var r = await h.Read();
        Assert.Equal(expected, Code(r));
        Assert.Equal(5, r.GetProperty("id").GetInt64());
        Assert.NotEmpty(r.GetProperty("error").GetProperty("hint").GetString()!);
    }

    [Fact]
    public async Task Version_mismatch_is_reported()
    {
        await using var h = new Harness();
        await h.Send(1, "hello", Hello(2, 3));
        Assert.Equal("E_PROTOCOL_VERSION", Code(await h.Read()));
        await h.SendRaw("{\"v\":9,\"id\":2,\"type\":\"hello\"}");
        Assert.Equal("E_PROTOCOL_VERSION", Code(await h.Read()));
    }

    [Fact]
    public async Task Cancel_stops_a_running_request()
    {
        await using var h = new Harness(s => s.Register("slow", async (_, ct) =>
        {
            await Task.Delay(Timeout.Infinite, ct);
            return new EmptyResult();
        }));
        await h.Send(1, "slow");
        await h.Send(2, "cancel", new { targetId = 1 });
        var replies = new[] { await h.Read(), await h.Read() }.ToDictionary(r => r.GetProperty("id").GetInt64());
        Assert.True(replies[2].GetProperty("result").GetProperty("cancelled").GetBoolean());
        Assert.Equal("E_CANCELLED", Code(replies[1]));
    }

    [Fact]
    public async Task Too_large_response_becomes_an_error()
    {
        await using var h = new Harness(s => s.Register("big", (_, _) => Task.FromResult<object>(new { text = new string('a', ProtocolInfo.MaxLineBytes) })));
        await h.Send(1, "big");
        Assert.Equal("E_TOO_LARGE", Code(await h.Read()));
    }

    [Fact]
    public async Task Shutdown_answers_then_stops()
    {
        await using var h = new Harness();
        await h.Send(1, "shutdown");
        Assert.True((await h.Read()).GetProperty("ok").GetBoolean());
        await h.Run.WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task End_of_input_stops_the_loop_even_with_work_running()
    {
        var h = new Harness(s => s.Register("slow", async (_, ct) => { await Task.Delay(Timeout.Infinite, ct); return new EmptyResult(); }));
        await h.Send(1, "slow");
        await h.CloseInput();
        await h.Run.WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Fact]
    public void Runtime_list_is_parsed()
    {
        var text = "Microsoft.AspNetCore.App 8.0.11 [C:\\Program Files\\dotnet\\shared\\Microsoft.AspNetCore.App]\r\n"
                 + "Microsoft.NETCore.App 11.0.0-rc.1.25451.107 [/home/کاربر/.dotnet/shared/Microsoft.NETCore.App]\n"
                 + "garbage\n";
        var list = EnvCheck.ParseRuntimes(text);
        Assert.Equal(2, list.Count);
        Assert.Equal("C:/Program Files/dotnet/shared/Microsoft.AspNetCore.App", list[0].Path);
        Assert.Equal("11.0.0-rc.1.25451.107", list[1].Version);
        Assert.True(EnvCheck.HasProfilableRuntime(list));
        Assert.False(EnvCheck.HasProfilableRuntime(list.Take(1)));
    }

    [Fact]
    public void Warnings_cover_low_resources()
    {
        var codes = EnvCheck.Warnings(new RamInfo(4L << 30, 100L << 20, true), new DiskInfo("/d", 10L << 20, 1L << 30), false, []).Select(w => w.Code);
        Assert.Equal(["E_LOW_MEMORY", "E_LOW_DISK", "E_UNSUPPORTED_RUNTIME"], codes);
    }

    [Fact]
    public void Host_log_is_bounded()
    {
        var log = new HostLog(capacity: 3);
        for (var i = 0; i < 5; i++) log.Info("line " + i);
        var r = log.Read(100);
        Assert.Equal(["line 2", "line 3", "line 4"], r.Lines.Select(l => l.Message));
        Assert.Equal(2, r.Dropped);
    }
}
