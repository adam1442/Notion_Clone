using XamlPreviewHost.Rendering;
using Xunit;

namespace XamlPreviewHost.Tests;

public class ThemeModeTests
{
    [Theory]
    [InlineData("Light", "Light")]
    [InlineData(" dark ", "Dark")]
    [InlineData("SYSTEM", "System")]
    [InlineData("None", "None")]
    [InlineData("Blue", null)]
    [InlineData("{Binding}", null)]
    [InlineData(null, null)]
    public void Normalize(string? v, string? expected) => Assert.Equal(expected, ThemeModes.Normalize(v));

    [Theory]
    [InlineData("Light", "Fluent.Light.xaml")]
    [InlineData("Dark", "Fluent.Dark.xaml")]
    [InlineData("System", "Fluent.xaml")]
    public void FluentUris(string mode, string file) =>
        Assert.Equal("pack://application:,,,/PresentationFramework.Fluent;component/Themes/" + file, ThemeModes.FluentUri(mode));

    [Fact]
    public void NoneHasNoDictionary() => Assert.Null(ThemeModes.FluentUri("None"));

    [Theory]
    [InlineData("Dark", "Light", "Dark")]
    [InlineData(null, "Light", "Light")]
    [InlineData("None", "Light", "Light")]
    [InlineData("Bogus", "Dark", "Dark")]
    [InlineData(null, null, "None")]
    [InlineData("None", "None", "None")]
    [InlineData("System", null, "System")]
    public void WindowWinsUnlessNone(string? w, string? a, string expected) => Assert.Equal(expected, ThemeModes.Effective(w, a));

    [Fact]
    public void ReadRawFromWindow() =>
        Assert.Equal("Dark", ThemeModes.ReadRaw("<Window xmlns=\"x\" ThemeMode=\"Dark\" Title=\"t\"><Grid/></Window>", "Window"));

    [Fact]
    public void ReadRawFromApplication() =>
        Assert.Equal("System", ThemeModes.ReadRaw("<Application xmlns=\"x\"\r\n  ThemeMode='System' StartupUri=\"a.xaml\"/>", "Application"));

    [Fact]
    public void ReadRawIgnoresOtherRoots() => Assert.Null(ThemeModes.ReadRaw("<UserControl ThemeMode=\"Dark\"/>", "Window"));
}

public class PathResolverTests : IDisposable
{
    private readonly TempProject p = new();

    public PathResolverTests()
    {
        File.WriteAllText(Path.Combine(p.Dir("Views"), "A.xaml"), "<a/>");
        File.WriteAllText(Path.Combine(p.Dir("Assets"), "logo.png"), "x");
    }

    public void Dispose() => p.Dispose();

    private PathResolver R => new(Path.Combine(p.Root, "Views"), p.Root);

    [Theory]
    [InlineData("A.xaml")]
    [InlineData("./A.xaml")]
    [InlineData("../Assets/logo.png")]
    [InlineData("/Assets/logo.png")]
    [InlineData("pack://application:,,,/Assets/logo.png")]
    [InlineData("pack://application:,,,/MyApp;component/Assets/logo.png")]
    public void Found(string v) => Assert.Equal(ResolveKind.Found, R.Resolve(v).Kind);

    [Theory]
    [InlineData("missing.png")]
    [InlineData("/Assets/missing.png")]
    [InlineData("pack://notapp:,,,/x.png")]
    public void NotFound(string v) => Assert.Equal(ResolveKind.NotFound, R.Resolve(v).Kind);

    [Fact]
    public void ExternalAssembly() => Assert.Equal(ResolveKind.ExternalAssembly, R.Resolve("pack://application:,,,/Other;component/x.png").Kind);

    [Theory]
    [InlineData("http://a/b.png")]
    [InlineData("https://a/b.png")]
    [InlineData("ftp://a/b.png")]
    public void NetworkIsNeverResolved(string v) => Assert.Equal(ResolveKind.Network, R.Resolve(v).Kind);

    [Fact]
    public void DirectoryMode() => Assert.Equal(ResolveKind.Found, R.Resolve("/Assets/", directory: true).Kind);

    [Fact]
    public void FileUriRoundTrip()
    {
        string f = Path.Combine(p.Root, "Assets", "logo.png");
        Assert.Equal(f, R.Resolve(PathResolver.ToFileUri(f)).Path);
    }

    [Theory]
    [InlineData("a.xaml", true)]
    [InlineData("a.PNG?x=1", true)]
    [InlineData("pack://application:,,,/x", true)]
    [InlineData("{Binding X}", false)]
    [InlineData("hello", false)]
    public void LooksLikeResource(string v, bool expected) => Assert.Equal(expected, PathResolver.LooksLikeResource(v));
}

public class EditMapTests
{
    [Fact]
    public void OffsetsOutsideEditsShift()
    {
        string src = "0123456789";
        string t = EditMap.Apply(src, new List<Edit> { new(2, 3, "ab"), new(8, 0, "ZZZ") }, new List<string>(), out var m);
        Assert.Equal("01ab567ZZZ89", t);
        Assert.Equal(5, m.ToOriginal(t.IndexOf('5')));
        Assert.Equal(9, m.ToOriginal(t.IndexOf('9')));
        Assert.Equal(0, m.ToOriginal(0));
    }

    [Fact]
    public void InsideReplacementMapsToItsStartOrMapTo()
    {
        string src = "0123456789";
        string t = EditMap.Apply(src, new List<Edit> { new(2, 3, "ab"), new(7, 0, "QQ", mapTo: 1) }, new List<string>(), out var m);
        Assert.Equal(2, m.ToOriginal(2));
        Assert.Equal(1, m.ToOriginal(t.IndexOf("QQ", StringComparison.Ordinal) + 1)); // inside the inserted "QQ"
    }

    [Fact]
    public void OverlappingEditsAreSkippedWithWarning()
    {
        var w = new List<string>();
        string t = EditMap.Apply("0123456789", new List<Edit> { new(2, 4, "X"), new(3, 1, "Y") }, w, out _);
        Assert.Equal("01X6789", t);
        Assert.Single(w);
    }

    [Fact]
    public void RandomEditsKeepUntouchedTextMappable()
    {
        var rnd = new Random(42);
        for (int round = 0; round < 40; round++)
        {
            string src = new string(Enumerable.Range(0, 200).Select(_ => (char)('a' + rnd.Next(26))).ToArray());
            var edits = new List<Edit>();
            int pos = 0;
            while (pos < src.Length - 10)
            {
                int start = pos + rnd.Next(1, 8), len = rnd.Next(0, 4);
                edits.Add(new Edit(start, len, new string('#', rnd.Next(0, 5))));
                pos = start + len;
            }
            string t = EditMap.Apply(src, edits, new List<string>(), out var m);
            for (int i = 0; i < t.Length; i++)
                if (t[i] != '#') Assert.Equal(t[i], src[m.ToOriginal(i)]);
        }
    }

    [Theory]
    [InlineData("a\r\nb\r\nc", 3, 2, 1)]
    [InlineData("a\nb", 2, 2, 1)]
    [InlineData("a\rb", 2, 2, 1)]
    [InlineData("abc", 2, 1, 3)]
    public void LineIndex(string text, int offset, int line, int col)
    {
        var (l, c) = new LineIndex(text).ToLineCol(offset);
        Assert.Equal((line, col), (l, c));
    }

    [Theory]
    [InlineData("A &amp; B &lt;c&gt; &quot;d&quot; &apos;e&apos;")]
    [InlineData("plain")]
    public void XmlTextRoundTrip(string encoded) => Assert.Equal(XmlText.Decode(encoded), XmlText.Decode(XmlText.Encode(XmlText.Decode(encoded))));
}
