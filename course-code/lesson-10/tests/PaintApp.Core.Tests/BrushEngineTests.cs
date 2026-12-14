using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class BrushEngineTests
{
    // ---- parameters defined here, outside the engine: proof that the engine needs no change ----

    private sealed class JitterStage : BrushParameter<JitterStage>
    {
        private static readonly int SizeChannel = RandomChannel.Of("test.size");
        private static readonly int PushChannel = RandomChannel.Of("test.push");
        public override int Order => 100;

        public override void Apply(ref DabDraft dab, in DabContext context)
        {
            dab.Diameter *= 1f + 0.5f * context.RandSigned(SizeChannel);
            dab.Position += new Vector2(0f, 3f * context.RandSigned(PushChannel));
        }
    }

    private sealed class DoubleSize : BrushParameter<DoubleSize>
    {
        public override int Order => 100;
        public override void Apply(ref DabDraft dab, in DabContext context) => dab.Diameter *= 2f;
    }

    private sealed class Cloud : BrushParameter<Cloud>
    {
        private static readonly int Channel = RandomChannel.Of("test.cloud");
        public int Copies { get; set; } = 3;
        public override int Order => 100;

        public override void Apply(ref DabDraft dab, in DabContext context)
        {
            dab.Count = Copies;
            dab.Position += new Vector2(5f * context.Copy, 0f);
            dab.Flow = context.Rand(Channel); // differs per copy
        }
    }

    private sealed class Probe : BrushParameter<Probe>
    {
        public List<DabContext> Seen { get; } = [];
        public override int Order => 100;
        public override void Apply(ref DabDraft dab, in DabContext context) => Seen.Add(context);
    }

    private sealed class Early : BrushParameter<Early>
    {
        public static List<string> Log { get; set; } = [];
        public override int Order => 100;
        public override void Apply(ref DabDraft dab, in DabContext context) => Log.Add("early");
    }

    private sealed class Late : BrushParameter<Late>
    {
        public override int Order => 300;
        public override void Apply(ref DabDraft dab, in DabContext context) => Early.Log.Add("late");
    }

    // ---- helpers ----

    private static BrushSettings BrushWith(params IBrushParameter[] parameters)
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f };
        foreach (IBrushParameter p in parameters)
        {
            p.Enabled = true;
            brush.Parameters.Set(p);
        }
        return brush;
    }

    private static List<Dab> Run(BrushSettings brush, ulong seed, params Vector2[] path)
    {
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(path[0], brush, dabs, seed);
        for (int i = 1; i < path.Length; i++) stroke.Extend(path[i], brush, dabs);
        stroke.End();
        return dabs;
    }

    // ---- tests ----

    [Fact]
    public void SameSeed_GivesIdenticalDabs_DifferentSeed_DoesNot()
    {
        BrushSettings brush = BrushWith(new JitterStage());
        List<Dab> a = Run(brush, 42, Vector2.Zero, new Vector2(100, 0));
        List<Dab> b = Run(brush, 42, Vector2.Zero, new Vector2(100, 0));
        List<Dab> c = Run(brush, 43, Vector2.Zero, new Vector2(100, 0));

        Assert.True(a.SequenceEqual(b));
        Assert.False(a.SequenceEqual(c));
    }

    [Fact]
    public void Interpolator_ExposesItsSeed()
    {
        var stroke = new StrokeInterpolator();
        stroke.Begin(Vector2.Zero, new BrushSettings(), new List<Dab>(), 99UL);
        Assert.Equal(99UL, stroke.Seed);
    }

    [Fact]
    public void SplittingTheSegment_DoesNotChangeRandomizedDabs()
    {
        BrushSettings brush = BrushWith(new JitterStage());
        List<Dab> whole = Run(brush, 7, Vector2.Zero, new Vector2(100, 0));
        List<Dab> split = Run(brush, 7, Vector2.Zero, new Vector2(50, 0), new Vector2(100, 0));

        Assert.Equal(whole.Count, split.Count);
        for (int i = 0; i < whole.Count; i++)
        {
            Assert.Equal(whole[i].Diameter, split[i].Diameter, 1e-4f);
            Assert.Equal(whole[i].Position.X, split[i].Position.X, 1e-2f);
            Assert.Equal(whole[i].Position.Y, split[i].Position.Y, 1e-3f);
        }
    }

    [Fact]
    public void DisabledStage_IsIgnored()
    {
        BrushSettings plain = new() { Diameter = 20f, Spacing = 0.1f };
        BrushSettings withOff = BrushWith(new JitterStage());
        withOff.Get<JitterStage>().Enabled = false;

        Assert.True(Run(plain, 5, Vector2.Zero, new Vector2(30, 0))
            .SequenceEqual(Run(withOff, 5, Vector2.Zero, new Vector2(30, 0))));
    }

    [Fact]
    public void CustomStage_NeedsNoEngineChange_AndSpacingFollowsItsDiameter()
    {
        BrushSettings brush = BrushWith(new DoubleSize()); // 20 * 2 = 40 px, spacing 0.1 -> 4 px
        List<Dab> dabs = Run(brush, 1, Vector2.Zero, new Vector2(8, 0));

        Assert.Equal(3, dabs.Count); // x = 0, 4, 8
        Assert.All(dabs, d => Assert.Equal(40f, d.Diameter, 1e-4f));
        Assert.Equal(4f, dabs[1].Position.X, 1e-4f);
    }

    [Fact]
    public void Stages_RunInOrderValue_NotInsertionOrder()
    {
        Early.Log = new List<string>();
        BrushSettings brush = BrushWith(new Late(), new Early());
        Run(brush, 1, Vector2.Zero);

        Assert.Equal(new[] { "early", "late" }, Early.Log.ToArray());
    }

    [Fact]
    public void CountStage_MakesSeveralDabsPerPoint_WithIndependentRandomness()
    {
        BrushSettings brush = BrushWith(new Cloud { Copies = 3 });
        List<Dab> dabs = Run(brush, 11, Vector2.Zero);

        Assert.Equal(3, dabs.Count);
        Assert.Equal(new[] { 0f, 5f, 10f }, dabs.Select(d => d.Position.X).ToArray());
        Assert.Equal(3, dabs.Select(d => d.Flow).Distinct().Count());
    }

    [Fact]
    public void CountStage_IsCapped()
    {
        BrushSettings brush = BrushWith(new Cloud { Copies = 100000 });
        Assert.Equal(DabPipeline.MaxCopies, Run(brush, 1, Vector2.Zero).Count);
    }

    [Fact]
    public void Context_CarriesDirectionDistanceAndIndex()
    {
        var probe = new Probe();
        BrushSettings brush = BrushWith(probe);
        Run(brush, 3, Vector2.Zero, new Vector2(10, 0), new Vector2(10, 10));

        Assert.Equal(0f, probe.Seen[0].Distance);
        Assert.Equal(0L, probe.Seen[0].Index);
        Assert.Equal(0f, probe.Seen[1].Direction, 1e-5f);                 // moving along +x
        Assert.Equal(2f, probe.Seen[1].Distance, 1e-4f);
        DabContext last = probe.Seen[^1];
        Assert.Equal(MathF.PI / 2f, last.Direction, 1e-5f);               // moving along +y
        Assert.Equal(20f, last.Distance, 1e-3f);
        for (int i = 0; i < probe.Seen.Count; i++) Assert.Equal(i, probe.Seen[i].Index);
    }

    [Fact]
    public void Clone_IsDeep()
    {
        BrushSettings original = BrushWith(new Cloud());
        BrushSettings clone = original.Clone();
        clone.Get<Cloud>().Enabled = false;
        clone.Get<Cloud>().Copies = 9;

        Assert.True(original.Get<Cloud>().Enabled);
        Assert.Equal(3, original.Get<Cloud>().Copies);
    }

    [Fact]
    public void TryGet_DoesNotCreate()
    {
        var brush = new BrushSettings();
        Assert.Null(brush.Parameters.TryGet<Cloud>());
        _ = brush.Get<Cloud>();
        Assert.NotNull(brush.Parameters.TryGet<Cloud>());
    }

    [Fact]
    public void TiltAndRotation_AreInterpolatedLikePressure()
    {
        var probe = new Probe();
        BrushSettings brush = BrushWith(probe);
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(new StrokePoint(Vector2.Zero, 1f, 0f, 0f), brush, dabs, 1);
        stroke.Extend(new StrokePoint(new Vector2(20, 0), 1f, 1f, 2f), brush, dabs);

        DabContext mid = probe.Seen.First(c => Math.Abs(c.Distance - 10f) < 1e-3f);
        Assert.Equal(0.5f, mid.Point.Tilt, 1e-4f);
        Assert.Equal(1f, mid.Point.Rotation, 1e-4f);
    }
}
