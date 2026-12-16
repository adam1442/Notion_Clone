using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Preview;

/// <summary>One before/after picture: the same stroke path drawn with two brushes (CPU reference renderer).
/// Assist (smoothing/symmetry) applies to the After panel only. Pressure maps the position along the path (0..1) to a pen pressure; null means a mouse (pressure 1).</summary>
public sealed record Figure(string Name, BrushSettings Before, BrushSettings After, Vector2[] Path, ulong Seed = 1, Func<float, float>? Pressure = null, StrokeAssist? Assist = null, float HoldSeconds = 0f, Func<float, float>? Wheel = null);

/// <summary>A finished picture (straight RGBA8, row 0 = top) that is saved as is.</summary>
public sealed record RawFigure(string Name, int Width, int Height, byte[] Rgba);

internal static class Program
{
    private const int PanelWidth = 360;
    private const int PanelHeight = 110;
    private const int Gap = 8;

    private static int Main(string[] args)
    {
        string outDir = args.Length > 0 ? args[0] : "figures";
        Directory.CreateDirectory(outDir);

        int count = 0;
        IEnumerable<Type> sets = typeof(Program).Assembly.GetTypes()
            .Where(t => t.Name.StartsWith("Figures", StringComparison.Ordinal))
            .OrderBy(t => t.Name, StringComparer.Ordinal);

        foreach (Type set in sets)
        {
            if (set.GetProperty("All")?.GetValue(null) is not IEnumerable<Figure> figures) continue;
            foreach (Figure figure in figures)
            {
                Save(Path.Combine(outDir, figure.Name + ".png"), figure);
                count++;
            }
        }

        // Figures that are not a brush before/after pair (lesson 17+): the set exposes "Raw" with ready pixels.
        foreach (Type set in sets)
        {
            if (set.GetProperty("Raw")?.GetValue(null) is not IEnumerable<RawFigure> raws) continue;
            foreach (RawFigure raw in raws)
            {
                PngWriter.Write(Path.Combine(outDir, raw.Name + ".png"), raw.Width, raw.Height, raw.Rgba);
                count++;
            }
        }

        Console.WriteLine($"{count} figures written to {Path.GetFullPath(outDir)}");
        return count == 0 ? 1 : 0;
    }

    private static void Save(string file, Figure figure)
    {
        int width = PanelWidth * 2 + Gap;
        var rgba = new byte[width * PanelHeight * 4];
        for (int i = 0; i < rgba.Length; i += 4)
        {
            rgba[i] = rgba[i + 1] = rgba[i + 2] = 190; // gap color
            rgba[i + 3] = 255;
        }

        Blit(rgba, width, Render(figure.Before, figure, null), 0);
        Blit(rgba, width, Render(figure.After, figure, figure.Assist), PanelWidth + Gap);
        PngWriter.Write(file, width, PanelHeight, rgba);
    }

    private static byte[] Render(BrushSettings brush, Figure figure, StrokeAssist? assist)
    {
        Vector2[] path = figure.Path;
        StrokePoint At(int i)
        {
            float t = i / (float)Math.Max(1, path.Length - 1);
            return new StrokePoint(path[i], figure.Pressure?.Invoke(t) ?? 1f, Wheel: figure.Wheel?.Invoke(t) ?? 1f);   // lesson 43: the wheel channel
        }

        var dabs = new List<Dab>();
        var stroke = new StrokeSession { Assist = assist ?? new StrokeAssist() };
        stroke.Begin(At(0), brush, dabs, figure.Seed);
        for (int i = 1; i < path.Length; i++) stroke.Extend(At(i), brush, dabs);
        for (float t = 0f; t < figure.HoldSeconds; t += 1f / 60f) stroke.Tick(1f / 60f, brush, dabs);
        stroke.End(brush, dabs);

        var raster = new CpuStrokeRaster(PanelWidth, PanelHeight);
        raster.Draw(brush, dabs);
        return raster.ToRgba(Vector3.One, new Vector3(brush.Color.X, brush.Color.Y, brush.Color.Z));
    }

    private static void Blit(byte[] target, int targetWidth, byte[] panel, int offsetX)
    {
        for (int y = 0; y < PanelHeight; y++)
            Buffer.BlockCopy(panel, y * PanelWidth * 4, target, (y * targetWidth + offsetX) * 4, PanelWidth * 4);
    }
}

/// <summary>Stroke paths shared by the figures.</summary>
public static class Paths
{
    /// <summary>A dense sine wave (a mouse-like sample every 4 px).</summary>
    public static Vector2[] Wave(float amplitude = 26f, float cycles = 1.25f)
    {
        var points = new List<Vector2>();
        for (float x = 30; x <= 330; x += 4)
            points.Add(new Vector2(x, 55f + amplitude * MathF.Sin((x - 30) / 300f * cycles * MathF.Tau)));
        return [.. points];
    }

    /// <summary>Only seven samples: shows what the interpolation does between them.</summary>
    public static Vector2[] Zigzag() =>
        [new(30, 85), new(80, 25), new(130, 85), new(180, 25), new(230, 85), new(280, 25), new(330, 85)];
}
