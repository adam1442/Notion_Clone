using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dual;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Patterns;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Preview;

/// <summary>
/// Accumulates dabs like the stroke buffer does: premultiplied color and alpha, "over" blending.
/// Since lesson 12 it also keeps the opacity ceiling per pixel: the Opacity of the last dab that owns the pixel (-1 = none).
///
/// Lesson 31: the three planes are no longer canvas-sized arrays (≈ 20 bytes per canvas pixel: 335 MB at 4096×4096, allocated and zeroed
/// before the first dab). They live in square TILES that are allocated the first time a dab touches them and handed back to a pool by
/// <see cref="Clear"/>. Memory and time now follow the AREA OF THE STROKE, not the canvas. A tile that does not exist reads as
/// "no paint": alpha 0, ceiling −1. The public behavior is unchanged: every pixel still receives the dabs of a batch in the same order,
/// so the result is bit-identical to the flat version (the golden-master tests of lesson 31 pin this down).
/// </summary>
public sealed class CpuStrokeRaster
{
    public const int DefaultTileSize = 64;   // 64×64×(4+12+4) bytes = 80 KB per tile: below the 85 000-byte large-object-heap threshold

    private sealed class Tile
    {
        public readonly float[] Alpha;
        public readonly Vector3[] Premultiplied;
        public readonly float[] Cap;

        public Tile(int pixels)
        {
            Alpha = new float[pixels];
            Premultiplied = new Vector3[pixels];
            Cap = new float[pixels];
            Array.Fill(Cap, -1f);
        }

        public void Reset()
        {
            Array.Clear(Alpha);
            Array.Clear(Premultiplied);
            Array.Fill(Cap, -1f);
        }
    }

    /// <summary>Everything about the brush that is the same for every dab and pixel of one <see cref="Draw"/> call.</summary>
    private readonly record struct DrawContext(
        TipKind Kind, TipMask? Image, float Hardness, Vector3 BrushColor, float BrushAlpha,
        TextureBrush? Texture, bool Textured, bool DualOn, DualParams DualParams, NoiseBrush? Noise, bool NoiseOn);

    private readonly Tile?[] _tiles;
    private readonly Stack<Tile> _pool = new();
    private readonly int _tilesX, _tilesY;
    private IReadOnlyList<IStrokeAlphaFilter> _filters = [];
    private int _filterMargin;   // -1: no filter; int.MaxValue: a filter that needs the whole plane

    public CpuStrokeRaster(int width, int height, int tileSize = DefaultTileSize)
    {
        if (width <= 0 || height <= 0) throw new ArgumentOutOfRangeException(nameof(width), "The size must be positive.");
        if (tileSize < 1) throw new ArgumentOutOfRangeException(nameof(tileSize));
        Width = width;
        Height = height;
        TileSize = tileSize;
        _tilesX = (width + tileSize - 1) / tileSize;
        _tilesY = (height + tileSize - 1) / tileSize;
        _tiles = new Tile?[checked(_tilesX * _tilesY)];
        _filterMargin = -1;
    }

    public int Width { get; }

    public int Height { get; }

    public int TileSize { get; }

    /// <summary>
    /// Lesson 32: how many threads may shade tiles of ONE <see cref="Draw"/> call. 1 = exactly the sequential code of lesson 31. The result does not
    /// depend on this number (tiles are independent and each pixel still sees the dabs in list order), so it is a pure speed knob.
    /// </summary>
    public int MaxDegreeOfParallelism { get; set => field = Math.Clamp(value, 1, 64); } = 1;

    /// <summary>Below this many dab pixels in one batch the threads would cost more than they save (a 10 px dab is a few hundred pixels).</summary>
    public const int ParallelMinPixels = 20_000;

    /// <summary>How many tiles currently hold paint (a measure of memory: each is about 80 KB at the default size).</summary>
    public int AllocatedTiles => _tiles.Count(t => t is not null);

    /// <summary>Alpha after the opacity ceiling.</summary>
    public float this[int x, int y]
    {
        get
        {
            Tile? t = TileAt(x / TileSize, y / TileSize);
            if (t is null) return 0f;
            int i = (y % TileSize) * TileSize + x % TileSize;
            return AlphaMath.Capped(t.Alpha[i], t.Cap[i]);
        }
    }

    private Tile? TileAt(int tx, int ty) => (uint)tx < (uint)_tilesX && (uint)ty < (uint)_tilesY ? _tiles[ty * _tilesX + tx] : null;

    private PixelRect CanvasRect => new(0, 0, Width, Height);

    private PixelRect TileRect(int tx, int ty) =>
        new PixelRect(tx * TileSize, ty * TileSize, TileSize, TileSize).Intersect(CanvasRect);

    private Tile GetOrCreate(int tx, int ty)
    {
        int index = ty * _tilesX + tx;
        return _tiles[index] ??= _pool.Count > 0 ? _pool.Pop() : new Tile(TileSize * TileSize);
    }

    public float TotalAlpha()
    {
        double sum = 0;
        foreach (Tile? t in _tiles)
        {
            if (t is null) continue;
            for (int i = 0; i < t.Alpha.Length; i++) sum += AlphaMath.Capped(t.Alpha[i], t.Cap[i]);
        }

        return (float)sum;
    }

    /// <summary>
    /// Extra pixels a result needs around a region so that the enabled alpha filters give the SAME answer inside the region as on the whole plane
    /// (the largest <see cref="IStrokeAlphaFilter.Margin"/>; <see cref="int.MaxValue"/> when some filter cannot say, which means "use the whole canvas").
    /// -1 when no filter is enabled.
    /// </summary>
    public int FilterMargin => _filterMargin;

    private AlphaPlane PlaneFor(PixelRect region)
    {
        var plane = new AlphaPlane(region.Width, region.Height);
        for (int ty = region.Y / TileSize; ty <= (region.Bottom - 1) / TileSize; ty++)
        {
            for (int tx = region.X / TileSize; tx <= (region.Right - 1) / TileSize; tx++)
            {
                Tile? t = TileAt(tx, ty);
                if (t is null) continue;
                PixelRect o = TileRect(tx, ty).Intersect(region);
                for (int y = o.Y; y < o.Bottom; y++)
                {
                    int local = (y - ty * TileSize) * TileSize + (o.X - tx * TileSize);
                    int target = (y - region.Y) * region.Width + (o.X - region.X);
                    for (int k = 0; k < o.Width; k++) plane.Data[target + k] = AlphaMath.Capped(t.Alpha[local + k], t.Cap[local + k]);
                }
            }
        }

        foreach (IStrokeAlphaFilter filter in _filters)
        {
            if (filter.Enabled) filter.Apply(plane);
        }

        return plane;
    }

    /// <summary>Alpha after the opacity ceiling and then every enabled <see cref="IStrokeAlphaFilter"/> of the brush used in the last Draw (before the brush opacity). Whole canvas.</summary>
    public AlphaPlane FinalAlpha() => PlaneFor(CanvasRect);

    /// <summary>Same, but only <paramref name="region"/> (clipped to the canvas); the plane's (0,0) is the region's top-left. Filters see the plane's border as "no paint".</summary>
    public AlphaPlane FinalAlpha(PixelRect region) => PlaneFor(region.Intersect(CanvasRect));

    /// <summary>
    /// <paramref name="r"/> grown to whole tiles (clipped to the canvas). Pass the result to <see cref="Clear"/> when you KNOW nothing outside
    /// <paramref name="r"/> was painted (a stroke's dirty rectangle): then every touched tile is released instead of being cleared in place.
    /// </summary>
    public PixelRect AlignToTiles(PixelRect r)
    {
        PixelRect c = r.Intersect(CanvasRect);
        if (c.IsEmpty) return c;
        int x0 = c.X / TileSize * TileSize, y0 = c.Y / TileSize * TileSize;
        int x1 = Math.Min(Width, (c.Right + TileSize - 1) / TileSize * TileSize), y1 = Math.Min(Height, (c.Bottom + TileSize - 1) / TileSize * TileSize);
        return new PixelRect(x0, y0, x1 - x0, y1 - y0);
    }

    /// <summary>
    /// Back to the empty state inside <paramref name="rect"/> only (the area a stroke touched). Tiles that lie completely inside the rectangle go back
    /// to the pool (so the next stroke allocates nothing); tiles that straddle its border are cleared row by row.
    /// </summary>
    public void Clear(PixelRect rect)
    {
        PixelRect r = rect.Intersect(CanvasRect);
        if (!r.IsEmpty)
        {
            for (int ty = r.Y / TileSize; ty <= (r.Bottom - 1) / TileSize; ty++)
            {
                for (int tx = r.X / TileSize; tx <= (r.Right - 1) / TileSize; tx++)
                {
                    Tile? t = TileAt(tx, ty);
                    if (t is null) continue;
                    PixelRect tileRect = TileRect(tx, ty);
                    if (r.Intersect(tileRect) == tileRect)
                    {
                        t.Reset();
                        _pool.Push(t);
                        _tiles[ty * _tilesX + tx] = null;
                        continue;
                    }

                    PixelRect o = r.Intersect(tileRect);
                    for (int y = o.Y; y < o.Bottom; y++)
                    {
                        int start = (y - ty * TileSize) * TileSize + (o.X - tx * TileSize);
                        Array.Clear(t.Alpha, start, o.Width);
                        Array.Clear(t.Premultiplied, start, o.Width);
                        Array.Fill(t.Cap, -1f, start, o.Width);
                    }
                }
            }
        }

        _filters = [];
        _filterMargin = -1;
    }

    public void Draw(BrushSettings brush, IReadOnlyList<Dab> dabs)
    {
        _filters = brush.Parameters.With<IStrokeAlphaFilter>();
        _filterMargin = -1;
        foreach (IStrokeAlphaFilter f in _filters)
        {
            if (!f.Enabled) continue;
            _filterMargin = f.Margin < 0 ? int.MaxValue : Math.Max(_filterMargin, f.Margin);
        }

        TipShape? tip = brush.Parameters.TryGet<TipShape>();
        TextureBrush? texture = brush.Parameters.TryGet<TextureBrush>();
        DualBrush? dual = brush.Parameters.TryGet<DualBrush>();
        NoiseBrush? noise = brush.Parameters.TryGet<NoiseBrush>();
        bool dualOn = dual is { Enabled: true };
        var context = new DrawContext(
            tip?.Kind ?? TipKind.Round, tip?.Image, brush.Hardness, new Vector3(brush.Color.X, brush.Color.Y, brush.Color.Z), brush.Color.W,
            texture, texture is { Enabled: true, Pattern: not null }, dualOn, dualOn ? dual!.ToParams() : default,
            noise, noise is { Enabled: true, Amount: > 0f });

        // 1. which tiles does this batch touch? (cheap: one rectangle per dab)
        var touched = new SortedSet<int>();
        foreach (Dab dab in dabs)
        {
            PixelRect rect = dab.Bounds.Intersect(CanvasRect);
            if (rect.IsEmpty) continue;
            for (int ty = rect.Y / TileSize; ty <= (rect.Bottom - 1) / TileSize; ty++)
                for (int tx = rect.X / TileSize; tx <= (rect.Right - 1) / TileSize; tx++) touched.Add(ty * _tilesX + tx);
        }

        // 2. allocate what is missing (single thread), 3. shade tile by tile. A pixel only ever belongs to ONE tile and still sees the
        //    dabs in list order, so the result does not depend on the order of the tiles (this is what lesson 32 uses to run them in parallel).
        foreach (int index in touched) GetOrCreate(index % _tilesX, index / _tilesX);

        long pixels = 0;
        foreach (Dab dab in dabs) pixels += (long)dab.Bounds.Intersect(CanvasRect).Width * dab.Bounds.Intersect(CanvasRect).Height;

        if (MaxDegreeOfParallelism <= 1 || touched.Count < 2 || pixels < ParallelMinPixels)
        {
            foreach (int index in touched) DrawTile(_tiles[index]!, index % _tilesX, index / _tilesX, dabs, in context);
            return;
        }

        // Lesson 32: data parallelism over TILES. Workers write only to their own tile's arrays and only read `dabs`, `context` and the pattern objects,
        // so no locks are needed. Parallel.ForEach returns when every tile is finished: the caller sees a finished buffer, never a half-drawn one.
        DrawContext shared = context;
        int[] order = [.. touched];
        Parallel.ForEach(order, new ParallelOptions { MaxDegreeOfParallelism = MaxDegreeOfParallelism },
            index => DrawTile(_tiles[index]!, index % _tilesX, index / _tilesX, dabs, in shared));
    }

    private void DrawTile(Tile tile, int tx, int ty, IReadOnlyList<Dab> dabs, in DrawContext c)
    {
        PixelRect tileRect = TileRect(tx, ty);
        int originX = tx * TileSize, originY = ty * TileSize;
        DualParams dualParams = c.DualParams;   // a local copy: a property of a record struct cannot be passed by `in`

        foreach (Dab dab in dabs)
        {
            PixelRect rect = dab.Bounds.Intersect(tileRect);
            if (rect.IsEmpty) continue;
            Vector3 color = dab.Color ?? c.BrushColor;

            for (int y = rect.Y; y < rect.Bottom; y++)
            {
                for (int x = rect.X; x < rect.Right; x++)
                {
                    float coverage = TipMath.Coverage(in dab, c.Kind, c.Hardness, c.Image, new Vector2(x + 0.5f, y + 0.5f));
                    if (coverage <= 0f) continue;

                    float a = coverage * dab.Flow * c.BrushAlpha;
                    if (c.Textured && dab.TextureDepth > 0f)
                    {
                        float raw = TextureMath.Sample(c.Texture!.Pattern!, x, y, c.Texture.Scale);
                        float tone = TextureMath.Tone(raw, c.Texture.Invert, c.Texture.Brightness, c.Texture.Contrast);
                        a = TextureMath.Modulate(a, tone, dab.TextureDepth, c.Texture.Mode);
                    }

                    if (c.DualOn && dab.DualSeed >= 0f)
                    {
                        Vector2 p = DualMath.Space(in dab, new Vector2(x + 0.5f, y + 0.5f), c.DualParams.PerTip);
                        a = DualMath.Apply(a, DualMath.Mask(p, in dualParams, DualMath.SeedOf(dab.DualSeed)), c.DualParams.Mode);
                    }

                    if (c.NoiseOn && dab.NoiseSeed >= 0f)
                        a = NoiseMath.Perturb(a, c.Noise!.Amount, NoiseMath.Hash(NoiseMath.SeedOf(dab.NoiseSeed), x, y));

                    int i = (y - originY) * TileSize + (x - originX);
                    tile.Premultiplied[i] = color * a + tile.Premultiplied[i] * (1f - a);
                    tile.Alpha[i] = AlphaMath.Over(a, tile.Alpha[i]);
                    if (coverage >= AlphaMath.OwnerCoverage && dab.Flow > 0f) tile.Cap[i] = dab.Opacity; // last owner wins
                }
            }
        }
    }

    /// <summary>Straight RGBA8 of the stroke over an opaque background (whole canvas; used by figures and the preset preview).</summary>
    public byte[] ToRgba(Vector3 background)
    {
        var rgba = new byte[Width * Height * 4];
        AlphaPlane final = FinalAlpha();
        for (int y = 0; y < Height; y++)
        {
            for (int x = 0; x < Width; x++)
            {
                int i = y * Width + x;
                float alpha = final.Data[i];
                Vector3 color = Vector3.Zero;
                Tile? t = TileAt(x / TileSize, y / TileSize);
                if (t is not null)
                {
                    int k = (y % TileSize) * TileSize + x % TileSize;
                    float capped = AlphaMath.Capped(t.Alpha[k], t.Cap[k]);
                    float filterScale = capped > 0f ? alpha / capped : 0f; // a filter only ever scales alpha; color is scaled the same way
                    color = t.Premultiplied[k] * (AlphaMath.CapScale(t.Alpha[k], t.Cap[k]) * filterScale);
                }

                Vector3 c = background * (1f - alpha) + color;
                rgba[i * 4 + 0] = (byte)MathF.Round(Math.Clamp(c.X, 0f, 1f) * 255f);
                rgba[i * 4 + 1] = (byte)MathF.Round(Math.Clamp(c.Y, 0f, 1f) * 255f);
                rgba[i * 4 + 2] = (byte)MathF.Round(Math.Clamp(c.Z, 0f, 1f) * 255f);
                rgba[i * 4 + 3] = 255;
            }
        }

        return rgba;
    }

    /// <summary>Premultiplied RGBA of the finished stroke for the WHOLE canvas (row 0 = top). Prefer the overload with a rectangle for big canvases.</summary>
    public Vector4[] ToPremultiplied(float opacity) => ToPremultiplied(opacity, CanvasRect);

    /// <summary>
    /// Premultiplied RGBA of the finished stroke inside <paramref name="rect"/> only (row-major, rect.Width × rect.Height), with the same alpha pipeline
    /// as the whole-canvas version: opacity ceiling, then alpha filters (wet edges), then <paramref name="opacity"/>. The filters run on the rectangle
    /// grown by <see cref="FilterMargin"/>, which is exactly enough to give the same numbers as on the full plane.
    /// </summary>
    public Vector4[] ToPremultiplied(float opacity, PixelRect rect)
    {
        PixelRect r = rect.Intersect(CanvasRect);
        var result = new Vector4[Math.Max(0, r.Width * r.Height)];
        if (r.IsEmpty) return result;

        PixelRect region = _filterMargin == int.MaxValue ? CanvasRect : r.Inflate(Math.Max(_filterMargin, 0)).Intersect(CanvasRect);
        AlphaPlane final = PlaneFor(region);

        for (int y = r.Y; y < r.Bottom; y++)
        {
            for (int x = r.X; x < r.Right; x++)
            {
                float alpha = final.Data[(y - region.Y) * region.Width + (x - region.X)];
                if (alpha <= 0f) continue;

                Tile? t = TileAt(x / TileSize, y / TileSize);
                if (t is null) continue;
                int k = (y % TileSize) * TileSize + x % TileSize;
                float capped = AlphaMath.Capped(t.Alpha[k], t.Cap[k]);
                float filterScale = capped > 0f ? alpha / capped : 0f;
                Vector3 c = t.Premultiplied[k] * (AlphaMath.CapScale(t.Alpha[k], t.Cap[k]) * filterScale);
                result[(y - r.Y) * r.Width + (x - r.X)] = new Vector4(c, alpha) * opacity;
            }
        }

        return result;
    }

    /// <summary>
    /// Lesson 25b: premultiplied RGBA of the stroke inside <paramref name="rect"/> only (row-major, rect.Width × rect.Height), WITHOUT the alpha filters
    /// (wet edges need the whole stroke). Cheap enough to call after every mouse move; the exact result is <see cref="ToPremultiplied(float, PixelRect)"/> at the end of the stroke.
    /// </summary>
    public Vector4[] PreviewPremultiplied(float opacity, PixelRect rect)
    {
        PixelRect r = rect.Intersect(CanvasRect);
        var result = new Vector4[Math.Max(0, r.Width * r.Height)];
        PreviewPremultipliedInto(result, opacity, r);
        return result;
    }

    /// <summary>
    /// Lesson 32d: the same preview, written into a buffer the CALLER owns and reuses. The first <c>width × height</c> entries are cleared and
    /// filled (the rest is never touched), so a buffer that still holds an older, larger preview gives the same result as a fresh array.
    /// Why: a 500 px brush previews ≈ 750×500 pixels per step = a 6 MB array. Anything over 85 000 bytes goes on the large-object heap and
    /// is only freed by a gen-2 collection, so allocating one per mouse move makes the GC stall the UI.
    /// </summary>
    public void PreviewPremultipliedInto(Vector4[] destination, float opacity, PixelRect rect)
    {
        PixelRect r = rect.Intersect(CanvasRect);
        if (r.IsEmpty) return;
        int count = r.Width * r.Height;
        if (destination.Length < count) throw new ArgumentException("The buffer is smaller than width * height.", nameof(destination));
        Array.Clear(destination, 0, count);

        for (int ty = r.Y / TileSize; ty <= (r.Bottom - 1) / TileSize; ty++)
        {
            for (int tx = r.X / TileSize; tx <= (r.Right - 1) / TileSize; tx++)
            {
                Tile? t = TileAt(tx, ty);
                if (t is null) continue;                       // never touched: stays transparent
                PixelRect o = TileRect(tx, ty).Intersect(r);
                for (int y = o.Y; y < o.Bottom; y++)
                {
                    for (int x = o.X; x < o.Right; x++)
                    {
                        int k = (y - ty * TileSize) * TileSize + (x - tx * TileSize);
                        float alpha = AlphaMath.Capped(t.Alpha[k], t.Cap[k]);
                        if (alpha <= 0f) continue;
                        Vector3 c = t.Premultiplied[k] * AlphaMath.CapScale(t.Alpha[k], t.Cap[k]);
                        destination[(y - r.Y) * r.Width + (x - r.X)] = new Vector4(c, alpha) * opacity;
                    }
                }
            }
        }
    }

    /// <summary>Kept for the older figure tool; <paramref name="ink"/> is ignored since lesson 11 (every dab carries its own color).</summary>
    public byte[] ToRgba(Vector3 background, Vector3 ink) => ToRgba(background);
}
