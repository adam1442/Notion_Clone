using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 32: tiles are shaded in parallel. The ONLY acceptable difference from the sequential code is speed.</summary>
public class ParallelRasterTests
{
    private const int W = GoldenMasterTests.W, H = GoldenMasterTests.H;

    private static ulong Run(int degree, bool wet, int tile = 64)
    {
        var raster = new CpuStrokeRaster(W, H, tile) { MaxDegreeOfParallelism = degree };
        raster.Draw(GoldenMasterTests.Brush(wet), GoldenMasterTests.Dabs(70f, 40));
        return GoldenMasterTests.Hash(raster.ToPremultiplied(0.9f));
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(4)]
    [InlineData(16)]
    public void AnyDegreeOfParallelism_GivesTheGoldenMasterHashes(int degree)
    {
        Assert.Equal(15249175992384003467UL, Run(degree, wet: false));
        Assert.Equal(5938794917549617424UL, Run(degree, wet: true));
    }

    [Fact]
    public void RepeatedParallelRuns_NeverDiffer_ARaceWouldShowUpHere()
    {
        for (int i = 0; i < 25; i++) Assert.Equal(15249175992384003467UL, Run(8, wet: false, tile: 16));
    }

    [Fact]
    public void NoiseTextureAndDual_AlsoMatchTheSequentialResult()
    {
        ulong Hash(int degree)
        {
            var raster = new CpuStrokeRaster(W, H, 32) { MaxDegreeOfParallelism = degree };
            BrushSettings brush = GoldenMasterTests.Brush(wet: false);
            brush.Parameters.Set(new NoiseBrush { Enabled = true, Amount = 0.6f });
            List<Dab> dabs = GoldenMasterTests.Dabs(60f, 30).Select((d, i) => d with { NoiseSeed = (i * 7919 % 1000) / 1000f }).ToList();
            raster.Draw(brush, dabs);
            return GoldenMasterTests.Hash(raster.ToPremultiplied(1f));
        }

        Assert.Equal(Hash(1), Hash(4));
    }

    [Fact]
    public void TinyBatches_StayOnTheCallingThread_AndStillWork()
    {
        var raster = new CpuStrokeRaster(W, H) { MaxDegreeOfParallelism = 8 };
        raster.Draw(GoldenMasterTests.Brush(wet: false), [new Dab(new Vector2(100, 100), 6f)]);
        Assert.True(raster[100, 100] > 0.1f);
    }

    [Fact]
    public void WholeStroke_ThroughTheRunner_IsIdenticalForOneAndManyThreads()
    {
        ulong Stroke(int degree)
        {
            var surface = new CpuLayerSurface(600, 400);
            var layer = new Layer(Guid.NewGuid(), "L", surface);
            var runner = new CpuStrokeRunner { Parallelism = degree };
            var brush = new BrushSettings { Diameter = 120f, Hardness = 0.4f, Color = new Vector4(0.8f, 0.2f, 0.1f, 1f), Opacity = 0.7f };
            runner.Begin(layer, brush, new StrokePoint(new Vector2(60, 200), 1f), null, seed: 4);
            for (int i = 1; i < 20; i++) runner.Extend([new StrokePoint(new Vector2(60 + i * 26, 200 + 90 * MathF.Sin(i * 0.5f)), 0.3f + 0.04f * i)]);
            runner.End();
            ulong h = 14695981039346656037UL;
            foreach (byte b in surface.ReadPixels(new Geometry.PixelRect(0, 0, 600, 400))) { h ^= b; h *= 1099511628211UL; }
            return h;
        }

        Assert.Equal(Stroke(1), Stroke(4));
        Assert.Equal(Stroke(1), Stroke(Environment.ProcessorCount));
    }

    [Fact]
    public void ParallelismIsClamped_AndTheRunnerLeavesACoreForTheUi()
    {
        var raster = new CpuStrokeRaster(10, 10) { MaxDegreeOfParallelism = -5 };
        Assert.Equal(1, raster.MaxDegreeOfParallelism);
        raster.MaxDegreeOfParallelism = 10_000;
        Assert.Equal(64, raster.MaxDegreeOfParallelism);
        Assert.Equal(Math.Max(1, Environment.ProcessorCount - 1), new CpuStrokeRunner().Parallelism);
    }
}
