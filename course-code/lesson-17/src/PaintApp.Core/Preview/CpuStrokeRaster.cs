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
/// </summary>
public sealed class CpuStrokeRaster
{
    private readonly float[] _alpha;
    private readonly Vector3[] _premultiplied;
    private readonly float[] _cap;
    private IReadOnlyList<IStrokeAlphaFilter> _filters = [];

    public CpuStrokeRaster(int width, int height)
    {
        Width = width;
        Height = height;
        _alpha = new float[width * height];
        _premultiplied = new Vector3[width * height];
        _cap = new float[width * height];
        Array.Fill(_cap, -1f);
    }

    public int Width { get; }

    public int Height { get; }

    /// <summary>Alpha after the opacity ceiling.</summary>
    public float this[int x, int y] => EffectiveAlpha(y * Width + x);

    private float EffectiveAlpha(int i) => AlphaMath.Capped(_alpha[i], _cap[i]);

    public float TotalAlpha()
    {
        double sum = 0;
        for (int i = 0; i < _alpha.Length; i++) sum += EffectiveAlpha(i);
        return (float)sum;
    }

    /// <summary>Alpha after the opacity ceiling and then every enabled <see cref="IStrokeAlphaFilter"/> of the brush used in the last Draw (before the brush opacity).</summary>
    public AlphaPlane FinalAlpha()
    {
        var plane = new AlphaPlane(Width, Height);
        for (int i = 0; i < plane.Data.Length; i++) plane.Data[i] = EffectiveAlpha(i);
        foreach (IStrokeAlphaFilter filter in _filters)
        {
            if (filter.Enabled) filter.Apply(plane);
        }

        return plane;
    }

    public void Draw(BrushSettings brush, IReadOnlyList<Dab> dabs)
    {
        _filters = brush.Parameters.With<IStrokeAlphaFilter>();
        TipShape? tip = brush.Parameters.TryGet<TipShape>();
        TipKind kind = tip?.Kind ?? TipKind.Round;
        TipMask? image = tip?.Image;
        var brushColor = new Vector3(brush.Color.X, brush.Color.Y, brush.Color.Z);
        var canvas = new PixelRect(0, 0, Width, Height);
        TextureBrush? texture = brush.Parameters.TryGet<TextureBrush>();
        bool textured = texture is { Enabled: true, Pattern: not null };
        DualBrush? dual = brush.Parameters.TryGet<DualBrush>();
        bool dualOn = dual is { Enabled: true };
        DualParams dualParams = dualOn ? dual!.ToParams() : default;
        NoiseBrush? noise = brush.Parameters.TryGet<NoiseBrush>();
        bool noiseOn = noise is { Enabled: true, Amount: > 0f };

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
                    if (textured && dab.TextureDepth > 0f)
                    {
                        float raw = TextureMath.Sample(texture!.Pattern!, x, y, texture.Scale);
                        float tone = TextureMath.Tone(raw, texture.Invert, texture.Brightness, texture.Contrast);
                        a = TextureMath.Modulate(a, tone, dab.TextureDepth, texture.Mode);
                    }

                    if (dualOn && dab.DualSeed >= 0f)
                    {
                        Vector2 p = DualMath.Space(in dab, new Vector2(x + 0.5f, y + 0.5f), dualParams.PerTip);
                        a = DualMath.Apply(a, DualMath.Mask(p, in dualParams, DualMath.SeedOf(dab.DualSeed)), dualParams.Mode);
                    }

                    if (noiseOn && dab.NoiseSeed >= 0f)
                        a = NoiseMath.Perturb(a, noise!.Amount, NoiseMath.Hash(NoiseMath.SeedOf(dab.NoiseSeed), x, y));

                    int i = y * Width + x;
                    _premultiplied[i] = color * a + _premultiplied[i] * (1f - a);
                    _alpha[i] = AlphaMath.Over(a, _alpha[i]);
                    if (coverage >= AlphaMath.OwnerCoverage && dab.Flow > 0f) _cap[i] = dab.Opacity; // last owner wins
                }
            }
        }
    }

    /// <summary>Straight RGBA8 of the stroke over an opaque background.</summary>
    public byte[] ToRgba(Vector3 background)
    {
        var rgba = new byte[Width * Height * 4];
        AlphaPlane final = FinalAlpha();
        for (int i = 0; i < _alpha.Length; i++)
        {
            float alpha = final.Data[i];
            float capped = EffectiveAlpha(i);
            float filterScale = capped > 0f ? alpha / capped : 0f; // a filter only ever scales alpha; color is scaled the same way
            Vector3 c = background * (1f - alpha) + _premultiplied[i] * (AlphaMath.CapScale(_alpha[i], _cap[i]) * filterScale);
            rgba[i * 4 + 0] = (byte)MathF.Round(Math.Clamp(c.X, 0f, 1f) * 255f);
            rgba[i * 4 + 1] = (byte)MathF.Round(Math.Clamp(c.Y, 0f, 1f) * 255f);
            rgba[i * 4 + 2] = (byte)MathF.Round(Math.Clamp(c.Z, 0f, 1f) * 255f);
            rgba[i * 4 + 3] = 255;
        }
        return rgba;
    }

    /// <summary>
    /// Premultiplied RGBA of the finished stroke (row 0 = top), ready to be blended into a layer (lesson 17).
    /// Same alpha pipeline as <see cref="ToRgba(Vector3)"/>: opacity ceiling, then alpha filters (wet edges), then <paramref name="opacity"/>.
    /// </summary>
    public Vector4[] ToPremultiplied(float opacity)
    {
        var result = new Vector4[_alpha.Length];
        AlphaPlane final = FinalAlpha();
        for (int i = 0; i < result.Length; i++)
        {
            float alpha = final.Data[i];
            if (alpha <= 0f) continue;

            float capped = EffectiveAlpha(i);
            float filterScale = capped > 0f ? alpha / capped : 0f;
            Vector3 c = _premultiplied[i] * (AlphaMath.CapScale(_alpha[i], _cap[i]) * filterScale);
            result[i] = new Vector4(c, alpha) * opacity;
        }

        return result;
    }

    /// <summary>Kept for the older figure tool; <paramref name="ink"/> is ignored since lesson 11 (every dab carries its own color).</summary>
    public byte[] ToRgba(Vector3 background, Vector3 ink) => ToRgba(background);
}
