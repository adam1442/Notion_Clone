using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Brushes.Patterns;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Input;
using PaintApp.Core.Presets;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class PresetTests
{
    /// <summary>A parameter written "by a plugin": never mentioned in the preset code, yet it must survive a round trip once registered.</summary>
    public sealed class TinyGrain : BrushParameter<TinyGrain>
    {
        public override int Order => 999;

        public float Amount { get; set => field = Math.Clamp(value, 0f, 1f); }

        public DynamicValue Control { get; private set; } = new();

        public override TinyGrain Clone() { TinyGrain c = base.Clone(); c.Control = Control.Clone(); return c; }

        public override void Apply(ref DabDraft dab, in DabContext context) { }
    }

    private static readonly IReadOnlySet<string> SkipBrush = new HashSet<string> { nameof(BrushSettings.Parameters) };

    /// <summary>Every group of the engine with non-default values.</summary>
    private static BrushSettings Rich()
    {
        var b = new BrushSettings
        {
            Diameter = 34, Hardness = 0.6f, Spacing = 0.3f, Opacity = 0.8f, Flow = 0.7f, Color = new Vector4(0.2f, 0.4f, 0.6f, 1f),
            PressureControlsSize = true, MinSizeFraction = 0.2f, PressureCurve = new PressureCurve(2f),
        };
        b.Parameters.Set(new TipShape { Enabled = true, Kind = TipKind.Image, Image = TipMask.FromFunction(16, (u, v) => Math.Clamp(u * (1f - v) * 2f, 0f, 1f)), Roundness = 0.8f, AngleDegrees = 25f, FlipX = true });

        ShapeDynamics sd = b.Get<ShapeDynamics>();
        sd.Enabled = true;
        sd.Size.Control = ControlSource.Pressure;
        sd.Size.Jitter = 0.3f;
        sd.Size.Curve = ResponseCurve.Gamma(2f);
        sd.Angle.Jitter = 0.5f;
        sd.FlipXJitter = true;

        Scattering sc = b.Get<Scattering>();
        sc.Enabled = true; sc.Scatter = 2f; sc.BothAxes = true; sc.Count = 3; sc.CountJitter = 0.4f;

        ColorDynamics cd = b.Get<ColorDynamics>();
        cd.Enabled = true; cd.BackgroundR = 1f; cd.HueJitter = 0.1f; cd.Purity = 0.3f; cd.PerTip = false; cd.ForegroundBackground.Jitter = 0.5f;

        TransferDynamics tr = b.Get<TransferDynamics>();
        tr.Enabled = true; tr.Flow.Jitter = 0.3f; tr.Opacity.Jitter = 0.4f; tr.Opacity.Minimum = 0.2f;

        TextureBrush tx = b.Get<TextureBrush>();
        tx.Enabled = true; tx.Preset = TexturePreset.Weave; tx.Scale = 2f; tx.Depth = 0.6f; tx.Mode = TextureMode.Subtract; tx.Invert = true;

        DualBrush du = b.Get<DualBrush>();
        du.Enabled = true; du.Count = 2; du.Size = 0.3f; du.Scatter = 0.5f;

        b.Get<NoiseBrush>().Enabled = true;
        b.Get<WetEdges>().Enabled = true;
        b.Get<BuildUp>().Enabled = true;
        BrushPose pose = b.Get<BrushPose>();
        pose.Enabled = true; pose.OverrideRotation = true; pose.RotationDegrees = 40f;
        return b;
    }

    private static List<Dab> Stroke(BrushSettings brush)
    {
        var session = new StrokeSession();
        var dabs = new List<Dab>();
        session.Begin(new StrokePoint(new Vector2(30, 40), 0.3f), brush, dabs, 99);
        for (int i = 1; i <= 12; i++) session.Extend(new StrokePoint(new Vector2(30 + i * 12, 40 + 10 * MathF.Sin(i)), 0.3f + i * 0.05f), brush, dabs);
        session.End(brush, dabs);
        return dabs;
    }

    private static byte[] Pixels(BrushSettings brush)
    {
        var raster = new CpuStrokeRaster(200, 90);
        raster.Draw(brush, Stroke(brush));
        return raster.ToRgba(Vector3.One);
    }

    // ---- format ----

    [Fact]
    public void RoundTrip_GivesTheSameDabsAndTheSamePixels()
    {
        BrushSettings original = Rich();
        string json = PresetJson.Write(new BrushPreset("Rich", "Test", original));
        PresetLoadResult loaded = PresetJson.Read(json);

        Assert.Empty(loaded.Warnings);
        Assert.Equal("Rich", loaded.Preset.Name);
        Assert.Equal("Test", loaded.Preset.Category);
        Assert.Equal(Stroke(original), Stroke(loaded.Preset.Brush));
        Assert.Equal(Pixels(original), Pixels(loaded.Preset.Brush));
        Assert.Equal(json, PresetJson.Write(loaded.Preset)); // writing again gives the same text
    }

    [Fact]
    public void Writing_IsDeterministic_AndHasTheDocumentedHeader()
    {
        var preset = new BrushPreset("A", "B", Rich());
        Assert.Equal(PresetJson.Write(preset), PresetJson.Write(preset));

        var root = System.Text.Json.Nodes.JsonNode.Parse(PresetJson.Write(preset))!.AsObject();
        Assert.Equal("paintapp.brush-preset", (string)root["format"]!);
        Assert.Equal(1, (int)root["version"]!);
        Assert.Equal(["format", "version", "name", "category", "brush", "parameters"], root.Select(kv => kv.Key));
        Assert.NotNull(root["parameters"]!["WetEdges"]);
        Assert.Null(root["brush"]!["Parameters"]);
    }

    [Fact]
    public void NoGroupAndNoBrushProperty_IsLostBySilence()
    {
        foreach (Type type in ParameterRegistry.All())
            Assert.True(PresetCodec.Skipped(type).Count == 0, $"{type.Name}: {string.Join(", ", PresetCodec.Skipped(type).Select(p => p.Name))}");
        Assert.Empty(PresetCodec.Skipped(typeof(BrushSettings), SkipBrush));
        Assert.True(ParameterRegistry.All().Count >= 11);
    }

    [Fact]
    public void Reading_IsForgivingAboutDetails_ButNotAboutTheFormat()
    {
        const string json = """
            {"format":"paintapp.brush-preset","version":1,"name":"Hand made","category":"Test",
             "brush":{"Diameter":40,"Hardness":0.25,"FutureSetting":7},
             "parameters":{"WetEdges":{"Enabled":true,"Strength":0.5,"Sparkle":1},
                           "NoSuchGroup":{"Enabled":true},
                           "NoiseBrush":{"Enabled":true,"Amount":"loud"},
                           "BuildUp":{"Enabled":true,"Rate":"x"} }}
            """;
        PresetLoadResult r = PresetJson.Read(json);
        BrushSettings b = r.Preset.Brush;

        Assert.Equal(40f, b.Diameter);
        Assert.Equal(0.25f, b.Hardness);
        Assert.Equal(new BrushSettings().Spacing, b.Spacing);            // missing = default
        Assert.Equal(0.5f, b.Parameters.TryGet<WetEdges>()!.Strength);
        Assert.Equal(4, b.Parameters.TryGet<WetEdges>()!.Radius);
        Assert.Equal(0.5f, b.Parameters.TryGet<NoiseBrush>()!.Amount);   // the bad value was skipped, the default stays
        Assert.Contains(r.Warnings, w => w.Contains("NoSuchGroup"));
        Assert.Contains(r.Warnings, w => w.Contains("NoiseBrush.Amount"));
        Assert.Contains(r.Warnings, w => w.Contains("BuildUp.Rate"));

        Assert.Throws<PresetFormatException>(() => PresetJson.Read("not json"));
        Assert.Throws<PresetFormatException>(() => PresetJson.Read("[1]"));
        Assert.Throws<PresetFormatException>(() => PresetJson.Read("""{"format":"other","version":1,"name":"x"}"""));
        Assert.Throws<PresetFormatException>(() => PresetJson.Read("""{"format":"paintapp.brush-preset","version":2,"name":"x"}"""));
        Assert.Throws<PresetFormatException>(() => PresetJson.Read("""{"format":"paintapp.brush-preset","version":1}"""));
    }

    [Fact]
    public void UnknownEnumName_IsAWarning_NotACrash()
    {
        PresetLoadResult r = PresetJson.Read("""{"format":"paintapp.brush-preset","version":1,"name":"x","category":"c","parameters":{"TextureBrush":{"Mode":"Dissolve"}}}""");
        Assert.Contains(r.Warnings, w => w.Contains("Dissolve"));
        Assert.Equal(TextureMode.Multiply, r.Preset.Brush.Parameters.TryGet<TextureBrush>()!.Mode);
    }

    [Fact]
    public void ANewParameter_NeedsNoChangeInThePresetCode()
    {
        var brush = new BrushSettings();
        TinyGrain grain = brush.Get<TinyGrain>();
        grain.Enabled = true; grain.Amount = 0.35f; grain.Control.Jitter = 0.6f;
        string json = PresetJson.Write(new BrushPreset("Plug", "Test", brush));

        Assert.Contains(PresetJson.Read(json).Warnings, w => w.Contains("TinyGrain")); // not registered yet: skipped with a warning

        ParameterRegistry.Register(typeof(TinyGrain));
        PresetLoadResult r = PresetJson.Read(json);
        TinyGrain back = r.Preset.Brush.Parameters.TryGet<TinyGrain>()!;
        Assert.Empty(r.Warnings);
        Assert.True(back.Enabled);
        Assert.Equal(0.35f, back.Amount);
        Assert.Equal(0.6f, back.Control.Jitter);
        Assert.Throws<ArgumentException>(() => ParameterRegistry.Register(typeof(string)));
    }

    // ---- library ----

    [Fact]
    public void Library_SaveReplaceMoveRemove_AndCategories()
    {
        var lib = new PresetLibrary();
        BrushSettings brush = Rich();
        lib.Save("Ink", "Pens", brush);
        lib.Save("Chalk", "Dry", brush);
        lib.Save("Ink", "Pens", new BrushSettings { Diameter = 5 });       // same name + category: replaced
        lib.Save("Loose", " ", brush);                                      // blank category

        Assert.Equal(3, lib.Presets.Count);
        Assert.Equal(["Dry", "General", "Pens"], lib.Categories);
        Assert.Equal(5f, lib.InCategory("Pens").Single().Brush.Diameter);

        brush.Diameter = 99;                                                // the library keeps its own copy
        Assert.Equal(34f, lib.InCategory("Dry").Single().Brush.Diameter);

        Assert.True(lib.Move("Loose", "General", "Dry"));
        Assert.False(lib.Move("Missing", "General", "Dry"));
        Assert.Equal(["Chalk", "Loose"], lib.InCategory("Dry").Select(p => p.Name));
        Assert.True(lib.Remove("Chalk", "Dry"));
        Assert.False(lib.Remove("Chalk", "Dry"));
        Assert.Throws<ArgumentException>(() => lib.Save("  ", "x", brush));
    }

    [Fact]
    public void Library_ExportImport_SingleAndBundle()
    {
        var lib = new PresetLibrary();
        lib.Save("One", "A", Rich());
        lib.Save("Two", "B", new BrushSettings { Diameter = 12 });

        string single = PresetLibrary.ExportJson([lib.Presets[0]]);
        Assert.Contains("paintapp.brush-preset\"", single);
        var a = new PresetLibrary();
        Assert.Empty(a.ImportJson(single));
        Assert.Equal("One", a.Presets.Single().Name);

        string bundle = PresetLibrary.ExportJson(lib.Presets);
        Assert.Contains(PresetLibrary.BundleFormat, bundle);
        var b = new PresetLibrary();
        Assert.Empty(b.ImportJson(bundle));
        Assert.Equal(["A", "B"], b.Categories);
        Assert.Equal(Stroke(lib.Presets[0].Brush), Stroke(b.Presets.Single(p => p.Name == "One").Brush));

        Assert.Empty(b.ImportJson(bundle));                                 // importing again replaces, never duplicates
        Assert.Equal(2, b.Presets.Count);
        Assert.Throws<PresetFormatException>(() => b.ImportJson("{ \"hello\": 1 }"));
    }

    [Fact]
    public void Library_Bundle_SkipsABrokenEntry_AndKeepsTheOthers()
    {
        const string bundle = """
            {"format":"paintapp.brush-preset-bundle","version":1,"presets":[
              {"format":"paintapp.brush-preset","version":1,"name":"Good","category":"X"},
              {"format":"paintapp.brush-preset","version":9,"name":"FromTheFuture","category":"X"} ]}
            """;
        var lib = new PresetLibrary();
        IReadOnlyList<string> warnings = lib.ImportJson(bundle);
        Assert.Equal(["Good"], lib.Presets.Select(p => p.Name));
        Assert.Contains(warnings, w => w.Contains("presets[1]"));
    }

    [Fact]
    public void Library_Folder_StaysInsideTheDirectory_AndSurvivesBadFiles()
    {
        string dir = Path.Combine(Path.GetTempPath(), "paintapp-presets-" + Guid.NewGuid().ToString("N"));
        try
        {
            var lib = new PresetLibrary();
            lib.Save("../../evil", "../x", new BrushSettings());
            lib.Save("a/b", "Pens", new BrushSettings());
            lib.Save("a_b", "Pens", new BrushSettings { Diameter = 7 });     // same safe name as "a/b"
            Assert.Equal(3, lib.SaveTo(dir));

            string[] files = Directory.GetFiles(dir, "*", SearchOption.AllDirectories);
            Assert.Equal(3, files.Length);
            Assert.All(files, f => Assert.StartsWith(Path.GetFullPath(dir), Path.GetFullPath(f)));
            Assert.False(Directory.Exists(Path.Combine(dir, "..", "x")));

            File.WriteAllText(Path.Combine(dir, "Pens", "broken" + PresetLibrary.FileSuffix), "{");
            var back = new PresetLibrary();
            IReadOnlyList<string> warnings = back.LoadFrom(dir);
            Assert.Equal(3, back.Presets.Count);
            Assert.Contains(warnings, w => w.Contains("broken"));
            Assert.Contains(back.Presets, p => p.Name == "../../evil" && p.Category == "../x");

            Assert.Empty(new PresetLibrary().LoadFrom(Path.Combine(dir, "does-not-exist")));
        }
        finally
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
        }
    }

    [Fact]
    public void SafeName_NeverReturnsAPath()
    {
        Assert.Equal("_", PresetLibrary.SafeName(""));
        Assert.Equal("__", PresetLibrary.SafeName(".."));   // dots are not allowed, so ".." can never be a path segment
        Assert.DoesNotContain('/', PresetLibrary.SafeName("a/b\\c:d"));
        Assert.Equal("قلم مو 2", PresetLibrary.SafeName("قلم مو 2"));
        Assert.Equal(64, PresetLibrary.SafeName(new string('x', 200)).Length);
    }

    // ---- preview ----

    [Fact]
    public void Preview_IsRepeatable_NotBlank_AndDoesNotTouchTheBrush()
    {
        BrushSettings brush = Rich();
        byte[] a = PresetPreview.RenderRgba(brush, 160, 48);
        byte[] b = PresetPreview.RenderRgba(brush, 160, 48);
        Assert.Equal(160 * 48 * 4, a.Length);
        Assert.Equal(a, b);
        Assert.Contains(a.Where((_, i) => i % 4 == 0), v => v < 250);   // some ink
        Assert.Equal(34f, brush.Diameter);

        byte[] other = PresetPreview.RenderRgba(new BrushSettings { Diameter = 6, Hardness = 1f }, 160, 48);
        Assert.NotEqual(a, other);

        BrushSettings loaded = PresetJson.Read(PresetJson.Write(new BrushPreset("x", "y", brush))).Preset.Brush;
        Assert.Equal(a, PresetPreview.RenderRgba(loaded, 160, 48));
    }

    [Fact]
    public void Selector_AcceptsALoadedPreset_WithProtectTexture()
    {
        BrushSettings preset = PresetJson.Read(PresetJson.Write(new BrushPreset("x", "y", Rich()))).Preset.Brush;
        var selector = new BrushSelector(new BrushSettings()) { ProtectTexture = true };
        selector.Current.Parameters.Set(new TextureBrush { Enabled = true, Preset = TexturePreset.Dots, Scale = 3f });

        TextureBrush t = selector.Select(preset).Parameters.TryGet<TextureBrush>()!;
        Assert.Equal(TexturePreset.Dots, t.Preset);
        Assert.Equal(3f, t.Scale);
        Assert.Equal(0.6f, t.Depth);
    }
}
