using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class ScatteringTests
{
    private static DabContext Ctx(float direction = 0f, float pressure = 1f, long index = 0, int copy = 0, ulong seed = 1) =>
        new(new StrokePoint(Vector2.Zero, pressure), direction, 0f, index, new DabRandom(seed), copy);

    private static DabDraft Apply(Scattering s, DabContext c)
    {
        var draft = new DabDraft(Vector2.Zero, 20f, 1f);
        s.Apply(ref draft, in c);
        return draft;
    }

    private static Scattering On(float scatter = 1f) => new() { Enabled = true, Scatter = scatter };

    [Fact]
    public void ZeroScatterAndCountOne_ChangeNothing()
    {
        DabDraft d = Apply(On(0f), Ctx());
        Assert.Equal(Vector2.Zero, d.Position);
        Assert.Equal(1, d.Count);
    }

    [Fact]
    public void Offset_IsPerpendicularToTheDirection_AndBoundedByScatterTimesDiameter()
    {
        Scattering s = On(1.5f);
        float maxSeen = 0f;
        for (int i = 0; i < 3000; i++)
        {
            DabDraft along = Apply(s, Ctx(direction: 0f, index: i));          // moving +x -> offset only in y
            Assert.Equal(0f, along.Position.X, 1e-4f);
            DabDraft down = Apply(s, Ctx(direction: MathF.PI / 2f, index: i)); // moving +y -> offset only in x
            Assert.Equal(0f, down.Position.Y, 1e-3f);
            Assert.InRange(along.Position.Y, -30f, 30f);                      // 1.5 * 20
            maxSeen = MathF.Max(maxSeen, MathF.Abs(along.Position.Y));
        }
        Assert.True(maxSeen > 0.95f * 30f);
    }

    [Fact]
    public void BothAxes_AlsoMovesAlongTheDirection()
    {
        Scattering s = On(1f);
        s.BothAxes = true;
        bool movedAlong = false;
        double sumX = 0, sumY = 0;
        for (int i = 0; i < 5000; i++)
        {
            DabDraft d = Apply(s, Ctx(direction: 0f, index: i));
            movedAlong |= MathF.Abs(d.Position.X) > 1f;
            sumX += d.Position.X;
            sumY += d.Position.Y;
        }
        Assert.True(movedAlong);
        Assert.InRange(sumX / 5000, -0.6, 0.6);   // uniform in +-20: sd of the mean ~0.16
        Assert.InRange(sumY / 5000, -0.6, 0.6);
    }

    [Fact]
    public void Scatter_ScalesWithTheFinalDiameter()
    {
        Scattering s = On(1f);
        var big = new DabDraft(Vector2.Zero, 100f, 1f);
        var c = Ctx(index: 4);
        s.Apply(ref big, in c);
        DabDraft small = Apply(s, c);
        Assert.Equal(small.Position.Y * 5f, big.Position.Y, 1e-3f);
    }

    [Fact]
    public void Copies_GetIndependentOffsets()
    {
        Scattering s = On(1f);
        Assert.NotEqual(Apply(s, Ctx(copy: 0)).Position, Apply(s, Ctx(copy: 1)).Position);
    }

    [Fact]
    public void Count_IsSetOnlyWhenAboveOne_AndJitterStaysWithinBounds()
    {
        Scattering s = On(0f);
        s.Count = 5;
        Assert.Equal(5, Apply(s, Ctx()).Count);

        s.CountJitter = 1f;
        var seen = new HashSet<int>();
        for (int i = 0; i < 2000; i++)
        {
            int n = Apply(s, Ctx(index: i)).Count;
            Assert.InRange(n, 1, 5);
            seen.Add(n);
        }
        Assert.True(seen.Count >= 4);              // genuinely random
    }

    [Fact]
    public void Control_ByPressure_ScalesTheScatter()
    {
        Scattering s = On(1f);
        s.Control.Control = ControlSource.Pressure;
        Assert.Equal(Vector2.Zero, Apply(s, Ctx(pressure: 0f)).Position);
        Assert.NotEqual(Vector2.Zero, Apply(s, Ctx(pressure: 1f)).Position);
    }

    [Fact]
    public void Properties_AreClamped()
    {
        var s = new Scattering { Scatter = 99f, Count = 99, CountJitter = 5f };
        Assert.Equal(Scattering.MaxScatter, s.Scatter);
        Assert.Equal(Scattering.MaxCount, s.Count);
        Assert.Equal(1f, s.CountJitter);
    }

    [Fact]
    public void Scattering_DoesNotChangeTheSizeJitterOfTheFirstDab()
    {
        BrushSettings plain = SizeJitterBrush();
        BrushSettings scattered = SizeJitterBrush();
        scattered.Parameters.Set(On(2f));

        Assert.Equal(First(plain).Diameter, First(scattered).Diameter);
    }

    private static BrushSettings SizeJitterBrush()
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f };
        ShapeDynamics sd = brush.Get<ShapeDynamics>();
        sd.Enabled = true;
        sd.Size.Jitter = 0.8f;
        return brush;
    }

    private static Dab First(BrushSettings brush)
    {
        var dabs = new List<Dab>();
        new StrokeInterpolator().Begin(Vector2.Zero, brush, dabs, 42);
        return dabs[0];
    }

    [Fact]
    public void Interpolator_EmitsCountDabsPerStep_AndSpacingIsUnchanged()
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f }; // 2 px spacing
        Scattering s = brush.Get<Scattering>();
        s.Enabled = true;
        s.Count = 3;
        s.Scatter = 1f;

        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(Vector2.Zero, brush, dabs, 7);
        stroke.Extend(new Vector2(10, 0), brush, dabs);

        Assert.Equal(6 * 3, dabs.Count);           // 6 steps (x = 0..10), 3 copies each
    }
}
