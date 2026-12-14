using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Preview;

/// <summary>Accumulates dabs like the stroke buffer does: premultiplied color and alpha, "over" blending.</summary>
public sealed class CpuStrokeRaster
{
    private readonly float[] _alpha;
    private readonly Vector3[] _premultiplied;

    public CpuStrokeRaster(int width, int height)
    {
        Width = width;
        Height = height;
        _alpha = new float[width * height];
        _premultiplied = new Vector3[width * height];
    }

    public int Width { get; }

    public int Height { get; }

    public float this[int x, int y] => _alpha[y * Width + x];

    public float TotalAlpha()
    {
        double sum = 0;
        foreach (float a in _alpha) sum += a;
        return (float)sum;
    }

    public void Draw(BrushSettings brush, IReadOnlyList<Dab> dabs)
    {
        TipShape? tip = brush.Parameters.TryGet<TipShape>();
        TipKind kind = tip?.Kind ?? TipKind.Round;
        TipMask? image = tip?.Image;
        var brushColor = new Vector3(brush.Color.X, brush.Color.Y, brush.Color.Z);
        var canvas = new PixelRect(0, 0, Width, Height);

        foreach (Dab dab in dabs)
        {
            PixelRect rect = dab.Bounds.Intersect(canvas);
            if (rect.IsEmpty) continue;
            Vector3 color = dab.Color ?? brushColor;

            for (int y = rect.Y; y < rect.Y + rect.Height; y++)
            {
                for (int x = rect.X; x < rect.X + rect.Width; x++)
                {
                    float coverage = TipMath.Coverage(in dab, kind, brush.Hardness, image, new Vector2(x + 0.5f, y + 0.5f));
                    if (coverage <= 0f) continue;

                    float a = coverage * dab.Flow * brush.Color.W;
                    int i = y * Width + x;
                    _premultiplied[i] = color * a + _premultiplied[i] * (1f - a);
                    _alpha[i] = AlphaMath.Over(a, _alpha[i]);
                }
            }
        }
    }

    /// <summary>Straight RGBA8 of the stroke over an opaque background.</summary>
    public byte[] ToRgba(Vector3 background)
    {
        var rgba = new byte[Width * Height * 4];
        for (int i = 0; i < _alpha.Length; i++)
        {
            Vector3 c = background * (1f - _alpha[i]) + _premultiplied[i];
            rgba[i * 4 + 0] = (byte)MathF.Round(Math.Clamp(c.X, 0f, 1f) * 255f);
            rgba[i * 4 + 1] = (byte)MathF.Round(Math.Clamp(c.Y, 0f, 1f) * 255f);
            rgba[i * 4 + 2] = (byte)MathF.Round(Math.Clamp(c.Z, 0f, 1f) * 255f);
            rgba[i * 4 + 3] = 255;
        }
        return rgba;
    }

    /// <summary>Kept for the older figure tool; <paramref name="ink"/> is ignored since lesson 11 (every dab carries its own color).</summary>
    public byte[] ToRgba(Vector3 background, Vector3 ink) => ToRgba(background);
}
