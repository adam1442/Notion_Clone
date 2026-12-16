using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 31: characterization ("golden master") tests. The hashes were computed with the OLD flat-array raster (lesson 30) BEFORE it was replaced.</summary>
public class GoldenMasterTests
{
    internal const int W = 400, H = 300;

    internal static List<Dab> Dabs(float diameter, int count)
    {
        var dabs = new List<Dab>();
        for (int i = 0; i < count; i++)
        {
            float t = i / (float)(count - 1);
            var pos = new Vector2(40 + 320 * t, 150 + 90 * MathF.Sin(t * 6f));
            dabs.Add(new Dab(pos, diameter, Flow: 0.55f, Angle: t, Roundness: 0.8f, Opacity: i % 3 == 0 ? 0.7f : 1f, Color: new Vector3(t, 0.3f, 1f - t)));
        }

        return dabs;
    }

    /// <summary>FNV-1a over the premultiplied floats quantized to 1/65535 (robust against 1-ulp differences, still strict).</summary>
    public static ulong Hash(IEnumerable<Vector4> pixels)
    {
        ulong h = 14695981039346656037UL;
        foreach (Vector4 p in pixels)
        {
            foreach (float f in new[] { p.X, p.Y, p.Z, p.W })
            {
                h ^= (ulong)MathF.Round(Math.Clamp(f, 0f, 1f) * 65535f);
                h *= 1099511628211UL;
            }
        }

        return h;
    }

    private static ulong HashBytes(byte[] bytes)
    {
        ulong h = 14695981039346656037UL;
        foreach (byte b in bytes) { h ^= b; h *= 1099511628211UL; }
        return h;
    }

    internal static BrushSettings Brush(bool wet)
    {
        var brush = new BrushSettings { Diameter = 70f, Hardness = 0.6f, Color = new Vector4(0.2f, 0.4f, 0.9f, 1f), Opacity = 0.9f };
        if (wet) brush.Parameters.Set(new WetEdges { Enabled = true, Strength = 0.9f, Radius = 4 });
        return brush;
    }

    [Fact]
    public void Plain_FullBuffer() => Assert.Equal(15249175992384003467UL, Hash(Raster(false).ToPremultiplied(0.9f)));

    [Fact]
    public void WetEdges_FullBuffer() => Assert.Equal(5938794917549617424UL, Hash(Raster(true).ToPremultiplied(0.9f)));

    [Fact]
    public void Commit_WithTheWholeDirtyRect() => Assert.Equal(12514926074569660814UL, CommitHash(wet: true, dirty: new PixelRect(0, 0, W, H)));

    [Fact]
    public void Commit_WithADirtyRectSmallerThanThePaintedArea() => Assert.Equal(17088304272099282056UL, CommitHash(wet: true, dirty: new PixelRect(120, 80, 130, 150)));

    internal static CpuStrokeRaster Raster(bool wet)
    {
        var raster = new CpuStrokeRaster(W, H);
        BrushSettings brush = Brush(wet);
        raster.Draw(brush, Dabs(70f, 40));
        return raster;
    }

    private static ulong CommitHash(bool wet, PixelRect dirty)
    {
        var surface = new CpuLayerSurface(W, H);
        surface.Fill(new PixelRect(0, 0, W, H), new Vector4(0.9f, 0.8f, 0.2f, 1f));
        var layer = new Layer(Guid.NewGuid(), "L", surface);
        StrokeCommit c = LayerPainter.Commit(layer, Raster(wet), Brush(wet), dirty);
        Assert.Equal(StrokeCommitStatus.Committed, c.Status);
        return HashBytes(surface.ReadPixels(new PixelRect(0, 0, W, H)));
    }
}
