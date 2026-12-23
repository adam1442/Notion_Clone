using System.Text;
using XamlPreviewHost.Rendering;
using Xunit;

namespace XamlPreviewHost.Tests;

/// <summary>Builds tiny but structurally valid sfnt files (name + OS/2 + post [+ cmap]) so no binary fixtures are needed.</summary>
internal static class FontBuilder
{
    public static byte[] Build(string[] families, int weight = 400, bool italic = false, bool fixedPitch = false, bool symbol = false, bool otto = false, string? fullName = null)
        => BuildSfnt(families, weight, italic, fixedPitch, symbol, otto, fullName);

    private static void W16(List<byte> b, int v) { b.Add((byte)(v >> 8)); b.Add((byte)v); }
    private static void W32(List<byte> b, uint v) { b.Add((byte)(v >> 24)); b.Add((byte)(v >> 16)); b.Add((byte)(v >> 8)); b.Add((byte)v); }

    private static byte[] NameTable(string[] families, string? full)
    {
        var strings = new List<(int Platform, int Enc, int Lang, int Id, byte[] Data)>();
        for (int i = 0; i < families.Length; i++)
            strings.Add((3, 1, 0x409 + i, i == 0 ? 1 : 16, Encoding.BigEndianUnicode.GetBytes(families[i])));
        if (full != null) strings.Add((1, 0, 0, 4, Encoding.Latin1.GetBytes(full)));
        var b = new List<byte>();
        W16(b, 0);
        W16(b, strings.Count);
        W16(b, 6 + 12 * strings.Count);
        int off = 0;
        foreach (var s in strings)
        {
            W16(b, s.Platform); W16(b, s.Enc); W16(b, s.Lang); W16(b, s.Id); W16(b, s.Data.Length); W16(b, off);
            off += s.Data.Length;
        }
        foreach (var s in strings) b.AddRange(s.Data);
        return b.ToArray();
    }

    private static byte[] BuildSfnt(string[] families, int weight, bool italic, bool fixedPitch, bool symbol, bool otto, string? full)
    {
        var tables = new List<(string Tag, byte[] Data)>();
        tables.Add(("name", NameTable(families, full)));
        var os2 = new byte[96];
        os2[4] = (byte)(weight >> 8); os2[5] = (byte)weight;
        os2[62] = 0; os2[63] = (byte)(italic ? 1 : 0);
        tables.Add(("OS/2", os2));
        var post = new byte[32];
        post[15] = (byte)(fixedPitch ? 1 : 0);
        tables.Add(("post", post));
        var cm = new List<byte>();
        W16(cm, 0); W16(cm, 1); W16(cm, symbol ? 3 : 0); W16(cm, symbol ? 0 : 3); W32(cm, 12);
        tables.Add(("cmap", cm.ToArray()));

        var b = new List<byte>();
        W32(b, otto ? 0x4F54544Fu : 0x00010000u);
        W16(b, tables.Count); W16(b, 0); W16(b, 0); W16(b, 0);
        int offset = 12 + 16 * tables.Count;
        foreach (var t in tables)
        {
            b.AddRange(Encoding.ASCII.GetBytes(t.Tag)); W32(b, 0); W32(b, (uint)offset); W32(b, (uint)t.Data.Length);
            offset += (t.Data.Length + 3) & ~3;
        }
        foreach (var t in tables)
        {
            b.AddRange(t.Data);
            while (b.Count % 4 != 0) b.Add(0);
        }
        return b.ToArray();
    }

    public static byte[] Collection(params byte[][] fonts)
    {
        var b = new List<byte>();
        W32(b, 0x74746366u); W32(b, 0x00010000u); W32(b, (uint)fonts.Length);
        int headerLen = 12 + 4 * fonts.Length;
        int pos = headerLen;
        foreach (var f in fonts) { W32(b, (uint)pos); pos += f.Length; }
        // table offsets inside the fonts are relative to the file start in a TTC: rebuild each font with shifted offsets
        foreach (var f in fonts)
        {
            var copy = (byte[])f.Clone();
            int shift = b.Count;
            int n = (copy[4] << 8) | copy[5];
            for (int i = 0; i < n; i++)
            {
                int rec = 12 + 16 * i + 8;
                uint o = ((uint)copy[rec] << 24) | ((uint)copy[rec + 1] << 16) | ((uint)copy[rec + 2] << 8) | copy[rec + 3];
                o += (uint)shift;
                copy[rec] = (byte)(o >> 24); copy[rec + 1] = (byte)(o >> 16); copy[rec + 2] = (byte)(o >> 8); copy[rec + 3] = (byte)o;
            }
            b.AddRange(copy);
        }
        return b.ToArray();
    }
}

public sealed class TempProject : IDisposable
{
    public string Root { get; } = Path.Combine(Path.GetTempPath(), "xph-" + Guid.NewGuid().ToString("N")[..8]);

    public TempProject() => Directory.CreateDirectory(Root);

    public string Dir(string rel)
    {
        string d = Path.Combine(Root, rel.Replace('/', Path.DirectorySeparatorChar));
        Directory.CreateDirectory(d);
        return d;
    }

    public string Font(string rel, params string[] families)
    {
        string p = Path.Combine(Dir(Path.GetDirectoryName(rel.Replace('/', Path.DirectorySeparatorChar)) ?? ""), Path.GetFileName(rel));
        File.WriteAllBytes(p, FontBuilder.Build(families));
        return p;
    }

    public void Dispose()
    {
        try { Directory.Delete(Root, true); } catch { /* best effort */ }
    }
}

public class FontNameReaderTests
{
    [Fact]
    public void ReadsFamily() => Assert.Equal("Vazirmatn", Assert.Single(FontNameReader.Read(FontBuilder.Build(new[] { "Vazirmatn" }))).Families[0]);

    [Fact]
    public void ReadsLocalizedPersianNames()
    {
        var f = Assert.Single(FontNameReader.Read(FontBuilder.Build(new[] { "Vazirmatn", "وزیرمتن" })));
        Assert.Contains("وزیرمتن", f.Families);
        Assert.Contains("Vazirmatn", f.Families);
    }

    [Fact]
    public void ReadsFullName() => Assert.Equal("Foo Bold", FontNameReader.Read(FontBuilder.Build(new[] { "Foo" }, fullName: "Foo Bold"))[0].FullName);

    [Theory]
    [InlineData(300)]
    [InlineData(400)]
    [InlineData(700)]
    public void ReadsWeight(int w) => Assert.Equal(w, FontNameReader.Read(FontBuilder.Build(new[] { "A" }, weight: w))[0].Weight);

    [Fact]
    public void ReadsItalic() => Assert.True(FontNameReader.Read(FontBuilder.Build(new[] { "A" }, italic: true))[0].Italic);

    [Fact]
    public void ReadsFixedPitch()
    {
        Assert.True(FontNameReader.Read(FontBuilder.Build(new[] { "M" }, fixedPitch: true))[0].FixedPitch);
        Assert.False(FontNameReader.Read(FontBuilder.Build(new[] { "M" }))[0].FixedPitch);
    }

    [Fact]
    public void ReadsSymbol()
    {
        Assert.True(FontNameReader.Read(FontBuilder.Build(new[] { "S" }, symbol: true))[0].Symbol);
        Assert.False(FontNameReader.Read(FontBuilder.Build(new[] { "S" }))[0].Symbol);
    }

    [Fact]
    public void ReadsOpenTypeCff() => Assert.Single(FontNameReader.Read(FontBuilder.Build(new[] { "Cff" }, otto: true)));

    [Fact]
    public void ReadsCollection()
    {
        var faces = FontNameReader.Read(FontBuilder.Collection(FontBuilder.Build(new[] { "One" }), FontBuilder.Build(new[] { "Two" })));
        Assert.Equal(new[] { "One", "Two" }, faces.Select(f => f.Families[0]));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(5)]
    [InlineData(40)]
    public void TruncatedFilesNeverThrow(int len)
    {
        var data = FontBuilder.Build(new[] { "Trunc" });
        Assert.Empty(FontNameReader.Read(data.Take(len).ToArray()));
    }

    [Fact]
    public void GarbageNeverThrows() => Assert.Empty(FontNameReader.Read(Enumerable.Range(0, 300).Select(i => (byte)(i * 7)).ToArray()));

    [Fact]
    public void MissingFileNeverThrows() => Assert.Empty(FontNameReader.ReadFile("/no/such/font.ttf"));

    [Theory]
    [InlineData("a.ttf", true)]
    [InlineData("a.OTF", true)]
    [InlineData("a.ttc", true)]
    [InlineData("a.woff", false)]
    [InlineData("a", false)]
    public void IsFontFile(string n, bool expected) => Assert.Equal(expected, FontNameReader.IsFontFile(n));
}

public class FontFamilyRewriterTests : IDisposable
{
    private readonly TempProject p = new();
    private readonly List<string> warnings = new();

    public FontFamilyRewriterTests()
    {
        p.Font("Fonts/Vazirmatn-Regular.ttf", "Vazirmatn", "وزیرمتن");
        p.Dir("Views");
        p.Dir("Empty");
        p.Dir("Views/Fonts");
        p.Font("Views/Fonts/Local.ttf", "LocalFont");
    }

    public void Dispose() => p.Dispose();

    private string Rewrite(string v, string? xamlDir = null, bool external = false, Func<string, string?>? user = null)
    {
        var paths = new PathResolver(xamlDir ?? Path.Combine(p.Root, "Views"), p.Root);
        return FontFamilyRewriter.Rewrite(v, paths, external, FontFamilyRewriter.ScanDirectory, warnings, user);
    }

    private string FontsUri => PathResolver.ToFileUri(Path.Combine(p.Root, "Fonts") + Path.DirectorySeparatorChar);

    [Theory]
    [InlineData("/Fonts/#Vazirmatn")]
    [InlineData("pack://application:,,,/Fonts/#Vazirmatn")]
    [InlineData("pack://application:,,,/MyApp;component/Fonts/#Vazirmatn")]
    [InlineData("../Fonts/#Vazirmatn")]
    [InlineData("\\Fonts\\#Vazirmatn")]
    public void ProjectFolderForms(string v)
    {
        Assert.Equal(FontsUri + "#Vazirmatn", Rewrite(v));
        Assert.Empty(warnings);
    }

    [Fact]
    public void RelativeToTheXamlFile()
    {
        string r = Rewrite("./Fonts/#LocalFont");
        Assert.EndsWith("/Views/Fonts/#LocalFont", r);
        Assert.StartsWith("file:///", r);
        Assert.Empty(warnings);
    }

    [Fact]
    public void RelativeWithoutDotSlash() => Assert.EndsWith("/Views/Fonts/#LocalFont", Rewrite("Fonts/#LocalFont"));

    [Fact]
    public void LocalizedFamilyNameMatchesToo()
    {
        Assert.StartsWith("file:///", Rewrite("/Fonts/#وزیرمتن"));
        Assert.Empty(warnings);
    }

    [Fact]
    public void FamilyMatchIsCaseInsensitive()
    {
        Rewrite("/Fonts/#vazirmatn");
        Assert.Empty(warnings);
    }

    [Fact]
    public void FallbackListIsRewrittenPerPart()
    {
        string r = Rewrite("/Fonts/#Vazirmatn, Segoe UI, Tahoma");
        Assert.Equal(FontsUri + "#Vazirmatn, Segoe UI, Tahoma", r);
    }

    [Fact]
    public void MissingFolderWarnsAndKeepsTheValue()
    {
        Assert.Equal("/Nope/#X", Rewrite("/Nope/#X"));
        Assert.Contains(warnings, w => w.Contains("not found"));
    }

    [Fact]
    public void FolderWithoutFontsWarns()
    {
        string r = Rewrite("/Empty/#X");
        Assert.StartsWith("file:///", r);
        Assert.Contains(warnings, w => w.Contains("no .ttf"));
    }

    [Fact]
    public void FolderWithOtherFamilyWarnsAndListsWhatItHas()
    {
        Rewrite("/Fonts/#Nonexistent");
        Assert.Contains(warnings, w => w.Contains("no family named 'Nonexistent'") && w.Contains("Vazirmatn"));
    }

    [Theory]
    [InlineData("Segoe UI")]
    [InlineData("Segoe UI, Arial")]
    [InlineData("{Binding Font}")]
    [InlineData("{StaticResource Mono}")]
    [InlineData("#Arial")]
    [InlineData("file:///C:/x/#Foo")]
    [InlineData("")]
    public void LeftAlone(string v)
    {
        Assert.Equal(v, Rewrite(v));
        Assert.Empty(warnings);
    }

    [Fact]
    public void ExternalAssemblyPackIsKeptWhenAssembliesAreLoaded() =>
        Assert.Equal("pack://application:,,,/Other;component/OtherFonts/#X", Rewrite("pack://application:,,,/Other;component/OtherFonts/#X", external: true));

    [Fact]
    public void ExternalAssemblyPackWarnsWhenNotLoaded()
    {
        Rewrite("pack://application:,,,/Other;component/Nope/#X");
        Assert.Contains(warnings, w => w.Contains("another assembly"));
    }

    [Fact]
    public void NetworkIsNeverFetched()
    {
        Assert.Equal("https://x.test/fonts/#X", Rewrite("https://x.test/fonts/#X"));
        Assert.Contains(warnings, w => w.Contains("network"));
    }

    [Fact]
    public void PerUserFontNotVisibleToWpfIsLoadedFromItsFile()
    {
        string r = Rewrite("My User Font, Segoe UI", user: n => n == "My User Font" ? Path.Combine(p.Root, "Fonts") : null);
        Assert.Equal(FontsUri + "#My User Font, Segoe UI", r);
        Assert.Contains(warnings, w => w.Contains("installed for the current user only"));
    }

    [Fact]
    public void WarningsAreNotDuplicated()
    {
        Rewrite("/Nope/#X");
        Rewrite("/Nope/#X");
        Assert.Single(warnings);
    }

    [Fact]
    public void ScanDirectoryIsSortedAndDistinct()
    {
        p.Font("Fonts/Another.ttf", "Vazirmatn", "Aaa");
        Assert.Equal(new[] { "Aaa", "Vazirmatn", "وزیرمتن" }.OrderBy(x => x, StringComparer.OrdinalIgnoreCase), FontFamilyRewriter.ScanDirectory(Path.Combine(p.Root, "Fonts")));
    }

    [Fact]
    public void ScanDirectoryOfMissingFolderIsEmpty() => Assert.Empty(FontFamilyRewriter.ScanDirectory("/no/such/dir"));
}
