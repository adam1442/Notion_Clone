using XamlPreviewHost.Rendering;
using Xunit;

namespace XamlPreviewHost.Tests;

public sealed class SourceCatalogTests : IDisposable
{
    private readonly string dir = Directory.CreateTempSubdirectory("kk-src-").FullName;

    public void Dispose() => Directory.Delete(dir, true);

    private string Write(string relative, string text)
    {
        string path = Path.Combine(dir, relative);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
        return path;
    }

    private static SourceTypeInfo T(string type, string assembly, string root, string file = "/x.xaml") =>
        new() { Type = type, Assembly = assembly, Root = root, File = file };

    [Fact]
    public void Finds_by_namespace_and_assembly_and_prefers_the_referring_project()
    {
        var lib = Path.Combine(dir, "Lib");
        var app = Path.Combine(dir, "App");
        var c = new SourceCatalog(new[] { T("Ui.Card", "Lib", lib), T("Ui.Card", "App", app) }, null, new[] { dir });
        Assert.Equal("App", c.Find("clr-namespace:Ui", "Card", app)!.Assembly);
        Assert.Equal("Lib", c.Find("clr-namespace:Ui", "Card", lib)!.Assembly);
        Assert.Equal("Lib", c.Find("clr-namespace:Ui;assembly=Lib", "Card", app)!.Assembly);
        Assert.Null(c.Find("clr-namespace:Ui;assembly=Other", "Card", app));
        Assert.Null(c.Find("clr-namespace:Else", "Card", app));
        Assert.Null(c.Find("http://schemas.microsoft.com/winfx/2006/xaml/presentation", "Card", app));
    }

    [Fact]
    public void Reads_only_inside_project_directories_and_prefers_unsaved_buffers()
    {
        var inside = Write("App/A.xaml", "disk");
        var sibling = Write("AppOther/B.xaml", "secret");
        var root = Path.Combine(dir, "App");
        var c = new SourceCatalog(null, new[] { new SourceBuffer { Path = inside, Text = "buffer" } }, new[] { root });
        Assert.Equal("buffer", c.Read(inside, out _));
        Assert.Null(c.Read(sibling, out var error));
        Assert.Contains("outside", error);
        Assert.Null(c.Read(Path.Combine(root, "..", "AppOther", "B.xaml"), out _));
        Assert.Null(c.Read(Path.Combine(root, "missing.xaml"), out var missing));
        Assert.Contains("does not exist", missing);
    }

    [Fact]
    public void Refuses_oversized_files()
    {
        var big = Write("Big.xaml", new string('x', ExpansionLimits.MaxFileChars + 1));
        var c = new SourceCatalog(null, null, new[] { dir });
        Assert.Null(c.Read(big, out var error));
        Assert.Contains("too large", error);
    }

    [Fact]
    public void Guards_cycles_depth_and_total_size()
    {
        Assert.Null(ExpansionLimits.Check(new[] { "A" }, "B"));
        Assert.Equal("cycle", ExpansionLimits.Check(new[] { "A", "B" }, "A"));
        var deep = Enumerable.Range(0, ExpansionLimits.MaxDepth).Select(i => "T" + i).ToArray();
        Assert.Null(ExpansionLimits.Check(deep[..^1], "next"));
        Assert.Equal("depth", ExpansionLimits.Check(deep, "next"));

        var budget = new ExpansionBudget();
        for (int i = 0; i < ExpansionLimits.MaxInstances; i++) Assert.True(budget.TryTake(1));
        Assert.False(budget.TryTake(1));
        budget.Reset();
        Assert.False(budget.TryTake((int)ExpansionLimits.MaxTotalChars + 1));
    }

    [Fact]
    public void Signature_follows_the_buffers()
    {
        var types = new[] { T("Ui.Card", "App", dir) };
        var a = new SourceCatalog(types, new[] { new SourceBuffer { Path = Path.Combine(dir, "a.xaml"), Text = "1" } }, new[] { dir });
        var b = new SourceCatalog(types, new[] { new SourceBuffer { Path = Path.Combine(dir, "a.xaml"), Text = "2" } }, new[] { dir });
        Assert.NotEqual(a.Signature, b.Signature);
        Assert.Equal("", new SourceCatalog(null, null, new[] { dir }).Signature);
    }
}

public sealed class ThemeRewriterTests
{
    private const string Head = "<ResourceDictionary xmlns=\"http://schemas.microsoft.com/winfx/2006/xaml/presentation\" xmlns:x=\"http://schemas.microsoft.com/winfx/2006/xaml\" xmlns:c=\"clr-namespace:App\">";

    private static string Rewrite(string body, ICollection<string>? dropped = null) => ThemeRewriter.Rewrite(
        Head + body + "</ResourceDictionary>",
        (uri, name) => uri == "clr-namespace:App" && name is "Badge" or "Tag" ? new ThemeRewriter.Target("App." + name, name == "Tag" ? "Button" : "Control") : null,
        (baseName, property) => property is "Background" or "Padding" or "Template" or "IsEnabled",
        dropped);

    [Fact]
    public void Retargets_the_default_style_to_the_base_class_under_a_private_key()
    {
        var r = Rewrite("<Style TargetType=\"{x:Type c:Badge}\"><Setter Property=\"Template\"><Setter.Value><ControlTemplate TargetType=\"c:Badge\"/></Setter.Value></Setter></Style>");
        Assert.DoesNotContain("c:Badge", r);
        Assert.Contains("kkx:Key=\"kk-src:App.Badge\"", r);
        Assert.Equal(2, r.Split("TargetType=\"{x:Type kkw:Control}\"").Length - 1);
    }

    [Fact]
    public void Drops_what_refers_to_properties_of_project_code()
    {
        var dropped = new List<string>();
        var r = Rewrite(
            "<Style TargetType=\"{x:Type c:Badge}\"><Setter Property=\"Caption\" Value=\"a\"/><Setter Property=\"Padding\" Value=\"2\"/>" +
            "<Setter Property=\"Template\"><Setter.Value><ControlTemplate TargetType=\"{x:Type c:Badge}\">" +
            "<Border Background=\"{TemplateBinding Background}\" Tag=\"{TemplateBinding Caption}\"/>" +
            "<ControlTemplate.Triggers><Trigger Property=\"IsActive\" Value=\"True\"/><Trigger Property=\"IsEnabled\" Value=\"False\"/>" +
            "<MultiTrigger><MultiTrigger.Conditions><Condition Property=\"IsActive\" Value=\"True\"/></MultiTrigger.Conditions></MultiTrigger>" +
            "</ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter></Style>", dropped);
        Assert.DoesNotContain("Caption", r);
        Assert.DoesNotContain("IsActive", r);
        Assert.DoesNotContain("<MultiTrigger>", r);
        Assert.Contains("{TemplateBinding Background}", r);
        Assert.Contains("Property=\"IsEnabled\"", r);
        Assert.Contains("Property=\"Padding\"", r);
        Assert.Contains("Caption", dropped);
    }

    [Fact]
    public void Follows_BasedOn_between_source_controls_and_leaves_other_styles_alone()
    {
        var r = Rewrite("<Style TargetType=\"{x:Type c:Tag}\" BasedOn=\"{StaticResource {x:Type c:Badge}}\"/>");
        Assert.Contains("BasedOn=\"{StaticResource kk-src:App.Badge}\"", r);
        Assert.Contains("{x:Type kkw:Button}", r);
        const string other = "<Style TargetType=\"Button\"><Setter Property=\"Caption\" Value=\"a\"/></Style>";
        Assert.Equal(Head + other + "</ResourceDictionary>", Rewrite(other));
    }
}
