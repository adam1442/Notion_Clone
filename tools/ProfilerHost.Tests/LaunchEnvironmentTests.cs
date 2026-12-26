using ProfilerHost.Core.Capture;
using Xunit;

namespace ProfilerHost.Tests;

public class LaunchEnvironmentTests
{
    private static Dictionary<string, string?> Inherited() => new()
    {
        ["PATH"] = "p", ["DOTNET_ROOT"] = "r", ["DOTNET_ROLL_FORWARD"] = "LatestMajor", ["DOTNET_GCConserveMemory"] = "5",
        ["DOTNET_DISABLE_GUI_ERRORS"] = "1", ["DOTNET_NOLOGO"] = "1", ["DOTNET_CLI_TELEMETRY_OPTOUT"] = "1",
        ["DOTNET_CLI_UI_LANGUAGE"] = "en", ["DOTNET_DiagnosticPorts"] = "ide",
    };

    [Fact]
    public void The_app_does_not_inherit_variables_of_the_IDE_or_the_host()
    {
        var env = Inherited();
        LaunchedTarget.ApplyEnvironment(env, null, new Dictionary<string, string>());
        Assert.Equal(["DOTNET_ROOT", "PATH"], env.Keys.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Variables_passed_by_the_user_win_but_not_over_the_diagnostics_connection()
    {
        var env = Inherited();
        var user = new Dictionary<string, string> { ["DOTNET_ROLL_FORWARD"] = "Major", ["DOTNET_DiagnosticPorts"] = "user" };
        LaunchedTarget.ApplyEnvironment(env, user, new Dictionary<string, string> { ["DOTNET_DiagnosticPorts"] = "ours" });
        Assert.Equal("Major", env["DOTNET_ROLL_FORWARD"]);
        Assert.Equal("ours", env["DOTNET_DiagnosticPorts"]);
    }
}
