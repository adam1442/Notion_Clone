using System.Diagnostics;
using System.Diagnostics.CodeAnalysis;
using System.Numerics;
using System.Text;
using PaintApp.Core.App;
using PaintApp.Core.Artboards;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Canvas;
using PaintApp.Core.Compositing;
using PaintApp.Core.Display;
using PaintApp.Core.Documents;
using PaintApp.Core.Export;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Perf;
using PaintApp.Core.Threading;
using PaintApp.Core.Transforms;

namespace PaintApp.Core.Diagnostics;

public sealed record SelfCheckResult(string Id, string Lessons, string Title, bool Passed, string Detail, long Milliseconds);

public sealed record SelfCheckReport(string SurfaceName, IReadOnlyList<SelfCheckResult> Results)
{
    public bool AllPassed => Results.All(r => r.Passed);

    public int Failed => Results.Count(r => !r.Passed);

    public string ToText()
    {
        var sb = new StringBuilder();
        sb.AppendLine($"PaintApp self-check — surface: {SurfaceName} — {Results.Count - Failed}/{Results.Count} passed");
        foreach (SelfCheckResult r in Results)
            sb.AppendLine($"[{(r.Passed ? "PASS" : "FAIL")}] {r.Id} (lessons {r.Lessons}) {r.Title} — {r.Detail} [{r.Milliseconds} ms]");
        return sb.ToString();
    }
}

/// <summary>One registered check. To add a check, add one <see cref="SelfCheck.Checks"/> line; the runner, the menu and the report need no change.</summary>
public sealed record SelfCheckItem(string Id, string Lessons, string Title, Func<ILayerSurfaceFactory, string> Run);

/// <summary>
/// Lesson 35b: a small, deterministic, in-process proof that the CORE pieces taught so far work on THIS machine with THIS surface kind.
/// It does not touch WPF, OpenGL or a stylus, so a PASS says nothing about the window (see <see cref="ManualChecklist"/>), and it is not a
/// replacement for the unit tests: each check is one end-to-end example. A check passes by returning a detail string; it fails by throwing.
/// </summary>
public static class SelfCheck
{
    private const int Size = 200;
    private static readonly PixelRect All = new(0, 0, Size, Size);

    public static IReadOnlyList<SelfCheckItem> Checks { get; } =
    [
        new("surface-golden", "35", "Tiled surface and dense surface give the same stroke", _ => SurfaceGolden()),
        new("determinism", "4, 10", "Same seed ⇒ same pixels; another seed ⇒ different scatter", _ => Determinism()),
        new("undo-redo", "26", "Undo erases a stroke, Redo brings back the same pixels", Undo),
        new("save-open", "19", "Save then Open gives the same layer pixels", SaveOpen),
        new("blend", "18", "Multiply by white and Screen with black keep the backdrop", _ => Blend()),
        new("png-crc", "25", "CRC-32 of '123456789' is 0xCBF43926 (PNG chunk checksum)", _ => PngCrc()),
        new("mirror", "30, 32c", "A Vertical-mirror stroke is symmetric around the middle", _ => Mirror()),
        new("worker", "34", "The background worker paints the same pixels as the direct runner", _ => Worker()),
        new("infinite", "36", "A stroke at negative coordinates, Undo/Redo and PNG export of the content", _ => InfiniteSheet()),
        new("sheet-file", "36b", "A sheet saved to .paintsheet and read back is identical; a damaged byte is refused", _ => SheetRoundTrip()),
        new("paintdoc-v3", "36c", "A .paintdoc (version 3) stores only the non-empty tiles, reads back identical, and is smaller than the dense file", PaintdocV3),
        new("canvas-grow", "37", "Free artboards grow the canvas (also to the left/top), keep the pixels, and Undo/Redo give the exact sizes back", CanvasGrow),
        new("distort-warp", "41", "Perspective, Distort and Warp each make ONE undo step; Undo and Redo give the exact bytes back (preview included)", DistortWarp),
        new("pen-controls", "43", "Initial Direction freezes the tip angle, Direction follows the turn, the wheel scales the size, and a registered extra source works without touching the engine", _ => PenControls()),
        new("perf-lab", "42", "The performance lab repeats exactly, stays inside its allocation budget, and its baseline comparison catches a doctored baseline", _ => PerfLab()),
    ];

    public static SelfCheckReport Run(ILayerSurfaceFactory surfaces, string? onlyId = null) =>
        Run(surfaces, Checks.Where(item => onlyId is null || item.Id == onlyId));

    /// <summary>Runs the given checks (tests use this to prove that a failing or throwing check is reported, not thrown).</summary>
    public static SelfCheckReport Run(ILayerSurfaceFactory surfaces, IEnumerable<SelfCheckItem> items)
    {
        var results = new List<SelfCheckResult>();
        foreach (SelfCheckItem item in items)
        {
            var watch = Stopwatch.StartNew();
            try
            {
                string detail = item.Run(surfaces);
                results.Add(new SelfCheckResult(item.Id, item.Lessons, item.Title, true, detail, watch.ElapsedMilliseconds));
            }
            catch (Exception ex)
            {
                results.Add(new SelfCheckResult(item.Id, item.Lessons, item.Title, false, $"{ex.GetType().Name}: {ex.Message}", watch.ElapsedMilliseconds));
            }
        }

        return new SelfCheckReport(SurfaceFactories.NameOf(surfaces), results);
    }

    // ───────────── helpers ─────────────

    private sealed class CheckFailed(string message) : Exception(message);

    private static void Require([DoesNotReturnIf(false)] bool condition, string message)
    {
        if (!condition) throw new CheckFailed(message);
    }

    private static StrokePoint[] Path(float x0 = 20f) =>
        [.. Enumerable.Range(0, 30).Select(i => new StrokePoint(new Vector2(x0 + i * 2.5f, 100f + 40f * MathF.Sin(i * 0.3f)), 0.4f + 0.6f * (i % 5) / 4f))];

    private static BrushSettings Brush(bool scatter)
    {
        var brush = new BrushSettings { Diameter = 14f, Hardness = 0.6f, Spacing = 0.25f, Color = new Vector4(0.9f, 0.2f, 0.1f, 1f) };
        if (scatter)
        {
            var s = brush.Get<Scattering>();
            s.Enabled = true;
            s.Scatter = 2f;
            s.Count = 2;
        }

        return brush;
    }

    private static (byte[] Pixels, StrokeOutcome Outcome) Paint(ILayerSurface surface, bool scatter, ulong seed, MirrorPreset mirror = MirrorPreset.Off, float x0 = 20f)
    {
        var layer = new Layer(Guid.NewGuid(), "check", surface);
        StrokePoint[] points = Path(x0);
        var runner = new CpuStrokeRunner();
        MirrorSetup.Apply(runner.Assist, mirror, Size, Size);
        StrokeCommitStatus status = runner.Begin(layer, Brush(scatter), points[0], null, seed);
        Require(status == StrokeCommitStatus.Committed, $"Begin returned {status}");
        runner.Extend(points[1..]);
        StrokeOutcome outcome = runner.End();
        return (surface.ReadPixels(All), outcome);
    }

    private static int Painted(byte[] rgba) => Enumerable.Range(0, rgba.Length / 4).Count(i => rgba[i * 4 + 3] != 0);

    // ───────────── checks ─────────────

    private static string SurfaceGolden()
    {
        (byte[] dense, _) = Paint(new CpuLayerSurface(Size, Size), true, 5);
        var tiled = new TiledSurface(Size, Size, 32);
        (byte[] actual, _) = Paint(tiled, true, 5);
        Require(Painted(dense) > 100, "the reference stroke painted almost nothing");
        Require(dense.AsSpan().SequenceEqual(actual), "tiled and dense pixels differ");
        return $"{Painted(dense)} painted pixels; tiled surface owns {tiled.AllocatedTiles}/{tiled.TileColumns * tiled.TileRows} tiles";
    }

    private static string Determinism()
    {
        (byte[] a, _) = Paint(new CpuLayerSurface(Size, Size), true, 7);
        (byte[] b, _) = Paint(new CpuLayerSurface(Size, Size), true, 7);
        (byte[] c, _) = Paint(new CpuLayerSurface(Size, Size), true, 8);
        Require(a.AsSpan().SequenceEqual(b), "seed 7 twice gave different pixels");
        Require(!a.AsSpan().SequenceEqual(c), "seed 7 and seed 8 gave identical scatter");
        return "seed 7 = seed 7, seed 7 ≠ seed 8";
    }

    private static string Undo(ILayerSurfaceFactory surfaces)
    {
        ILayerSurface surface = surfaces.Create(Size, Size);
        (byte[] painted, StrokeOutcome outcome) = Paint(surface, false, 3);
        Require(outcome.Command is not null, "the stroke produced no history command");
        outcome.Command.Undo();
        Require(surface.ReadPixels(All).All(v => v == 0), "Undo did not restore the empty layer");
        outcome.Command.Redo();
        Require(surface.ReadPixels(All).AsSpan().SequenceEqual(painted), "Redo did not restore the stroke");
        return "undo → empty, redo → identical";
    }

    private static string SaveOpen(ILayerSurfaceFactory surfaces)
    {
        string dir = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "paintapp-selfcheck-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            DocumentSession session = DocumentSession.New(new CanvasSize(Size, Size), surfaces);
            var layer = (Layer)session.Document.Tree.Root.Children[0];
            (byte[] painted, _) = Paint(layer.Surface, true, 2);
            session.Dirty.MarkDirty();
            string path = System.IO.Path.Combine(dir, "check.paintdoc");
            session.SaveAsync(path, SurfaceRowOrder.TopFirst).GetAwaiter().GetResult();

            (DocumentSession reopened, IReadOnlyList<string> warnings) = DocumentSession.Open(path, surfaces);
            Require(warnings.Count == 0, "Open reported warnings: " + string.Join("; ", warnings));
            var back = (Layer)reopened.Document.Tree.Root.Children[0];
            Require(back.Surface.ReadPixels(All).AsSpan().SequenceEqual(painted), "the reopened layer differs");
            return $"{new FileInfo(path).Length} bytes on disk";
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    private static string Blend()
    {
        var backdrop = new Vector4(0.2f, 0.4f, 0.6f, 1f);
        Vector4 multiply = PixelCompositor.Composite(BlendMode.Multiply, new Vector4(1, 1, 1, 1), backdrop);
        Vector4 screen = PixelCompositor.Composite(BlendMode.Screen, new Vector4(0, 0, 0, 1), backdrop);
        Require(Vector4.Distance(multiply, backdrop) < 1e-4f, $"Multiply by white changed the backdrop: {multiply}");
        Require(Vector4.Distance(screen, backdrop) < 1e-4f, $"Screen with black changed the backdrop: {screen}");
        return "both identities hold within 1e-4";
    }

    private static string PngCrc()
    {
        uint crc = Crc32.Compute("123456789"u8);
        Require(crc == 0xCBF43926u, $"got 0x{crc:X8}");
        return "0xCBF43926";
    }

    private static string Mirror()
    {
        var surface = new CpuLayerSurface(Size, Size);
        (byte[] px, _) = Paint(surface, false, 4, MirrorPreset.Vertical, x0: 15f);
        int left = 0, right = 0, worst = 0;
        for (int y = 0; y < Size; y++)
        for (int x = 0; x < Size / 2; x++)
        {
            int a = px[(y * Size + x) * 4 + 3];
            int b = px[(y * Size + (Size - 1 - x)) * 4 + 3];
            if (a != 0) left++;
            if (b != 0) right++;
            worst = Math.Max(worst, Math.Abs(a - b));
        }

        Require(left > 100 && right > 100, $"a half is (nearly) empty: left {left}, right {right}");
        Require(worst <= 2, $"the halves differ by up to {worst} in alpha");
        return $"left {left} px, right {right} px, largest alpha difference {worst}";
    }

    private static string InfiniteSheet()
    {
        var canvas = new Infinite.InfiniteCanvas();
        var viewport = new Vector2(800f, 600f);
        canvas.Camera.Offset = new Vector2(600f, 400f);                       // the screen shows world x −600..200, y −400..200
        var brush = new BrushSettings { Diameter = 16f, Hardness = 0.6f, Spacing = 0.2f, Color = new Vector4(0.8f, 0.1f, 0.2f, 1f) };
        StrokePoint[] points = [.. Enumerable.Range(0, 40).Select(i => new StrokePoint(new Vector2(-500f + i * 8f, -300f + 40f * MathF.Sin(i * 0.3f)), 1f))];

        Require(canvas.BeginStroke(brush, points[0], viewport, seed: 7) == StrokeCommitStatus.Committed, "the stroke did not start");
        canvas.ExtendStroke(points.Skip(1));
        Require(canvas.EndStroke().Command is not null, "the stroke produced no undo step");

        PixelRect content = canvas.ContentBounds();
        Require(!content.IsEmpty && content.X < 0 && content.Y < 0, $"content bounds {content} should lie at negative coordinates");
        byte[] painted = canvas.Surface.ReadPixels(content);

        canvas.Camera.Offset = new Vector2(-9000f, 5000f);                    // undo must not depend on where the camera is
        Require(canvas.Undo() && canvas.ContentBounds().IsEmpty && canvas.Surface.AllocatedTiles == 0, "Undo did not empty the plane");
        Require(canvas.Redo() && canvas.Surface.ReadPixels(content).AsSpan().SequenceEqual(painted), "Redo did not restore the same pixels");

        byte[]? png = canvas.ExportPng(Infinite.ExportArea.Content);
        Require(png is not null, "export returned nothing");
        DecodedImage image = PngDecoder.Decode(png);
        Require(image.Width == content.Width && image.Height == content.Height, $"PNG is {image.Width}×{image.Height}, content is {content.Width}×{content.Height}");
        return $"content {content.Width}×{content.Height} at ({content.X}, {content.Y}), {canvas.Surface.AllocatedTiles} tiles, PNG {png.Length} bytes";
    }

    private static string SheetRoundTrip()
    {
        var canvas = new Infinite.InfiniteCanvas();
        canvas.Surface.Fill(new PixelRect(-300, -200, 40, 30), new Vector4(0.2f, 0.7f, 0.3f, 1f));
        canvas.Surface.Fill(new PixelRect(90_000, 70_000, 5, 5), new Vector4(1f, 0f, 0f, 0.5f));
        canvas.Frame = new PixelRect(-50, -50, 400, 300);
        byte[] file = Infinite.SheetFile.Write(canvas);

        Infinite.SheetData back = Infinite.SheetFile.Read(file);
        PixelRect content = canvas.ContentBounds();
        Require(back.Surface.AllocatedTiles == canvas.Surface.AllocatedTiles, "the tile count changed");
        Require(back.Surface.ReadPixels(new PixelRect(-300, -200, 40, 30)).AsSpan().SequenceEqual(canvas.Surface.ReadPixels(new PixelRect(-300, -200, 40, 30))), "pixels changed");
        Require(back.Frame == canvas.Frame, "the frame changed");

        byte[] damaged = (byte[])file.Clone();
        damaged[damaged.Length / 2] ^= 0x40;
        bool refused = false;
        try { Infinite.SheetFile.Read(damaged); }
        catch (Infinite.SheetFormatException) { refused = true; }
        Require(refused, "a damaged file was accepted");
        return $"{file.Length} bytes for {canvas.Surface.AllocatedTiles} tiles spread over {content.Width}×{content.Height} px; one flipped bit refused";
    }

    private static string CanvasGrow(ILayerSurfaceFactory surfaces)
    {
        DocumentSession session = DocumentSession.New(new CanvasSize(300, 200), surfaces);
        PaintDocument doc = session.Document;
        var layer = (Layer)doc.Tree.Root.Children[0];
        var spot = new PixelRect(5, 5, 4, 4);
        layer.Surface.WritePixels(spot, Enumerable.Repeat(new byte[] { 200, 0, 0, 255 }, 16).SelectMany(p => p).ToArray());

        var editor = new FreeArtboardEditor(doc, session.History, surfaces);
        FreeBoardResult left = editor.Add(new PixelRect(-100, 0, 100, 100), "Left");
        Require(left.Ok && left.OffsetX == 100 && left.OffsetY == 0, "a board at x = -100 must give offset 100");
        Require(doc.Size == new CanvasSize(400, 200), $"canvas after the first board is {doc.Size}");
        FreeBoardResult right = editor.Add(new PixelRect(450, 150, 100, 100), "Right");
        Require(right.Ok && doc.Size == new CanvasSize(550, 250), $"canvas after the second board is {doc.Size}");
        Require(doc.Artboards.Count == 2 && left.Board!.Bounds == new PixelRect(0, 0, 100, 100), "the first board must sit at (0, 0) now");
        Require(session.History.UndoCount == 2, $"each free board is ONE undo step, found {session.History.UndoCount}");
        Require(layer.Surface.Width == 550 && layer.Surface.ReadPixels(new PixelRect(105, 5, 1, 1))[0] == 200, "the old pixel must be at (105, 5)");

        session.History.Undo();
        session.History.Undo();
        Require(doc.Size == new CanvasSize(300, 200) && doc.Artboards.Count == 0, $"after two undos the canvas is {doc.Size}");
        Require(layer.Surface.ReadPixels(new PixelRect(5, 5, 1, 1))[0] == 200, "after undo the pixel is back at (5, 5)");
        session.History.Redo();
        session.History.Redo();
        Require(doc.Size == new CanvasSize(550, 250), "redo must give the grown canvas back");
        return $"two boards, canvas 300×200 → 550×250, offset (100, 0), 2 undo steps";
    }

    private static string DistortWarp(ILayerSurfaceFactory surfaces)
    {
        DocumentSession session = DocumentSession.New(new CanvasSize(200, 120), surfaces);
        var layer = (Layer)session.Document.Tree.Root.Children[0];
        var square = new PixelRect(60, 40, 40, 40);
        layer.Surface.WritePixels(square, Enumerable.Repeat(new byte[] { 200, 0, 0, 255 }, square.Width * square.Height).SelectMany(p => p).ToArray());
        var whole = new PixelRect(0, 0, 200, 120);
        byte[] original = layer.Surface.ReadPixels(whole);

        foreach (TransformKind kind in new[] { TransformKind.Perspective, TransformKind.Distort, TransformKind.Warp })
        {
            TransformSession t = TransformSession.Begin(layer.Surface, SurfaceRowOrder.TopFirst, null) ?? throw new CheckFailed("nothing to lift");
            Require(t.SetKind(kind, out _), $"cannot enter {kind}");
            Require(t.PointerDown(58, 38, 1), $"{kind}: the top-left handle (58, 38) was not hit");
            t.PointerMove(72, 38, TransformModifiers.None);
            t.PointerUp();
            Require(t.Commit(session.History, null, out _), $"{kind}: nothing was written");

            byte[] after = layer.Surface.ReadPixels(whole);
            Require(!after.AsSpan().SequenceEqual(original), $"{kind}: the pixels did not change");
            Require(session.History.UndoCount == 1, $"{kind}: expected ONE undo step, found {session.History.UndoCount}");
            Require(session.History.Undo() && layer.Surface.ReadPixels(whole).AsSpan().SequenceEqual(original), $"{kind}: Undo did not give back the original bytes");
            Require(session.History.Redo() && layer.Surface.ReadPixels(whole).AsSpan().SequenceEqual(after), $"{kind}: Redo did not give back the result");
            Require(session.History.Undo(), $"{kind}: final Undo failed");
        }

        return "Perspective, Distort, Warp: one undo step each, exact Undo/Redo";
    }

    private static string PaintdocV3(ILayerSurfaceFactory surfaces)
    {
        var size = new CanvasSize(700, 500);
        var whole = new PixelRect(0, 0, size.Width, size.Height);
        string dir = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "paintapp-selfcheck-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            DocumentSession session = DocumentSession.New(size, surfaces);
            var layer = (Layer)session.Document.Tree.Root.Children[0];
            var a = new PixelRect(10, 10, 20, 20);            // file tile (0, 0)
            var b = new PixelRect(690, 490, 10, 10);          // file tile (2, 1), clipped to 188 × 244 at the canvas corner
            layer.Surface.WritePixels(a, Enumerable.Repeat(new byte[] { 200, 60, 30, 255 }, a.Width * a.Height).SelectMany(p => p).ToArray());
            layer.Surface.WritePixels(b, Enumerable.Repeat(new byte[] { 10, 20, 30, 255 }, b.Width * b.Height).SelectMany(p => p).ToArray());
            byte[] painted = layer.Surface.ReadPixels(whole);
            session.Dirty.MarkDirty();

            string sparsePath = System.IO.Path.Combine(dir, "sparse.paintdoc");
            session.SaveAsync(sparsePath, SurfaceRowOrder.TopFirst).GetAwaiter().GetResult();
            DocumentFileInfo info = DocumentInspector.Inspect(sparsePath);
            Require(info.FileVersion == DocumentFormat.Version, $"the file says version {info.FileVersion}");
            Require(info.TiledSurfaces == 1 && info.StoredTiles == 2, $"expected 1 tiled surface with 2 tiles, found {info.TiledSurfaces} and {info.StoredTiles}");

            string densePath = System.IO.Path.Combine(dir, "dense.paintdoc");
            DocumentFile.Save(densePath, DocumentSnapshot.Capture(session.Document, SurfaceRowOrder.TopFirst, PixelStorage.Dense));
            Require(new FileInfo(sparsePath).Length < new FileInfo(densePath).Length, "the sparse file is not smaller than the dense file");

            foreach (string path in new[] { sparsePath, densePath })
            {
                (DocumentSession reopened, IReadOnlyList<string> warnings) = DocumentSession.Open(path, surfaces);
                Require(warnings.Count == 0, "Open reported warnings: " + string.Join("; ", warnings));
                var back = (Layer)reopened.Document.Tree.Root.Children[0];
                Require(back.Surface.ReadPixels(whole).AsSpan().SequenceEqual(painted), $"{System.IO.Path.GetFileName(path)} read back different pixels");
            }

            return $"{new FileInfo(sparsePath).Length} bytes sparse vs {new FileInfo(densePath).Length} bytes dense; {info.StoredTiles} tiles";
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    private static string PenControls()
    {
        // Two legs: 40 px diagonally down-right (π/4), then 60 px straight down (π/2). The wheel falls from 1 to 0 along the way.
        StrokePoint[] path =
        [
            new(new Vector2(10f, 10f), Wheel: 1f), new(new Vector2(50f, 50f), Wheel: 0.6f), new(new Vector2(50f, 110f), Wheel: 0f),
        ];

        List<Dab> Run(Action<ShapeDynamics> configure)
        {
            var brush = new BrushSettings { Diameter = 12f, Spacing = 0.5f };
            ShapeDynamics sd = brush.Get<ShapeDynamics>();
            sd.Enabled = true;
            configure(sd);
            var dabs = new List<Dab>();
            var walker = new StrokeInterpolator();
            walker.Begin(path[0], brush, dabs, seed: 7);
            for (int i = 1; i < path.Length; i++) walker.Extend(path[i], brush, dabs);
            walker.End();
            return dabs;
        }

        List<Dab> initial = Run(sd => sd.Angle.Control = ControlSource.InitialDirection);
        List<Dab> direction = Run(sd => sd.Angle.Control = ControlSource.Direction);
        Require(initial.Count > 15, $"only {initial.Count} dabs");
        float lockedTo = initial[^1].Angle;
        Require(MathF.Abs(lockedTo - MathF.PI / 4f) < 0.01f, $"Initial Direction gave {lockedTo:0.000} rad, expected π/4");
        Require(initial.Skip(1).All(d => MathF.Abs(d.Angle - lockedTo) < 1e-4f), "Initial Direction changed after the turn");
        Require(MathF.Abs(direction[^1].Angle - MathF.PI / 2f) < 0.01f, $"Direction gave {direction[^1].Angle:0.000} rad on the second leg, expected π/2");

        List<Dab> wheel = Run(sd => { sd.Size.Control = ControlSource.Wheel; sd.Size.Minimum = 0.25f; });
        Require(MathF.Abs(wheel[0].Diameter - 12f) < 1e-3f, $"first dab with wheel 1 has diameter {wheel[0].Diameter}");
        Require(wheel[^1].Diameter < 3.6f && wheel[^1].Diameter >= 3f - 1e-3f, $"last dab has diameter {wheel[^1].Diameter}, expected about 3 (the minimum)");
        for (int i = 1; i < wheel.Count; i++) Require(wheel[i].Diameter <= wheel[i - 1].Diameter + 1e-4f, "the diameter grew while the wheel only fell");
        Require(Run(sd => sd.Angle.Control = ControlSource.InitialDirection).SequenceEqual(initial), "the same seed gave other dabs");

        const ControlSource extra = (ControlSource)200;
        ControlSources.Register(extra, static (in DabContext c, int _) => c.Index % 2 == 0 ? 0.5f : 1f);
        try
        {
            List<Dab> custom = Run(sd => sd.Size.Control = extra);
            Require(custom.Count > 4 && MathF.Abs(custom[0].Diameter - 6f) < 1e-3f && MathF.Abs(custom[1].Diameter - 12f) < 1e-3f, "the registered source did not drive the size");
        }
        finally { ControlSources.Unregister(extra); }

        return $"{initial.Count} dabs; Initial Direction locked at {lockedTo * 180f / MathF.PI:0.0}°, wheel size {wheel[0].Diameter:0.0} → {wheel[^1].Diameter:0.0} px";
    }

    private static string PerfLab()
    {
        var options = new PerfOptions { Warmup = 1, WarmupMs = 0, Iterations = 3, Seed = 1 };
        PerfScenario scenario = PerfCatalog.Find("brush.baseline");
        PerfResult a = PerfRunner.Measure(scenario, options);
        PerfResult b = PerfRunner.Measure(scenario, options);
        Require(a.Checksum == b.Checksum, "the same seed did different work");
        Require(a.Time.Median > 0 && a.BytesPerRun > 0, "the lab measured nothing");
        Require(PerfBudgets.Check([a], PerfBudgets.Default).Count == 0, $"{a.Id} allocated {a.BytesPerRun} bytes per run: over its budget");

        MachineInfo machine = MachineInfo.Capture();
        PerfBaseline baseline = PerfBaseline.FromJson(PerfBaseline.From([a], machine, options.Seed, DateTimeOffset.UtcNow).ToJson());
        Require(!PerfComparer.Compare(baseline, [a], machine).Any(d => d.IsRegression), "a result counts as a regression of itself");

        var doctored = baseline with { Entries = [new BaselineEntry(a.Id, a.Time.Median / 10, a.BytesPerRun / 10, a.Units)] };
        PerfDelta delta = PerfComparer.Compare(doctored, [a], machine).Single();
        Require(delta.Time == TimeVerdict.Slower && delta.Alloc == AllocVerdict.More, $"a baseline ten times better was not flagged ({delta.Time}, {delta.Alloc})");
        return $"{a.Id}: {a.Time.Median:0.0} ms, {a.BytesPerRun / 1024} KiB per run, {a.Units} dabs";
    }

    private static string Worker()
    {
        (byte[] direct, _) = Paint(new CpuLayerSurface(Size, Size), true, 5);

        var surface = new CpuLayerSurface(Size, Size);
        var layer = new Layer(Guid.NewGuid(), "check", surface);
        StrokePoint[] points = Path();
        var scheduler = new ManualUiScheduler();
        using var worker = new StrokeWorker(new CpuStrokeRunner(), new TileGrid(Size, Size), scheduler);
        worker.Begin(layer, Brush(true), points[0], null, seed: 5);
        for (int i = 1; i < points.Length; i += 4) worker.Extend(points[i..Math.Min(points.Length, i + 4)]);
        worker.End();
        Require(worker.FlushToUi(TimeSpan.FromSeconds(20)), "the worker did not finish in 20 s");
        Require(surface.ReadPixels(All).AsSpan().SequenceEqual(direct), "worker pixels differ from the direct runner");
        return "identical to the direct runner";
    }
}
