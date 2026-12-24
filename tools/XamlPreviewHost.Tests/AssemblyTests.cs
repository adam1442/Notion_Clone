using XamlPreviewHost.Rendering;
using Xunit;

namespace XamlPreviewHost.Tests;

public sealed class AssemblyTests : IDisposable
{
    private readonly string dir = Directory.CreateTempSubdirectory("kk-probe-").FullName;

    public void Dispose() => Directory.Delete(dir, true);

    private string Native(string name)
    {
        string p = Path.Combine(dir, name);
        File.WriteAllBytes(p, new byte[] { (byte)'M', (byte)'Z', 1, 2, 3, 4, 5, 6 });
        return p;
    }

    [Fact]
    public void NativeApphostFallsBackToTheSiblingDll()
    {
        string exe = Native("App.exe");
        string dll = Path.Combine(dir, "App.dll");
        File.Copy(typeof(AssemblyTests).Assembly.Location, dll);
        Assert.Equal(dll, AssemblyProbe.ManagedPath(exe, out var error));
        Assert.Null(error);
    }

    [Fact]
    public void NativeFileWithoutManagedSiblingIsReported()
    {
        Assert.Null(AssemblyProbe.ManagedPath(Native("App.exe"), out var error));
        Assert.Contains("not a .NET assembly", error);
    }

    [Theory]
    [InlineData("PresentationFramework.Fluent", true)]
    [InlineData("PresentationFramework.Aero2;v4.0.0.0;31bf3856ad364e35", true)]
    [InlineData("PresentationFramework.Evil", false)]
    [InlineData("MaterialDesignThemes.Wpf", false)]
    [InlineData(null, false)]
    public void OnlyListedFrameworkAssembliesAreAllowed(string? name, bool expected) =>
        Assert.Equal(expected, FrameworkAssemblies.Contains(name));

    [Fact]
    public void FrameworkPackUriIsNeverMappedToAProjectFile()
    {
        Directory.CreateDirectory(Path.Combine(dir, "Themes"));
        File.WriteAllText(Path.Combine(dir, "Themes", "Fluent.xaml"), "<x/>");
        var r = new PathResolver(dir, dir).Resolve("pack://application:,,,/PresentationFramework.Fluent;component/Themes/Fluent.xaml");
        Assert.Equal(ResolveKind.ExternalAssembly, r.Kind);
    }

    [Theory]
    [InlineData("off")]
    [InlineData("untrusted")]
    [InlineData("notBuilt")]
    [InlineData(null)]
    public void ReasonsNeverAskToEnableWhatMayBeEnabled(string? state)
    {
        Assert.DoesNotContain("enable loading", AssemblyHints.Reason(AssemblyHints.FromState(state)));
        Assert.Contains("rebuild", AssemblyHints.Reason(AssemblyStatus.Loaded));
        Assert.Contains("boom", AssemblyHints.Reason(AssemblyStatus.Failed, "boom"));
    }
}
