using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Presets;

/// <summary>Renders the standard preview stroke of a preset with the CPU reference raster (same seed every time, so the picture is repeatable).</summary>
public static class PresetPreview
{
    public const ulong Seed = 12345;

    /// <summary>A gentle S-curve with a pressure swell, so size/pressure dynamics are visible.</summary>
    public static IReadOnlyList<StrokePoint> Path(int width, int height)
    {
        var points = new List<StrokePoint>();
        float margin = height * 0.5f;
        for (float x = margin; x <= width - margin; x += 3f)
        {
            float t = (x - margin) / (width - 2 * margin);
            float y = height * 0.5f + height * 0.22f * MathF.Sin(t * MathF.Tau);
            points.Add(new StrokePoint(new Vector2(x, y), 0.2f + 0.8f * MathF.Sin(t * MathF.PI)));
        }

        return points;
    }

    /// <summary>RGBA bytes (row 0 = top) on a white page. The diameter is limited to 60% of the height; the brush passed in is not changed.</summary>
    public static byte[] RenderRgba(BrushSettings brush, int width, int height)
    {
        BrushSettings preview = brush.Clone();
        preview.Diameter = MathF.Min(brush.Diameter, height * 0.6f);

        IReadOnlyList<StrokePoint> path = Path(width, height);
        var dabs = new List<Dab>();
        var session = new StrokeSession();
        session.Begin(path[0], preview, dabs, Seed);
        for (int i = 1; i < path.Count; i++) session.Extend(path[i], preview, dabs);
        session.End(preview, dabs);

        var raster = new CpuStrokeRaster(width, height);
        raster.Draw(preview, dabs);
        return raster.ToRgba(Vector3.One);
    }
}
