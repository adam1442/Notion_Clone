using System.Xml.Linq;
using XamlPreviewHost.Rendering;
using Xunit;

namespace XamlPreviewHost.Tests;

public class GridLengthTests
{
    [Theory]
    [InlineData("Auto", 1)]
    [InlineData("*", 1)]
    [InlineData("Auto,*,2*", 3)]
    [InlineData("Auto * 2*", 3)]
    [InlineData("  1*  ,  100 ", 2)]
    [InlineData("100px, 2.5*, 1in, 3cm, 4pt", 5)]
    [InlineData("AUTO, auto", 2)]
    [InlineData(".5*", 1)]
    [InlineData("+3", 1)]
    [InlineData("", 0)]
    public void Valid(string s, int count)
    {
        Assert.True(GridLengths.TryParseList(s, out var t, out var err), err);
        Assert.Equal(count, t.Count);
    }

    [Theory]
    [InlineData("*,,*")]
    [InlineData(",*")]
    [InlineData("*,")]
    [InlineData("-1")]
    [InlineData("-2*")]
    [InlineData("abc")]
    [InlineData("1 foo")]
    [InlineData("2**")]
    [InlineData("1e999")]
    public void Invalid(string s)
    {
        Assert.False(GridLengths.TryParseList(s, out _, out var err));
        Assert.False(string.IsNullOrEmpty(err));
    }

    [Theory]
    [InlineData("auto", "Auto")]
    [InlineData("1*", "*")]
    [InlineData("1.0*", "*")]
    [InlineData("2*", "2*")]
    [InlineData("100px", "100px")]
    public void Normalized(string s, string expected)
    {
        Assert.True(GridLengths.TryParseList(s, out var t, out _));
        Assert.Equal(expected, t[0].Normalized);
    }
}

public class GridShorthandTests
{
    private const string Ns = "xmlns=\"http://schemas.microsoft.com/winfx/2006/xaml/presentation\"";

    private static (string Text, EditMap Map, List<string> Warnings) Expand(string src, Action<XamlPreviewHost.Rendering.XNode, List<Edit>>? extra = null)
    {
        var roots = XmlScanner.Scan(src);
        var edits = new List<Edit>();
        var w = new List<string>();
        void Walk(XamlPreviewHost.Rendering.XNode n)
        {
            if (n.Local == "Grid") edits.AddRange(GridShorthand.Plan(src, n, w, out _));
            extra?.Invoke(n, edits);
            foreach (var c in n.Children) Walk(c);
        }
        foreach (var r in roots) Walk(r);
        string text = EditMap.Apply(src, edits, w, out var map);
        return (text, map, w);
    }

    private static List<string> Widths(XElement grid, string prop, string attr, string item)
    {
        var el = grid.Elements().Single(e => e.Name.LocalName == "Grid." + prop);
        return el.Elements().Where(e => e.Name.LocalName == item).Select(e => (string?)e.Attribute(attr) ?? "").ToList();
    }

    [Fact]
    public void Columns()
    {
        var (t, _, w) = Expand($"<Grid {Ns} ColumnDefinitions=\"Auto,*,2*\"><Button/></Grid>");
        var d = XDocument.Parse(t);
        Assert.Equal(new[] { "Auto", "*", "2*" }, Widths(d.Root!, "ColumnDefinitions", "Width", "ColumnDefinition"));
        Assert.Null(d.Root!.Attribute("ColumnDefinitions"));
        Assert.Single(d.Root.Elements().Where(e => e.Name.LocalName == "Button"));
    }

    [Fact]
    public void Rows()
    {
        var (t, _, _) = Expand($"<Grid {Ns} RowDefinitions=\"30, *\"><Button/></Grid>");
        Assert.Equal(new[] { "30", "*" }, Widths(XDocument.Parse(t).Root!, "RowDefinitions", "Height", "RowDefinition"));
    }

    [Fact]
    public void Both()
    {
        var (t, _, _) = Expand($"<Grid {Ns} ColumnDefinitions=\"*,*\" RowDefinitions=\"Auto,*\"/>");
        var r = XDocument.Parse(t).Root!;
        Assert.Equal(2, Widths(r, "ColumnDefinitions", "Width", "ColumnDefinition").Count);
        Assert.Equal(2, Widths(r, "RowDefinitions", "Height", "RowDefinition").Count);
    }

    [Theory]
    [InlineData("<Grid ColumnDefinitions=\"*,*\"/>")]
    [InlineData("<Grid ColumnDefinitions=\"*,*\" />")]
    [InlineData("<Grid\r\n  ColumnDefinitions=\"*,*\"\r\n/>")]
    [InlineData("<Grid\tColumnDefinitions=\"*,*\"\t/>")]
    public void SelfClosing(string tag)
    {
        var (t, _, w) = Expand(tag.Replace("<Grid", "<Grid " + Ns));
        var r = XDocument.Parse(t).Root!;
        Assert.Equal(2, Widths(r, "ColumnDefinitions", "Width", "ColumnDefinition").Count);
        Assert.Empty(w);
    }

    [Fact]
    public void SingleQuotes()
    {
        var (t, _, _) = Expand($"<Grid {Ns} ColumnDefinitions='Auto, *'><Button/></Grid>");
        Assert.Equal(new[] { "Auto", "*" }, Widths(XDocument.Parse(t).Root!, "ColumnDefinitions", "Width", "ColumnDefinition"));
    }

    [Fact]
    public void CrLfAndTabs()
    {
        string src = $"<Window {Ns}>\r\n\t<Grid\r\n\t\tx:Name=\"g\"\r\n\t\tColumnDefinitions=\"Auto,*\"\r\n\t\tMargin=\"4\">\r\n\t\t<Button/>\r\n\t</Grid>\r\n</Window>".Replace(Ns, Ns + " xmlns:x=\"http://schemas.microsoft.com/winfx/2006/xaml\"");
        var (t, _, _) = Expand(src);
        var g = XDocument.Parse(t).Root!.Elements().Single(e => e.Name.LocalName == "Grid");
        Assert.Equal("4", (string?)g.Attribute("Margin"));
        Assert.Equal(2, Widths(g, "ColumnDefinitions", "Width", "ColumnDefinition").Count);
        Assert.Contains("\r\n\t\tMargin", t); // untouched attributes keep their own whitespace
    }

    [Fact]
    public void OtherAttributesSurvive()
    {
        var (t, _, _) = Expand($"<Grid {Ns} Background=\"Red\" ColumnDefinitions=\"*\" Margin=\"1\" RowDefinitions=\"*\" Tag=\"t\"/>");
        var r = XDocument.Parse(t).Root!;
        Assert.Equal("Red", (string?)r.Attribute("Background"));
        Assert.Equal("1", (string?)r.Attribute("Margin"));
        Assert.Equal("t", (string?)r.Attribute("Tag"));
    }

    [Fact]
    public void PrefixedGrid()
    {
        var (t, _, _) = Expand("<p:Grid xmlns:p=\"http://schemas.microsoft.com/winfx/2006/xaml/presentation\" ColumnDefinitions=\"*,*\"><p:Button/></p:Grid>");
        Assert.Contains("<p:Grid.ColumnDefinitions><p:ColumnDefinition Width=\"*\"/>", t);
        XDocument.Parse(t);
    }

    [Fact]
    public void DuplicateWithPropertyElementKeepsElement()
    {
        var (t, _, w) = Expand($"<Grid {Ns} ColumnDefinitions=\"*,*,*\"><Grid.ColumnDefinitions><ColumnDefinition Width=\"7\"/></Grid.ColumnDefinitions></Grid>");
        var r = XDocument.Parse(t).Root!;
        Assert.Single(r.Elements().Where(e => e.Name.LocalName == "Grid.ColumnDefinitions"));
        Assert.Equal(new[] { "7" }, Widths(r, "ColumnDefinitions", "Width", "ColumnDefinition"));
        Assert.Contains(w, m => m.Contains("duplicate", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void DuplicateOnlyForThatAxis()
    {
        var (t, _, w) = Expand($"<Grid {Ns} ColumnDefinitions=\"*\" RowDefinitions=\"*,*\"><Grid.ColumnDefinitions><ColumnDefinition/></Grid.ColumnDefinitions></Grid>");
        var r = XDocument.Parse(t).Root!;
        Assert.Equal(2, Widths(r, "RowDefinitions", "Height", "RowDefinition").Count);
        Assert.Single(w);
    }

    [Fact]
    public void MarkupExtensionIsDroppedWithWarning()
    {
        var (t, _, w) = Expand($"<Grid {Ns} ColumnDefinitions=\"{{Binding Cols}}\"><Button/></Grid>");
        var r = XDocument.Parse(t).Root!;
        Assert.Null(r.Attribute("ColumnDefinitions"));
        Assert.Contains(w, m => m.Contains("markup extension"));
    }

    [Theory]
    [InlineData("*,,*")]
    [InlineData("abc")]
    [InlineData("-1")]
    [InlineData("*,")]
    public void InvalidIsDroppedWithWarningNotError(string v)
    {
        var (t, _, w) = Expand($"<Grid {Ns} ColumnDefinitions=\"{v}\"><Button/></Grid>");
        var r = XDocument.Parse(t).Root!;
        Assert.Null(r.Attribute("ColumnDefinitions"));
        Assert.DoesNotContain(r.Elements(), e => e.Name.LocalName == "Grid.ColumnDefinitions");
        Assert.Single(w);
    }

    [Fact]
    public void EmptyValueIsHarmless()
    {
        var (t, _, w) = Expand($"<Grid {Ns} ColumnDefinitions=\"\"><Button/></Grid>");
        Assert.Null(XDocument.Parse(t).Root!.Attribute("ColumnDefinitions"));
        Assert.Empty(w);
    }

    [Fact]
    public void CommentsAreNotTouched()
    {
        string src = $"<Grid {Ns} ColumnDefinitions=\"*,*\"><!-- <Grid ColumnDefinitions=\"9\"/> --><Button/></Grid>";
        var (t, _, _) = Expand(src);
        Assert.Contains("<!-- <Grid ColumnDefinitions=\"9\"/> -->", t);
        XDocument.Parse(t);
    }

    [Fact]
    public void NestedGrids()
    {
        var (t, _, _) = Expand($"<Grid {Ns} ColumnDefinitions=\"*,*\"><Grid ColumnDefinitions=\"Auto\" RowDefinitions=\"*\"/></Grid>");
        var r = XDocument.Parse(t).Root!;
        var inner = r.Elements().Single(e => e.Name.LocalName == "Grid");
        Assert.Single(Widths(inner, "ColumnDefinitions", "Width", "ColumnDefinition"));
    }

    [Fact]
    public void NoShorthandMeansNoEdits()
    {
        string src = $"<Grid {Ns}><Grid.ColumnDefinitions><ColumnDefinition/></Grid.ColumnDefinitions></Grid>";
        var (t, _, w) = Expand(src);
        Assert.Equal(src, t);
        Assert.Empty(w);
    }

    [Fact]
    public void NonGridElementsWithSameAttributeAreIgnored()
    {
        string src = $"<StackPanel {Ns} ColumnDefinitions=\"*\"/>";
        Assert.Equal(src, Expand(src).Text);
    }

    [Fact]
    public void NormalizesAutoAndOneStar()
    {
        var (t, _, _) = Expand($"<Grid {Ns} ColumnDefinitions=\"auto, 1*, 1.5*\"/>");
        Assert.Equal(new[] { "Auto", "*", "1.5*" }, Widths(XDocument.Parse(t).Root!, "ColumnDefinitions", "Width", "ColumnDefinition"));
    }

    [Fact]
    public void SpaceSeparated()
    {
        var (t, _, _) = Expand($"<Grid {Ns} RowDefinitions=\"Auto * 2*\"/>");
        Assert.Equal(3, Widths(XDocument.Parse(t).Root!, "RowDefinitions", "Height", "RowDefinition").Count);
    }

    [Fact]
    public void SourceMapInsideGeneratedTextPointsToTheAttribute()
    {
        string src = $"<Grid {Ns} Margin=\"3\" ColumnDefinitions=\"*,*\"><Button/></Grid>";
        var (t, map, _) = Expand(src);
        int attr = src.IndexOf("ColumnDefinitions=", StringComparison.Ordinal);
        int gen = t.IndexOf("<ColumnDefinition ", StringComparison.Ordinal);
        Assert.Equal(attr, map.ToOriginal(gen));
        Assert.Equal(attr, map.ToOriginal(gen + 10));
    }

    [Fact]
    public void SourceMapAfterGeneratedTextIsExact()
    {
        string src = $"<Grid {Ns} ColumnDefinitions=\"*,*\"><Button Content=\"x\"/></Grid>";
        var (t, map, _) = Expand(src);
        int pT = t.IndexOf("<Button", StringComparison.Ordinal), pS = src.IndexOf("<Button", StringComparison.Ordinal);
        Assert.Equal(pS, map.ToOriginal(pT));
        Assert.Equal(src.Length - 1, map.ToOriginal(t.Length - 1));
        Assert.Equal(src.IndexOf("Margin", StringComparison.Ordinal) < 0 ? src.IndexOf("</Grid>", StringComparison.Ordinal) : -1, map.ToOriginal(t.IndexOf("</Grid>", StringComparison.Ordinal)));
    }

    [Fact]
    public void SourceMapForSelfClosingGrid()
    {
        string src = $"<Grid {Ns} ColumnDefinitions=\"*,*\"/>";
        var (t, map, _) = Expand(src);
        Assert.Equal(src.IndexOf("ColumnDefinitions=", StringComparison.Ordinal), map.ToOriginal(t.IndexOf("<Grid.ColumnDefinitions", StringComparison.Ordinal)));
    }

    [Fact]
    public void CoexistsWithUidInjectionAtTheSamePlace()
    {
        string src = $"<Grid {Ns} ColumnDefinitions=\"*,*\"><Button/></Grid>";
        var (t, _, w) = Expand(src, (n, edits) => { if (n.Local == "Grid") edits.Add(new Edit(n.NameEnd, 0, " Uid=\"kk1\"")); });
        var r = XDocument.Parse(t).Root!;
        Assert.Equal("kk1", (string?)r.Attribute("Uid"));
        Assert.Empty(w);
    }

    [Fact]
    public void MultiLineAttributes()
    {
        string src = $"<Grid {Ns}\n      ColumnDefinitions=\"Auto,\n                         *\"\n      RowDefinitions=\"*\">\n</Grid>";
        var (t, _, _) = Expand(src);
        var r = XDocument.Parse(t).Root!;
        Assert.Equal(2, Widths(r, "ColumnDefinitions", "Width", "ColumnDefinition").Count);
    }

    [Fact]
    public void EntityEncodedValue()
    {
        var (t, _, _) = Expand($"<Grid {Ns} ColumnDefinitions=\"Auto&#44;*\"/>".Replace("&#44;", "&#x2C;"));
        // numeric character references are not decoded by the scanner's XmlText.Decode: the value is invalid → dropped with a warning, never an error
        XDocument.Parse(t);
    }

    [Fact]
    public void ManyGridsStayWellFormed()
    {
        var sb = new System.Text.StringBuilder($"<StackPanel {Ns}>");
        for (int i = 0; i < 50; i++) sb.Append($"<Grid ColumnDefinitions=\"*,{i + 1}\" RowDefinitions=\"Auto\"><Button/></Grid>");
        sb.Append("</StackPanel>");
        var (t, _, w) = Expand(sb.ToString());
        Assert.Equal(50, XDocument.Parse(t).Root!.Elements().Count(e => e.Elements().Any(c => c.Name.LocalName == "Grid.ColumnDefinitions")));
        Assert.Empty(w);
    }
}
