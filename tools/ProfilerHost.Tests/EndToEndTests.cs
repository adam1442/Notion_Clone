using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>Spawns the real host executable and talks to it over stdio, exactly like the IDE does.</summary>
public class EndToEndTests
{
    private static Process Start(string argument)
    {
        var exe = Environment.GetEnvironmentVariable("DOTNET_HOST_PATH") is { Length: > 0 } p ? p : "dotnet";
        var info = new ProcessStartInfo(exe)
        {
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = Encoding.UTF8,
        };
        info.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory, "ProfilerHost.dll"));
        info.ArgumentList.Add(argument);
        return Process.Start(info)!;
    }

    [Fact]
    public async Task Serves_hello_env_check_and_listProcesses_over_stdio()
    {
        using var host = Start("serve");
        var stderr = host.StandardError.ReadToEndAsync();
        try
        {
            async Task<JsonElement> Call(int id, string type, object? parameters = null)
            {
                await host.StandardInput.WriteAsync(JsonSerializer.Serialize(new { v = 1, id, type, @params = parameters }) + "\n");
                await host.StandardInput.FlushAsync();
                var line = await host.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(30));
                var reply = JsonDocument.Parse(line!).RootElement.Clone();
                Assert.True(reply.GetProperty("ok").GetBoolean(), line);
                return reply.GetProperty("result");
            }

            var hello = await Call(1, "hello", new { protocolMin = 1, protocolMax = 1, client = new { name = "e2e", version = "1" } });
            var pid = hello.GetProperty("pid").GetInt32();
            Assert.Equal(host.Id, pid);

            var env = await Call(2, "env.check", new { dataDir = Path.Combine(Path.GetTempPath(), "پروژه", "missing") });
            Assert.True(env.GetProperty("dotnetFound").GetBoolean());
            Assert.True(env.GetProperty("ram").GetProperty("totalBytes").GetInt64() > 0);
            Assert.True(env.GetProperty("disk").GetProperty("freeBytes").GetInt64() > 0);
            Assert.NotEmpty(env.GetProperty("runtimes").EnumerateArray());

            var list = await Call(3, "listProcesses");
            var self = list.GetProperty("processes").EnumerateArray().Single(p => p.GetProperty("pid").GetInt32() == pid);
            Assert.True(self.GetProperty("isHost").GetBoolean());
            Assert.Contains("ProfilerHost", self.GetProperty("commandLine").GetString());

            await Call(4, "shutdown");
            await host.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(10));
            Assert.Equal(0, host.ExitCode);
        }
        finally
        {
            if (!host.HasExited) host.Kill();
            await stderr;
        }
    }

    [Theory]
    [InlineData("--version", "ProfilerHost 0.1.0")]
    [InlineData("--selftest", "selftest: OK")]
    public async Task Command_line(string argument, string expected)
    {
        using var host = Start(argument);
        host.StandardInput.Close();
        var stderr = host.StandardError.ReadToEndAsync();
        var stdout = await host.StandardOutput.ReadToEndAsync().WaitAsync(TimeSpan.FromSeconds(60));
        await host.WaitForExitAsync();
        await stderr;
        Assert.Equal(0, host.ExitCode);
        Assert.Contains(expected, stdout);
    }
}
