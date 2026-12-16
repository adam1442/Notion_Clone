using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dual;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Brushes.Patterns;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Perf;

/// <summary>
/// Lesson 42: every scenario the lab knows. To add one, add ONE <see cref="PerfScenario"/> line to <see cref="All"/>.
/// The "brush.*" rows are the COST MATRIX of the brush engine: the same stroke (same path, same seed, same canvas) with ONE parameter group switched on at a time.
/// A new brush group (lesson 6: "extend by adding a class") gets its cost by adding one variant here.
/// </summary>
public static class PerfCatalog
{
    public const int BrushCanvas = 1024;

    private static Vector4 Orange => new(0.9f, 0.3f, 0.1f, 1f);

    private static BrushSettings BaseBrush() => new() { Diameter = 40f, Hardness = 0.7f, Spacing = 0.15f, Color = Orange };

    private static void Shape(BrushSettings b)
    {
        ShapeDynamics s = b.Get<ShapeDynamics>();
        s.Enabled = true;
        s.Size.Jitter = 0.5f;
        s.Angle.Jitter = 1f;
        s.Roundness.Jitter = 0.5f;
        s.FlipXJitter = true;
    }

    private static void Scatter(BrushSettings b)
    {
        Scattering s = b.Get<Scattering>();
        s.Enabled = true;
        s.Scatter = 2f;
        s.Count = 3;
        s.CountJitter = 0.5f;
        s.BothAxes = true;
    }

    private static void Transfer(BrushSettings b)
    {
        TransferDynamics t = b.Get<TransferDynamics>();
        t.Enabled = true;
        t.Opacity.Jitter = 0.5f;
        t.Flow.Jitter = 0.5f;
    }

    private static void Color(BrushSettings b)
    {
        ColorDynamics c = b.Get<ColorDynamics>();
        c.Enabled = true;
        c.BackgroundR = 0.1f;
        c.BackgroundG = 0.2f;
        c.BackgroundB = 0.9f;
        c.ForegroundBackground.Jitter = 0.5f;
        c.HueJitter = 0.2f;
        c.SaturationJitter = 0.2f;
        c.BrightnessJitter = 0.2f;
        c.PerTip = true;
    }

    private static void Texture(BrushSettings b)
    {
        TextureBrush t = b.Get<TextureBrush>();
        t.Enabled = true;
        t.Preset = TexturePreset.Weave;
        t.Scale = 1f;
        t.Depth = 0.8f;
    }

    private static void Dual(BrushSettings b)
    {
        DualBrush d = b.Get<DualBrush>();
        d.Enabled = true;
        d.Mode = DualMode.Multiply;
        d.Size = 0.3f;
        d.Count = 2;
    }

    private static void Noise(BrushSettings b)
    {
        NoiseBrush n = b.Get<NoiseBrush>();
        n.Enabled = true;
        n.Amount = 0.5f;
    }

    private static void Wet(BrushSettings b)
    {
        WetEdges w = b.Get<WetEdges>();
        w.Enabled = true;
        w.Strength = 0.8f;
        w.Radius = 4;
    }

    private static void Everything(BrushSettings b)
    {
        Shape(b);
        Scatter(b);
        Transfer(b);
        Color(b);
        Texture(b);
        Dual(b);
        Noise(b);
        Wet(b);
    }

    private static PerfScenario BrushRow(string key, string title, Action<BrushSettings> configure) =>
        new("brush." + key, "brush", title, "6-15, 42", seed =>
        {
            BrushSettings brush = BaseBrush();
            configure(brush);
            return new StrokeCase(BrushCanvas, brush, seed, pointCount: 90);
        });

    public static IReadOnlyList<PerfScenario> All { get; } =
    [
        BrushRow("baseline", "Round tip, no dynamics", _ => { }),
        BrushRow("shape-dynamics", "Shape Dynamics: size, angle, roundness, flip jitter", Shape),
        BrushRow("scatter", "Scattering: 3 copies, both axes", Scatter),
        BrushRow("transfer", "Transfer: opacity and flow jitter", Transfer),
        BrushRow("color", "Color Dynamics: FG/BG, hue, saturation, brightness", Color),
        BrushRow("texture", "Texture: weave pattern, each tip", Texture),
        BrushRow("dual", "Dual Brush: multiply, 2 stamps", Dual),
        BrushRow("noise", "Noise", Noise),
        BrushRow("wet-edges", "Wet edges (applied once, at the end of the stroke)", Wet),
        BrushRow("all", "Every group above at once", Everything),
        new PerfScenario("brush.diameter-500", "brush", "One 500 px brush, 12 points, on a 2048² canvas", "32d, 42",
            seed => new StrokeCase(2048, new BrushSettings { Diameter = 500f, Hardness = 0.5f, Spacing = 0.25f, Color = Orange }, seed, pointCount: 12)),
        new PerfScenario("surface.tiled-write-read", "surface", "Write then read 512×512 pixels of a 4096² tiled surface", "35, 42",
            seed => new SurfaceCase(seed)),
        new PerfScenario("file.paintdoc-sparse", "file", "Save a 2048² document with two small strokes (sparse tiles)", "36c, 42",
            seed => new FileCase(seed, PixelStorage.Sparse)),
        new PerfScenario("file.paintdoc-dense", "file", "The same document saved dense (every pixel)", "19, 42",
            seed => new FileCase(seed, PixelStorage.Dense)),
    ];

    public static PerfScenario Find(string id) =>
        All.FirstOrDefault(s => s.Id == id) ?? throw new KeyNotFoundException($"There is no scenario '{id}'.");

    /// <summary>The built-in scenarios plus your own (tests use this to show that a new scenario needs no change anywhere else).</summary>
    public static IReadOnlyList<PerfScenario> With(params PerfScenario[] extra) => [.. All, .. extra];

    internal static long Fnv1a(ReadOnlySpan<byte> bytes)
    {
        ulong hash = 14695981039346656037UL;
        foreach (byte b in bytes) hash = (hash ^ b) * 1099511628211UL;
        return unchecked((long)hash);
    }

    private static Random RandomFor(ulong seed, int salt) => new(unchecked((int)((seed * 2654435761UL) ^ (ulong)salt) & 0x7fffffff));

    // ───────────── cases ─────────────

    /// <summary>One whole stroke (Begin, Extend, End) on a tiled surface, then Undo, so every run starts from the same empty canvas.</summary>
    private sealed class StrokeCase : IPhasedPerfCase
    {
        private readonly TiledSurface _surface;
        private readonly Layer _layer;
        private readonly CpuStrokeRunner _runner = new() { Parallelism = 1 };   // one thread: the allocation counter sees all of it
        private readonly BrushSettings _brush;
        private readonly StrokePoint[] _rest;
        private readonly StrokePoint _first;
        private readonly ulong _seed;

        public StrokeCase(int canvas, BrushSettings brush, ulong seed, int pointCount)
        {
            _surface = new TiledSurface(canvas, canvas, 64);
            _layer = new Layer(Guid.NewGuid(), "perf", _surface);
            _brush = brush;
            _seed = seed;
            StrokePoint[] points = ZigZag(canvas, pointCount, seed);
            _first = points[0];
            _rest = points[1..];

            var dabs = new List<Dab>();                                         // count the dabs once, outside the timed region
            var session = new StrokeSession();
            session.Begin(points[0], brush, dabs, seed);
            foreach (StrokePoint p in _rest) session.Extend(p, brush, dabs);
            session.End(brush, dabs);
            Units = Math.Max(1, dabs.Count);
        }

        public long Units { get; }

        public string UnitName => "dab";

        private static StrokePoint[] ZigZag(int canvas, int count, ulong seed)
        {
            Random rng = RandomFor(seed, 17);
            float phase = seed % 7;
            float margin = canvas * 0.1f, span = canvas - 2 * margin;
            var points = new StrokePoint[count];
            for (int i = 0; i < count; i++)
            {
                float t = i / (float)(count - 1);
                float x = margin + span * t;
                float y = canvas * 0.5f + canvas * 0.3f * MathF.Sin(t * MathF.Tau * 3f + phase) + ((float)rng.NextDouble() - 0.5f) * 4f;
                points[i] = new StrokePoint(new Vector2(x, y), 0.35f + 0.65f * (float)rng.NextDouble());
            }

            return points;
        }

        private StrokeOutcome Paint()
        {
            StrokeCommitStatus status = _runner.Begin(_layer, _brush, _first, null, _seed);
            if (status != StrokeCommitStatus.Committed) throw new InvalidOperationException("The stroke could not start: " + status);
            _runner.Extend(_rest);
            return _runner.End();
        }

        public void Run() => Paint().Command?.Undo();

        /// <summary>Begin / Extend / End / Undo measured one by one with the same <see cref="StrokeMeter"/> the running app uses.</summary>
        public IReadOnlyList<PhaseCost> Phases()
        {
            for (int i = 0; i < 4; i++) Run();                                  // warm up: the numbers below are of optimised code
            var meter = new StrokeMeter();
            var costs = new List<PhaseCost>();

            StrokeMeter.Mark mark = meter.Start();
            StrokeCommitStatus status = _runner.Begin(_layer, _brush, _first, null, _seed);
            if (status != StrokeCommitStatus.Committed) throw new InvalidOperationException("The stroke could not start: " + status);
            Add(costs, "Begin", meter.Finish(mark));

            mark = meter.Start();
            _runner.Extend(_rest);
            Add(costs, "Extend", meter.Finish(mark));

            mark = meter.Start();
            StrokeOutcome outcome = _runner.End();
            Add(costs, "End", meter.Finish(mark));

            mark = meter.Start();
            outcome.Command?.Undo();
            Add(costs, "Undo", meter.Finish(mark));
            return costs;
        }

        private static void Add(List<PhaseCost> costs, string name, StrokeMetrics m) => costs.Add(new PhaseCost(name, m.BusyMs, m.AllocatedBytes));

        public long Checksum()
        {
            StrokeOutcome outcome = Paint();
            long hash = Fnv1a(_surface.ReadPixels(outcome.Dirty)) ^ (outcome.Dirty.Width * 31L + outcome.Dirty.Height);
            outcome.Command?.Undo();
            return hash;
        }

        public void Dispose() { }
    }

    private sealed class SurfaceCase : IPerfCase
    {
        private static readonly PixelRect Area = new(1000, 1500, 512, 512);
        private readonly TiledSurface _surface = new(4096, 4096, 64);
        private readonly byte[] _pixels = new byte[512 * 512 * 4];
        private byte[] _last = [];

        public SurfaceCase(ulong seed) => RandomFor(seed, 3).NextBytes(_pixels);

        public long Units => Area.Width * (long)Area.Height;

        public string UnitName => "px";

        public void Run()
        {
            _surface.WritePixels(Area, _pixels);
            _last = _surface.ReadPixels(Area);
        }

        public long Checksum()
        {
            Run();
            return Fnv1a(_last);
        }

        public void Dispose() { }
    }

    /// <summary>Saving is synchronous here (DocumentFile.Save): the work stays on the calling thread, so the allocation number is complete.</summary>
    private sealed class FileCase : IPerfCase
    {
        private readonly PaintDocument _document;
        private readonly Layer _layer;
        private readonly PixelStorage _storage;
        private readonly string _directory = Path.Combine(Path.GetTempPath(), "paintapp-perf-" + Guid.NewGuid().ToString("N"));
        private readonly string _path;
        private static readonly PixelRect Whole = new(0, 0, 2048, 2048);

        public FileCase(ulong seed, PixelStorage storage)
        {
            _storage = storage;
            Directory.CreateDirectory(_directory);
            _path = Path.Combine(_directory, "perf.paintdoc");
            DocumentSession session = DocumentSession.New(new CanvasSize(2048, 2048), new TiledSurfaceFactory());
            _document = session.Document;
            _layer = (Layer)_document.Tree.Root.Children[0];
            Random rng = RandomFor(seed, 5);
            foreach (PixelRect patch in new[] { new PixelRect(100, 100, 64, 64), new PixelRect(1800, 1700, 64, 64) })
            {
                byte[] data = new byte[patch.Width * patch.Height * 4];
                rng.NextBytes(data);
                for (int i = 3; i < data.Length; i += 4) data[i] = 255;
                _layer.Surface.WritePixels(patch, data);
            }
        }

        public long Units => 1;

        public string UnitName => "file";

        public void Run() => DocumentFile.Save(_path, DocumentSnapshot.Capture(_document, SurfaceRowOrder.TopFirst, _storage));

        public long Checksum() => Fnv1a(_layer.Surface.ReadPixels(Whole));

        public void Dispose()
        {
            try { Directory.Delete(_directory, recursive: true); }
            catch (IOException) { /* a leftover temp folder is not worth failing a measurement */ }
        }
    }
}
