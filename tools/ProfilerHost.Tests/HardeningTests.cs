using System.Diagnostics;
using System.Text;
using System.Text.Json;
using ProfilerHost.Core;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;
using Xunit;
using Xunit.Abstractions;

namespace ProfilerHost.Tests;

/// <summary>Failure modes (docs/profiler/SECURITY.md, TROUBLESHOOTING.md).</summary>
public sealed class HardeningTests(ITestOutputHelper output) : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("kk-hard-").FullName;

    public void Dispose()
    {
        try { Directory.Delete(_dir, recursive: true); }
        catch (IOException) { }
    }

    private static Process Host(params (string Key, string Value)[] environment)
    {
        var dll = Fixtures.HostDll;
        var info = new ProcessStartInfo(LaunchedTarget.DotnetPath()) { RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        info.ArgumentList.Add(dll);
        info.ArgumentList.Add("serve");
        foreach (var (k, v) in environment) info.Environment[k] = v;
        var process = Process.Start(info)!;
        process.ErrorDataReceived += (_, _) => { };
        process.BeginErrorReadLine();
        return process;
    }

    [Fact]
    public async Task The_host_stops_when_the_IDE_process_disappears_even_with_stdin_open()
    {
        await using var ide = await RunningFixture.StartAsync("CpuRatio", args: ["--gate"]);
        using var host = Host(("KK_PROFILER_PARENT_PID", ide.Process.Id.ToString()));
        await Task.Delay(1500);
        Assert.False(host.HasExited);
        ide.Process.Kill(entireProcessTree: true);
        await host.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal(0, host.ExitCode);
    }

    [Fact]
    public async Task The_host_stops_by_itself_after_being_idle()
    {
        using var host = Host(("KK_PROFILER_IDLE_SECONDS", "2"));
        await host.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(30));
        Assert.Equal(0, host.ExitCode);
    }

    [Fact]
    public void Only_one_recording_per_user_across_host_processes()
    {
        using (RecordingLock.Acquire())
            Assert.Equal("E_BUSY", Assert.Throws<ProtocolException>(() => RecordingLock.Acquire()).Code);
        RecordingLock.Acquire().Dispose();
    }

    [Fact]
    public void The_janitor_leaves_the_users_files_in_the_output_folder()
    {
        // `collect --out <dir>`: the folder may be a project folder full of unrelated files.
        string File_(params string[] parts)
        {
            var path = Path.Combine([_dir, .. parts]);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, "x");
            File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddHours(-1));
            return path;
        }
        var users = new[]
        {
            File_("notes.tmp"), File_("trace.etlx"), File_("src", "a.tmp"), File_("src", "obj", "b.etlx.new"),
            File_("src", "data", "cache", "cpu.kca.tmp"), File_("src", "data", "capture.dmp.tmp"),
            File_("ws", "s1", "mine.tmp"), File_("ws", "s1", "cache", "mine.etlx"),
            File_("cli", "snapshots", "holiday", "photo.jpg"), File_("cli", "snapshots", "snap-mine", "photo.jpg"),
            File_("cli", "snapshots", "holiday", "capture.dmp.tmp"),
        };
        File_("ws", "s1", "session.json");
        var ours = new[]
        {
            File_("ws", "s1", "session.json.tmp"), File_("ws", "s1", "cache", "cpu.kca.tmp"), File_("ws", "s1", "cache", "cpu.kca.etlx"),
            File_("ws", "s1", "cache", "cpu.kca.etlx.new"), File_("ws", "s1", "cache", "events.kev.tmp"),
            File_("ws", "s1", "snapshots", "snap-a", "capture.dmp.tmp"), File_("cli", "snapshots", "snap-b", "heap.kheap.tmp"),
        };

        Assert.Equal(ours.Length, SessionStore.RemoveTempFiles(_dir, TimeSpan.FromMinutes(15)));
        ProfilerHost.Core.Heap.SnapshotStore.RemoveLeftovers(_dir, "cli", TimeSpan.Zero);

        Assert.All(ours, f => Assert.False(File.Exists(f), f));
        Assert.All(users, f => Assert.True(File.Exists(f), f));
    }

    [Fact]
    public void The_janitor_removes_old_temporary_files_only()
    {
        var session = Directory.CreateDirectory(Path.Combine(_dir, "ws", "s1")).FullName;
        var files = new[] { "trace.nettrace", "session.json", "session.json.tmp", "cpu.kca.etlx", "new.tmp" }
            .ToDictionary(n => n, n => Path.Combine(session, n));
        foreach (var f in files.Values) File.WriteAllText(f, "x");
        foreach (var (name, f) in files)
            if (name != "new.tmp") File.SetLastWriteTimeUtc(f, DateTime.UtcNow.AddHours(-1));
        Assert.Equal(2, SessionStore.RemoveTempFiles(_dir, TimeSpan.FromMinutes(15)));
        Assert.Equal(["new.tmp", "session.json", "trace.nettrace"], Directory.EnumerateFiles(session).Select(Path.GetFileName).Order(StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("..")]
    [InlineData("../x")]
    [InlineData("a/b")]
    [InlineData("a\\b")]
    [InlineData(".hidden")]
    [InlineData("C:")]
    [InlineData("")]
    public void Ids_can_never_leave_the_sessions_folder(string id)
    {
        Assert.Equal("E_BAD_REQUEST", Assert.Throws<ProtocolException>(() => SessionStore.Delete(_dir, "ws", id)).Code);
        Assert.Equal("E_BAD_REQUEST", Assert.Throws<ProtocolException>(() => SessionStore.Open(_dir, id, "s")).Code);
        Assert.Equal("E_BAD_REQUEST", Assert.Throws<ProtocolException>(() => Core.Heap.SnapshotStore.Find(_dir, "ws", null, id)).Code);
    }

    /// <summary>Writes nothing after the first block, like a volume that ran out of space.</summary>
    private sealed class FullDisk(Stream inner) : Stream
    {
        private int _blocks;
        public override async ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken ct = default)
        {
            if (_blocks++ > 0) throw new IOException("There is not enough space on the disk.", unchecked((int)(OperatingSystem.IsWindows() ? 0x80070070 : 28)));
            await inner.WriteAsync(buffer, ct);
        }
        public override bool CanRead => false;
        public override bool CanSeek => false;
        public override bool CanWrite => true;
        public override long Length => inner.Length;
        public override long Position { get => inner.Position; set => throw new NotSupportedException(); }
        public override void Flush() => inner.Flush();
        public override int Read(byte[] b, int o, int c) => throw new NotSupportedException();
        public override long Seek(long o, SeekOrigin s) => throw new NotSupportedException();
        public override void SetLength(long v) => throw new NotSupportedException();
        public override void Write(byte[] b, int o, int c) => throw new NotSupportedException();
        protected override void Dispose(bool disposing) { if (disposing) inner.Dispose(); }
    }

    [Fact]
    public async Task A_disk_that_fills_up_during_a_recording_is_reported_and_keeps_the_first_part()
    {
        var normal = Recording.OpenTrace;
        Recording.OpenTrace = path => new FullDisk(normal(path));
        try
        {
            await using var target = await RunningFixture.StartAsync("CpuRatio", args: ["--gate", "--seconds", "20"]);
            await using var bench = new Bench();
            var recording = await bench.Engine.StartAsync(new SessionStartParams
            {
                Pid = target.Process.Id, SessionsDir = bench.Dir, WorkspaceKey = "ws",
                Settings = RecordingSettings.Default with { DurationSeconds = 15 },
            }, default);
            await target.GoAsync();
            var session = await recording.Completion.WaitAsync(TimeSpan.FromSeconds(90));
            output.WriteLine($"{session.State} {session.Reason?.Code} {session.FileBytes} bytes");
            Assert.Equal("E_LOW_DISK", session.Reason?.Code);
            Assert.True(session is { Partial: true, Truncated: true });
            Assert.False(target.Process.HasExited); // the app is not harmed
        }
        finally { Recording.OpenTrace = normal; }
    }

    [Fact]
    public async Task Damaged_analysis_caches_are_rebuilt_from_the_trace()
    {
        await using var bench = new Bench();
        SessionInfo session;
        await using (var target = await RunningFixture.StartAsync("CpuRatio", args: ["--gate", "--seconds", "2"]))
        {
            var recording = await bench.Engine.StartAsync(new SessionStartParams
            {
                Pid = target.Process.Id, SessionsDir = bench.Dir, WorkspaceKey = "ws",
                Settings = RecordingSettings.Default with { DurationSeconds = 0 },
            }, default);
            await target.GoAsync();
            session = await recording.Completion.WaitAsync(TimeSpan.FromSeconds(90));
        }
        var query = new { sessionId = session.SessionId, sessionsDir = bench.Dir, workspaceKey = "ws", view = "cpu.hotspots", offset = 0, limit = 10 };
        async Task<long> Total()
        {
            await using var host = HostProcess.Start();
            return (await host.RequestAsync("query", query)).GetProperty("total").GetInt64();
        }
        var total = await Total();
        var cache = Directory.EnumerateFiles(SessionStore.SessionDir(bench.Dir, "ws", session.SessionId), "*", SearchOption.AllDirectories)
            .Where(f => Path.GetFileName(Path.GetDirectoryName(f)) == "cache").ToArray();
        Assert.NotEmpty(cache);
        foreach (var damage in new Func<byte[], byte[]>[] { b => b[..(b.Length / 2)], b => b.Select((x, i) => i < 64 ? (byte)0xFF : x).ToArray(), _ => [] })
        {
            foreach (var f in cache) File.WriteAllBytes(f, damage(File.ReadAllBytes(f)));
            Assert.Equal(total, await Total());
        }
    }

    /// <summary>Fuzz-ish: random, huge and deeply nested input must give error replies, never a crash or a hang.</summary>
    [Fact]
    public async Task Garbage_on_stdin_never_breaks_the_host()
    {
        var random = new Random(1234);
        var input = new MemoryStream();
        void Line(byte[] bytes) { input.Write(bytes); input.WriteByte((byte)'\n'); }
        for (var i = 0; i < 300; i++)
        {
            var bytes = new byte[random.Next(1, 400)];
            random.NextBytes(bytes);
            Line(bytes.Select(b => b == '\n' ? (byte)' ' : b).ToArray());
        }
        Line(Encoding.UTF8.GetBytes(new string('[', 100_000)));
        Line(Encoding.UTF8.GetBytes("{\"v\":1,\"id\":5,\"type\":\"query\",\"params\":" + string.Concat(Enumerable.Repeat("{\"a\":", 5000)) + "1" + new string('}', 5001)));
        Line(new byte[3 * 1024 * 1024].Select(_ => (byte)'x').ToArray());
        foreach (var bad in new[] { "null", "[]", "\"x\"", "{}", "{\"id\":1e999}", "{\"v\":1,\"id\":-1,\"type\":\"hello\"}", "{\"v\":99,\"id\":7,\"type\":\"hello\"}",
                     "{\"v\":1,\"id\":8,\"type\":\"session.delete\",\"params\":{\"sessionId\":\"../..\",\"sessionsDir\":\"/\",\"workspaceKey\":\"..\"}}" })
            Line(Encoding.UTF8.GetBytes(bad));
        input.Position = 0;
        var replies = new MemoryStream();
        await HostService.Create(input, replies, new HostLog(TextWriter.Null)).RunAsync().WaitAsync(TimeSpan.FromSeconds(60));
        var lines = Encoding.UTF8.GetString(replies.ToArray()).Split('\n', StringSplitOptions.RemoveEmptyEntries);
        Assert.NotEmpty(lines);
        Assert.All(lines, l => Assert.False(JsonDocument.Parse(l).RootElement.GetProperty("ok").GetBoolean()));
    }
}

/// <summary>Numbers that have no accuracy test of their own.</summary>
[Trait("Category", "Perf")]
public sealed class PerfTests(ITestOutputHelper output)
{
    [Fact]
    public async Task An_idle_host_is_small()
    {
        await using var host = HostProcess.Start();
        await host.RequestAsync("hello", new { protocolMin = 1, protocolMax = 1, client = new { name = "perf", version = "1" } });
        await Task.Delay(2000);
        var mb = host.WorkingSet / 1048576.0;
        output.WriteLine($"idle host working set {mb:F0} MB");
        Perf.Record("host.idle.mb", mb);
        Assert.InRange(mb, 1, 120);
    }

    /// <summary>Overhead of each preset on a CPU-bound app: rounds of work done with vs without a recording. Reported, not asserted.</summary>
    [Theory]
    [InlineData("cpu")]
    [InlineData("memory")]
    [InlineData("full")]
    public async Task Overhead_of_a_capture_preset(string profile)
    {
        static async Task<long> Rounds(RunningFixture f)
        {
            while (await f.Process.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(90)) is { } line)
                if (line.StartsWith("DONE ", StringComparison.Ordinal))
                    return JsonDocument.Parse(line[5..]).RootElement.GetProperty("actual").GetProperty("rounds").GetInt64();
            throw new InvalidOperationException("no DONE line");
        }
        long baseline;
        await using (var alone = await RunningFixture.StartAsync("CpuRatio", args: ["--gate", "--seconds", "8"]))
        {
            await alone.GoAsync();
            baseline = await Rounds(alone);
        }
        await using var target = await RunningFixture.StartAsync("CpuRatio", args: ["--gate", "--seconds", "8"]);
        await using var bench = new Bench();
        var recording = await bench.Engine.StartAsync(new SessionStartParams
        {
            Pid = target.Process.Id, SessionsDir = bench.Dir, WorkspaceKey = "ws",
            Settings = RecordingSettings.Default with { DurationSeconds = 0, Profile = profile },
        }, default);
        await target.GoAsync();
        var profiled = await Rounds(target);
        await recording.Completion.WaitAsync(TimeSpan.FromSeconds(90));
        var percent = 100.0 * (baseline - profiled) / Math.Max(1, baseline);
        output.WriteLine($"{profile}: {baseline} rounds alone, {profiled} while recording = {percent:F1} % slower ({Environment.ProcessorCount} CPUs)");
        Perf.Record($"overhead.{profile}.percent", percent);
        Assert.True(profiled > 0);
    }
}
