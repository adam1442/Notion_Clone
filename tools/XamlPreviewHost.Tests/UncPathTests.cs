using XamlPreviewHost.Rendering;
using Xunit;

namespace XamlPreviewHost.Tests;

public class UncPathTests
{
    [Theory]
    [InlineData(@"\\evil\share\a.png")]
    [InlineData("//evil/share/a.png")]
    [InlineData(@"\/evil\share")]
    [InlineData("  \\\\evil\\share\\a.xaml ")]
    [InlineData("file://evil/share/a.png")]
    [InlineData("FILE:////evil/share/a.png")]
    [InlineData(@"file:\\evil\share\a.png")]
    [InlineData("file:///%5C%5Cevil/share")]
    [InlineData(@"\\?\UNC\evil\share\a.png")]
    [InlineData(@"{}\\evil\share\a.png")]
    public void RemoteReferences(string value) => Assert.True(UncPath.IsUnc(value), value);

    [Theory]
    [InlineData("pack://application:,,,/Images/a.png")]
    [InlineData("pack://siteoforigin:,,,/a.png")]
    [InlineData("file:///C:/a.png")]
    [InlineData("file://C:/a.png")]
    [InlineData(@"\\?\C:\long\a.png")]
    [InlineData("/Images/a.png")]
    [InlineData(@"C:\a.png")]
    [InlineData("// a code comment")]
    [InlineData("https://example.com/a.png")]
    public void LocalReferences(string value) => Assert.False(UncPath.IsUnc(value), value);

    [Theory]
    [InlineData(@"\\evil\share\a.png", false)]
    [InlineData("//evil/share/Dict.xaml", false)]
    [InlineData("file://evil/share/Dict.xaml", false)]
    [InlineData("//evil/share/Fonts/", true)]
    public void ResolverNeverTouchesAnotherMachine(string value, bool directory)
    {
        var touched = new List<string>();
        var r = new PathResolver(Path.GetTempPath(), Path.GetTempPath(), (p, _) => { touched.Add(p); return true; }).Resolve(value, directory);
        Assert.NotEqual(ResolveKind.Found, r.Kind);
        Assert.DoesNotContain(touched, UncPath.IsUnc);
    }

    [Fact]
    public void ARootedComponentPathStaysInsideTheProject()
    {
        var touched = new List<string>();
        new PathResolver(null, Path.GetTempPath(), (p, _) => { touched.Add(p); return true; }).Resolve("pack://application:,,,/Lib;component///evil/share/a.xaml");
        Assert.All(touched, p => Assert.StartsWith(Path.GetFullPath(Path.GetTempPath()), p));
        Assert.NotEmpty(touched);
    }

    [Fact]
    public void PackUrisStillResolveToProjectFiles()
    {
        var r = new PathResolver(null, Path.GetTempPath(), (_, _) => true).Resolve("pack://application:,,,/Themes/Dark.xaml");
        Assert.Equal(ResolveKind.Found, r.Kind);
    }

    [Fact]
    public void OnlyTheShareOfTheProjectItselfIsAllowed()
    {
        var paths = new PathResolver(@"\\nas\code\app\Views", @"\\nas\code\app", (_, _) => true);
        Assert.False(paths.IsBlocked(@"\\NAS\Code\shared\a.png"));
        Assert.False(paths.IsBlocked("file://nas/code/app/a.png"));
        Assert.True(paths.IsBlocked(@"\\nas\other\a.png"));
        Assert.True(paths.IsBlocked(@"\\evil\code\a.png"));
        Assert.True(paths.IsBlocked("file://nas/code/../other/a.png"));
        Assert.True(paths.IsBlocked(@"{Binding FallbackValue=\\evil\s\a.png}"));
        Assert.False(paths.IsBlocked("{Binding Source={StaticResource x}, Path=Name}"));
    }

    [Fact]
    public void FontFoldersOnAnotherMachineAreReplaced()
    {
        var warnings = new List<string>();
        string v = FontFamilyRewriter.Rewrite("file://evil/s/#Bad, Arial", new PathResolver(null, null), false, _ => Array.Empty<string>(), warnings);
        Assert.DoesNotContain("evil", v);
        Assert.Contains("network", Assert.Single(warnings));
    }

    [Fact]
    public void SourceTypesOutsideTheProjectAreRefused()
    {
        var files = new SourceCatalog(null, null, new[] { Path.GetTempPath() });
        Assert.Null(files.Read("//evil/share/Card.xaml", out var error));
        Assert.Contains("outside", error);
    }
}
