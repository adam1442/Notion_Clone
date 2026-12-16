using System.Numerics;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Brushes.Smudge;

/// <summary>
/// CPU reference smudge for ONE stroke (one lane: do not feed it the mirrored copies of symmetry or scattered copies, they would share one finger).
/// Feed it the dabs of <c>StrokeSession</c> in order; call <see cref="Finish"/> once at pointer-up.
///
/// How it works (our design):
///  * a "finger" buffer, <c>carry</c>, is a square window of premultiplied float pixels always centered on the current dab's integer center (so it travels with the finger; the rounding error against the true position stays below one pixel);
///    carry[o] is the paint at offset o from the finger;
///  * the first dab only picks up (it fills carry from the layer, or with the brush color when FingerPainting is on);
///  * every later dab, for each pixel under the tip: canvas' = Mix(canvas, carry[o], a); carry[o] = Mix(carry[o], canvas, w) (see <see cref="SmudgeMath"/>);
///  * each pixel depends only on the canvas pixel and the carry cell at the same place, so the CPU needs no second copy of the canvas
///    (the GPU does: a shader must not read the texture it draws into).
/// Pixels are kept as float in 64x64 tiles for the whole stroke: with RGBA8 every small deposit would round back to the old value and light
/// smudges would do nothing (the test <c>EightBitRounding_KillsLightSmudges</c> shows it). The layer is written as RGBA8 after each dab
/// for display; the float tiles stay the truth. The first touch of a tile also remembers its original bytes, which gives Undo for free.
/// </summary>
public sealed class SmudgeEngine
{
    public const int TileSize = 64;

    private readonly ILayerSurface _surface;
    private readonly SurfaceRowOrder _rowOrder;
    private readonly SmudgeBrush _smudge;
    private readonly float _hardness;
    private readonly TipKind _kind;
    private readonly TipMask? _image;
    private readonly Vector4 _finger;
    private readonly int _radius;
    private readonly bool _quantizeEachDab;
    private readonly Dictionary<(int X, int Y), Tile> _tiles = [];
    private readonly PixelRect _canvas;

    private Vector4[]? _carry;
    private Vector2 _last;

    /// <param name="surface">The layer being smudged. It is read lazily, tile by tile.</param>
    /// <param name="brush">Its <see cref="SmudgeBrush"/> group must be enabled; the engine keeps its own copy of the settings.</param>
    /// <param name="rowOrder">Row order of <paramref name="surface"/> (CPU: top first; GPU read-back: bottom first).</param>
    /// <param name="quantizeEachDab">Only for the lesson's comparison test: round every pixel to RGBA8 after each dab, like a naive implementation.</param>
    public SmudgeEngine(ILayerSurface surface, BrushSettings brush, SurfaceRowOrder rowOrder = SurfaceRowOrder.TopFirst, bool quantizeEachDab = false)
    {
        ArgumentNullException.ThrowIfNull(surface);
        ArgumentNullException.ThrowIfNull(brush);
        SmudgeBrush? settings = brush.Parameters.TryGet<SmudgeBrush>();
        if (settings is not { Enabled: true }) throw new ArgumentException("The brush has no enabled SmudgeBrush group.", nameof(brush));

        _surface = surface;
        _rowOrder = rowOrder;
        _smudge = settings.Clone();
        _hardness = brush.Hardness;
        TipShape? tip = brush.Parameters.TryGet<TipShape>();
        _kind = tip?.Kind ?? TipKind.Round;
        _image = tip?.Image;
        _finger = new Vector4(brush.Color.X * brush.Color.W, brush.Color.Y * brush.Color.W, brush.Color.Z * brush.Color.W, brush.Color.W);
        _radius = (int)MathF.Ceiling(brush.Diameter * 0.5f) + 2;
        _quantizeEachDab = quantizeEachDab;
        _canvas = new PixelRect(0, 0, surface.Width, surface.Height);
    }

    /// <summary>Union of everything written so far (empty if nothing changed).</summary>
    public PixelRect Dirty { get; private set; }

    /// <summary>Number of 64x64 tiles loaded (memory: about 80 KB each).</summary>
    public int LoadedTiles => _tiles.Count;

    /// <summary>Processes one dab. Returns the rectangle that changed (empty for the first dab, which only picks up).</summary>
    public PixelRect Apply(in Dab dab)
    {
        var cx = (int)MathF.Floor(dab.Position.X);
        var cy = (int)MathF.Floor(dab.Position.Y);

        if (_carry is null)
        {
            Begin(cx, cy);
            _last = dab.Position;
            return PixelRect.Empty;
        }

        float k = SmudgeMath.StepFactor(Vector2.Distance(dab.Position, _last), dab.Diameter, _smudge.ReferenceSpacing);
        _last = dab.Position;
        if (k <= 0f) return PixelRect.Empty;

        float strength = Math.Clamp(_smudge.Strength * dab.Flow, 0f, 1f);
        int side = 2 * _radius + 1;
        var window = new PixelRect(cx - _radius, cy - _radius, side, side); // follows the finger: carry[o] is paint at offset o from the CURRENT center
        PixelRect rect = dab.Bounds.Intersect(_canvas).Intersect(window);
        if (rect.IsEmpty) return PixelRect.Empty;

        for (int y = rect.Y; y < rect.Bottom; y++)
        {
            for (int x = rect.X; x < rect.Right; x++)
            {
                float m = TipMath.Coverage(in dab, _kind, _hardness, _image, new Vector2(x + 0.5f, y + 0.5f));
                if (m <= 0f) continue;

                float deposit = SmudgeMath.Deposit(m, strength, k);
                float pickup = SmudgeMath.Pickup(m, strength, k);
                int i = (y - window.Y) * side + (x - window.X);
                Vector4 old = Get(x, y);
                Vector4 carried = _carry[i];

                if (deposit > 0f) Set(x, y, SmudgeMath.Mix(old, carried, deposit));
                if (pickup > 0f) _carry[i] = SmudgeMath.Mix(carried, old, pickup);
            }
        }

        Flush(rect);
        Dirty = Dirty.Union(rect);
        return rect;
    }

    /// <summary>
    /// Ends the stroke. Returns the undo step (before/after bytes of <see cref="Dirty"/>, already applied) or null when nothing changed.
    /// </summary>
    public IHistoryCommand? Finish(string name = "Smudge")
    {
        if (Dirty.IsEmpty) return null;

        byte[] after = ReadTopFirst(Dirty);

        // The layer already holds the new pixels, so "before" = a copy of it with every loaded tile's original bytes laid over it.
        byte[] before = (byte[])after.Clone();
        foreach (Tile tile in _tiles.Values)
        {
            PixelRect part = tile.Rect.Intersect(Dirty);
            for (int y = part.Y; y < part.Bottom; y++)
            {
                int from = ((y - tile.Rect.Y) * tile.Rect.Width + (part.X - tile.Rect.X)) * 4;
                int to = ((y - Dirty.Y) * Dirty.Width + (part.X - Dirty.X)) * 4;
                Buffer.BlockCopy(tile.Original, from, before, to, part.Width * 4);
            }
        }

        return new PixelPatchCommand(name, _surface, Dirty,
            PixelRows.Convert(before, Dirty.Width, Dirty.Height, _rowOrder),
            PixelRows.Convert(after, Dirty.Width, Dirty.Height, _rowOrder));
    }

    private void Begin(int cx, int cy)
    {
        int side = 2 * _radius + 1;
        _carry = new Vector4[side * side];
        for (int j = 0; j < side; j++)
        {
            for (int i = 0; i < side; i++)
            {
                int x = cx - _radius + i;
                int y = cy - _radius + j;
                if (_smudge.FingerPainting) _carry[j * side + i] = _finger;
                else if (x >= 0 && y >= 0 && x < _canvas.Width && y < _canvas.Height) _carry[j * side + i] = Get(x, y);
            }
        }
    }

    private Vector4 Get(int x, int y)
    {
        Tile t = TileAt(x, y);
        return t.Pixels[(y - t.Rect.Y) * t.Rect.Width + (x - t.Rect.X)];
    }

    private void Set(int x, int y, Vector4 value)
    {
        Tile t = TileAt(x, y);
        if (_quantizeEachDab) value = Quantize(value);
        t.Pixels[(y - t.Rect.Y) * t.Rect.Width + (x - t.Rect.X)] = value;
    }

    private static Vector4 Quantize(Vector4 v) =>
        new(CpuLayerSurface.ToByte(v.X) / 255f, CpuLayerSurface.ToByte(v.Y) / 255f, CpuLayerSurface.ToByte(v.Z) / 255f, CpuLayerSurface.ToByte(v.W) / 255f);

    private Tile TileAt(int x, int y)
    {
        (int, int) key = (x / TileSize, y / TileSize);
        if (_tiles.TryGetValue(key, out Tile? tile)) return tile;

        var rect = new PixelRect(key.Item1 * TileSize, key.Item2 * TileSize,
            Math.Min(TileSize, _surface.Width - key.Item1 * TileSize), Math.Min(TileSize, _surface.Height - key.Item2 * TileSize));
        byte[] bytes = ReadTopFirst(rect);
        tile = new Tile(rect, bytes);
        for (int i = 0; i < tile.Pixels.Length; i++)
            tile.Pixels[i] = new Vector4(bytes[i * 4], bytes[i * 4 + 1], bytes[i * 4 + 2], bytes[i * 4 + 3]) / 255f;
        _tiles[key] = tile;
        return tile;
    }

    /// <summary>Writes the float pixels of <paramref name="rect"/> to the layer as RGBA8.</summary>
    private void Flush(PixelRect rect)
    {
        var bytes = new byte[rect.Width * rect.Height * 4];
        for (int y = 0; y < rect.Height; y++)
        {
            for (int x = 0; x < rect.Width; x++)
            {
                Vector4 p = Get(rect.X + x, rect.Y + y);
                int i = (y * rect.Width + x) * 4;
                bytes[i] = CpuLayerSurface.ToByte(p.X);
                bytes[i + 1] = CpuLayerSurface.ToByte(p.Y);
                bytes[i + 2] = CpuLayerSurface.ToByte(p.Z);
                bytes[i + 3] = CpuLayerSurface.ToByte(p.W);
            }
        }

        _surface.WritePixels(rect, PixelRows.Convert(bytes, rect.Width, rect.Height, _rowOrder));
    }

    private byte[] ReadTopFirst(PixelRect rect) =>
        PixelRows.Convert(_surface.ReadPixels(rect), rect.Width, rect.Height, _rowOrder);

    private sealed class Tile(PixelRect rect, byte[] original)
    {
        public PixelRect Rect { get; } = rect;

        /// <summary>RGBA8 premultiplied, top row first, as the layer had it when the tile was first touched.</summary>
        public byte[] Original { get; } = original;

        public Vector4[] Pixels { get; } = new Vector4[rect.Width * rect.Height];
    }
}
