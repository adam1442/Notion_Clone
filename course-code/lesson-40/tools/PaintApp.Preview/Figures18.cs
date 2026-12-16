using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;

namespace PaintApp.Preview;

/// <summary>
/// l18-modes: the 16 modes in enum order (row by row: Normal, Multiply, Screen, Overlay / Darken, Lighten, ColorDodge, ColorBurn /
///            HardLight, SoftLight, Difference, Exclusion / Hue, Saturation, Color, Luminosity), the same orange disc (alpha 0.9) over the same backdrop.
/// l18-brush: the same stroke on the same colored bands; left Normal, right brush blend mode Multiply.
/// Both are produced by the CPU reference (PixelCompositor), not by a GPU.
/// </summary>
public static class Figures18
{
    private const int TileW = 96, TileH = 64, Gap = 4;
    private const int PanelW = 360, PanelH = 110;

    public static IEnumerable<RawFigure> Raw
    {
        get
        {
            yield return Modes();
            yield return BrushPair();
        }
    }

    private static Vector3 Hsv(float h, float s, float v)
    {
        float r = Math.Clamp(MathF.Abs(h * 6f - 3f) - 1f, 0f, 1f);
        float g = Math.Clamp(2f - MathF.Abs(h * 6f - 2f), 0f, 1f);
        float b = Math.Clamp(2f - MathF.Abs(h * 6f - 4f), 0f, 1f);
        return (new Vector3(1f) + (new Vector3(r, g, b) - new Vector3(1f)) * s) * v;
    }

    private static RawFigure Modes()
    {
        int width = 4 * TileW + 3 * Gap, height = 4 * TileH + 3 * Gap;
        var rgba = new byte[width * height * 4];
        for (int i = 0; i < rgba.Length; i += 4) { rgba[i] = rgba[i + 1] = rgba[i + 2] = 190; rgba[i + 3] = 255; }

        var orange = new Vector3(0.95f, 0.45f, 0.10f);
        const float alpha = 0.9f;
        BlendMode[] modes = Enum.GetValues<BlendMode>();
        for (int m = 0; m < modes.Length; m++)
        {
            int ox = (m % 4) * (TileW + Gap), oy = (m / 4) * (TileH + Gap);
            for (int y = 0; y < TileH; y++)
            {
                for (int x = 0; x < TileW; x++)
                {
                    Vector3 backdropRgb = y < TileH / 2 ? new Vector3(x / (TileW - 1f)) : Hsv(x / (float)TileW, 0.85f, 0.9f);
                    var backdrop = new Vector4(backdropRgb, 1f);
                    float dx = x - TileW / 2f, dy = y - TileH / 2f;
                    Vector4 source = dx * dx + dy * dy <= 26f * 26f ? new Vector4(orange * alpha, alpha) : Vector4.Zero;
                    Vector4 r = PixelCompositor.Composite(modes[m], source, backdrop);

                    int i = ((oy + y) * width + ox + x) * 4;
                    rgba[i] = CpuLayerSurface.ToByte(r.X);
                    rgba[i + 1] = CpuLayerSurface.ToByte(r.Y);
                    rgba[i + 2] = CpuLayerSurface.ToByte(r.Z);
                }
            }
        }

        return new RawFigure("l18-modes", width, height, rgba);
    }

    private static byte[] PaintedPanel(bool multiply)
    {
        Layer layer = new(Guid.NewGuid(), "Bands", new CpuLayerSurfaceFactory().Create(PanelW, PanelH));
        var surface = (CpuLayerSurface)layer.Surface;
        surface.Fill(new PixelRect(0, 0, PanelW, PanelH), new Vector4(1f, 1f, 1f, 1f));
        surface.Fill(new PixelRect(90, 0, 90, PanelH), new Vector4(0.90f, 0.30f, 0.30f, 1f));
        surface.Fill(new PixelRect(180, 0, 90, PanelH), new Vector4(0.25f, 0.45f, 0.90f, 1f));
        surface.Fill(new PixelRect(270, 0, 90, PanelH), new Vector4(0.45f, 0.45f, 0.45f, 1f));

        var brush = new BrushSettings { Diameter = 26, Hardness = 0.9f, PressureControlsSize = false, Color = new Vector4(1f, 0.85f, 0.20f, 1f) };
        if (multiply)
        {
            StrokeBlend blend = brush.Get<StrokeBlend>();
            blend.Enabled = true;
            blend.Mode = BlendMode.Multiply;
        }

        var dabs = new List<Dab>();
        var session = new StrokeSession();
        StrokePoint At(float x) => new(new Vector2(x, 55f + 26f * MathF.Sin((x - 20f) / 320f * 1.5f * MathF.Tau)), 1f);
        session.Begin(At(20f), brush, dabs, 5);
        for (float x = 24f; x <= 340f; x += 4f) session.Extend(At(x), brush, dabs);
        session.End(brush, dabs);

        var raster = new CpuStrokeRaster(PanelW, PanelH);
        raster.Draw(brush, dabs);
        LayerPainter.Commit(layer, raster, brush, new PixelRect(0, 0, PanelW, PanelH));
        return LayerCompositor.ToRgba([layer], new PixelRect(0, 0, PanelW, PanelH), Vector3.One);
    }

    private static RawFigure BrushPair()
    {
        byte[] normal = PaintedPanel(false), multiply = PaintedPanel(true);
        int width = PanelW * 2 + 8;
        var rgba = new byte[width * PanelH * 4];
        for (int i = 0; i < rgba.Length; i += 4) { rgba[i] = rgba[i + 1] = rgba[i + 2] = 190; rgba[i + 3] = 255; }
        for (int y = 0; y < PanelH; y++)
        {
            Buffer.BlockCopy(normal, y * PanelW * 4, rgba, y * width * 4, PanelW * 4);
            Buffer.BlockCopy(multiply, y * PanelW * 4, rgba, (y * width + PanelW + 8) * 4, PanelW * 4);
        }

        return new RawFigure("l18-brush", width, PanelH, rgba);
    }
}
