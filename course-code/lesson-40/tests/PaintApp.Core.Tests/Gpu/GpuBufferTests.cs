using PaintApp.Core.Gpu;
using PaintApp.Rendering.Diagnostics;

namespace PaintApp.Core.Tests.Gpu;

/// <summary>Lesson 38. The first half needs no GPU at all (pure bookkeeping); the second half runs the shared GPU checks and is skipped when there is no GL context.</summary>
public class GpuBufferTests
{
    // ---------- PingPong ----------

    [Fact]
    public void PingPong_RunAlternatesRoles_AndEndsWithTheLastWrittenAsRead()
    {
        var a = new List<int> { 0 };
        var b = new List<int> { 0 };
        var pair = new PingPong<List<int>>(a, b);
        var seen = new List<(bool ReadIsA, int Pass)>();
        pair.Run(5, (read, write, i) =>
        {
            seen.Add((ReferenceEquals(read, a), i));
            write[0] = read[0] + 1;
        });

        Assert.Equal([(true, 0), (false, 1), (true, 2), (false, 3), (true, 4)], seen);
        Assert.Equal(5, pair.Read[0]);   // after an odd number of passes the result is in b
        Assert.True(ReferenceEquals(pair.Read, b));
        Assert.Equal(5, pair.Swaps);
    }

    [Fact]
    public void PingPong_ZeroPassesLeavesTheInputAsRead_AndNegativeIsRejected()
    {
        var pair = new PingPong<object>(new object(), new object());
        object first = pair.Read;
        pair.Run(0, (_, _, _) => throw new InvalidOperationException());
        Assert.Same(first, pair.Read);
        Assert.Throws<ArgumentOutOfRangeException>(() => pair.Run(-1, (_, _, _) => { }));
    }

    // ---------- TargetPool ----------

    private sealed class Fake(int w, int h)
    {
        public int W { get; } = w;

        public int H { get; } = h;

        public bool Dead { get; set; }
    }

    [Fact]
    public void TargetPool_ReusesSameSize_AndNeverMixesSizes()
    {
        var pool = new TargetPool<Fake>((w, h) => new Fake(w, h), f => f.Dead = true);
        Fake a = pool.Lease(10, 10);
        pool.Return(a);
        Fake again = pool.Lease(10, 10);
        Fake other = pool.Lease(10, 11);
        Assert.Same(a, again);
        Assert.NotSame(a, other);
        Assert.Equal((2, 1, 0), (pool.Created, pool.Reused, pool.Destroyed));
    }

    [Fact]
    public void TargetPool_TrimsBeyondMaxIdle_OldestFirst_AndRejectsForeignReturn()
    {
        var pool = new TargetPool<Fake>((w, h) => new Fake(w, h), f => f.Dead = true, maxIdle: 2);
        Fake[] items = [pool.Lease(4, 4), pool.Lease(4, 4), pool.Lease(4, 4)];
        foreach (Fake f in items) pool.Return(f);
        Assert.True(items[0].Dead);
        Assert.False(items[1].Dead || items[2].Dead);
        Assert.Equal(2, pool.IdleCount);
        Assert.Throws<InvalidOperationException>(() => pool.Return(items[0]));   // already destroyed and not leased
        Assert.Throws<InvalidOperationException>(() => pool.Return(new Fake(4, 4)));
        pool.Dispose();
        Assert.All(items, f => Assert.True(f.Dead));
    }

    [Fact]
    public void TargetPool_RejectsEmptySizes()
    {
        var pool = new TargetPool<Fake>((w, h) => new Fake(w, h), _ => { });
        Assert.Throws<ArgumentOutOfRangeException>(() => pool.Lease(0, 5));
        Assert.Throws<ArgumentOutOfRangeException>(() => pool.Lease(5, -1));
    }

    // ---------- ReadbackRing ----------

    [Fact]
    public void ReadbackRing_FullRingSkipsInsteadOfWaiting()
    {
        var ring = new ReadbackRing(2);
        Assert.Equal(0, ring.Begin(10));
        Assert.Equal(1, ring.Begin(11));
        Assert.Equal(-1, ring.Begin(12));
        Assert.Equal(1, ring.Skipped);
        Assert.Equal(2, ring.InFlight);
    }

    [Fact]
    public void ReadbackRing_NeverHandsOutANewerResultBeforeAnOlderOne()
    {
        var ring = new ReadbackRing(3);
        int s0 = ring.Begin(100), s1 = ring.Begin(101);
        ring.Poll(slot => slot == s1);   // only the NEWER one finished
        Assert.False(ring.TryTake(out _, out _));
        ring.Poll(_ => true);
        Assert.True(ring.TryTake(out int slotA, out long ticketA));
        Assert.True(ring.TryTake(out int slotB, out long ticketB));
        Assert.Equal((s0, 100L, s1, 101L), (slotA, ticketA, slotB, ticketB));
        Assert.False(ring.TryTake(out _, out _));
    }

    [Fact]
    public void ReadbackRing_ReleaseOnlyAfterTake_AndSlotIsReusable()
    {
        var ring = new ReadbackRing(1);
        int s = ring.Begin(1);
        Assert.Throws<InvalidOperationException>(() => ring.Release(s));   // in flight
        ring.Poll(_ => true);
        Assert.Throws<InvalidOperationException>(() => ring.Release(s));   // ready but not taken
        Assert.True(ring.TryTake(out int taken, out _));
        ring.Release(taken);
        Assert.Equal(ReadbackState.Free, ring.StateOf(s));
        Assert.Equal(s, ring.Begin(2));
    }

    [Fact]
    public void ReadbackRing_RandomSchedule_PreservesOrderAndLosesNothing()
    {
        var rng = new Random(2024);
        var ring = new ReadbackRing(3);
        var finished = new HashSet<int>();
        var got = new List<long>();
        long next = 0;
        for (int step = 0; step < 5000; step++)
        {
            switch (rng.Next(3))
            {
                case 0:
                    int slot = ring.Begin(next);
                    if (slot >= 0) next++;
                    break;
                case 1:
                    ring.Poll(s => rng.Next(2) == 0 || finished.Contains(s));
                    break;
                default:
                    while (ring.TryTake(out int s, out long t))
                    {
                        got.Add(t);
                        ring.Release(s);
                    }

                    break;
            }
        }

        ring.Poll(_ => true);
        while (ring.TryTake(out int s, out long t))
        {
            got.Add(t);
            ring.Release(s);
        }

        Assert.Equal(Enumerable.Range(0, (int)next).Select(i => (long)i), got);   // consecutive tickets (skipped ones never got a number), in order
    }

    // ---------- TileResidency ----------

    [Fact]
    public void TileResidency_EvictsLeastRecentlyUsed()
    {
        var r = new TileResidency(2);
        r.Request(new(0, 0));
        r.Request(new(1, 0));
        r.Request(new(0, 0));                       // (1,0) is now the oldest
        ResidencyResult third = r.Request(new(2, 0));
        Assert.Equal(new AtlasTileKey(1, 0), third.Evicted);
        Assert.True(third.NeedsUpload);
        Assert.True(r.Contains(new(0, 0)));
        Assert.False(r.Contains(new(1, 0)));
    }

    [Fact]
    public void TileResidency_ResidentTileNeedsNoUpload_UntilInvalidated()
    {
        var r = new TileResidency(4);
        int slot = r.Request(new(5, 5)).Slot;
        ResidencyResult hit = r.Request(new(5, 5));
        Assert.Equal((slot, false), (hit.Slot, hit.NeedsUpload));
        r.Invalidate(new(5, 5));
        r.Invalidate(new(9, 9));                    // not resident: ignored
        ResidencyResult stale = r.Request(new(5, 5));
        Assert.Equal((slot, true), (stale.Slot, stale.NeedsUpload));
        Assert.False(r.Request(new(5, 5)).NeedsUpload);
        Assert.False(r.Contains(new(9, 9)));
    }

    [Fact]
    public void TileResidency_MatchesANaiveModel_OnRandomRequests()
    {
        var rng = new Random(77);
        const int capacity = 5;
        var r = new TileResidency(capacity);
        var model = new List<AtlasTileKey>();   // least recently used first
        for (int i = 0; i < 4000; i++)
        {
            var key = new AtlasTileKey(rng.Next(8), rng.Next(2));
            bool hit = model.Contains(key);
            AtlasTileKey? expectedEvicted = null;
            if (hit) model.Remove(key);
            else if (model.Count == capacity)
            {
                expectedEvicted = model[0];
                model.RemoveAt(0);
            }

            model.Add(key);
            ResidencyResult got = r.Request(key);
            Assert.Equal(!hit, got.NeedsUpload);
            Assert.Equal(expectedEvicted, got.Evicted);
            Assert.Equal(model.Count, r.Resident);
        }

        Assert.Equal(model.Select(k => r.TrySlot(k, out int s) ? s : -1).Distinct().Count(), model.Count);   // every resident tile has its own slot
    }

    [Fact]
    public void TileResidency_ClearForgetsEverything()
    {
        var r = new TileResidency(2);
        r.Request(new(1, 1));
        r.Clear();
        Assert.Equal(0, r.Resident);
        Assert.True(r.Request(new(1, 1)).NeedsUpload);
    }

    // ---------- ImageDiff ----------

    [Fact]
    public void ImageDiff_ReportsMaxMeanAndWorstPixel()
    {
        byte[] a = [10, 10, 10, 255, 0, 0, 0, 0];
        byte[] b = [11, 10, 10, 255, 0, 0, 5, 0];
        ImageDiffResult d = ImageDiff.Compare(a, b, 1);
        Assert.Equal(5, d.MaxDelta);
        Assert.Equal(1, d.DifferingPixels);   // pixel 0 differs by 1 = within tolerance 1; pixel 1 by 5
        Assert.Equal(1, d.WorstPixel);
        Assert.Equal(6.0 / 8, d.MeanDelta, 6);
        Assert.False(d.Within(4));
        Assert.True(ImageDiff.Compare(a, a).Within(0));
        Assert.Throws<ArgumentException>(() => ImageDiff.Compare(a, new byte[4]));
    }

    [Fact]
    public void ImageDiff_HeatMapIsBlackWhereEqual()
    {
        byte[] heat = ImageDiff.HeatMap([1, 2, 3, 4], [1, 2, 3, 4]);
        Assert.Equal([0, 0, 0, 255], heat);
        Assert.Equal(255, ImageDiff.HeatMap([0, 0, 0, 0], [0, 0, 0, 9])[0]);
    }

    [Fact]
    public void Noise_IsDeterministicAndPremultiplied()
    {
        byte[] a = GpuChecks.Noise(16, 16, 5), b = GpuChecks.Noise(16, 16, 5), c = GpuChecks.Noise(16, 16, 6);
        Assert.Equal(a, b);
        Assert.NotEqual(a, c);
        for (int p = 0; p < 256; p++) Assert.True(a[p * 4] <= a[p * 4 + 3] && a[p * 4 + 1] <= a[p * 4 + 3] && a[p * 4 + 2] <= a[p * 4 + 3]);
    }

    [Fact]
    public void BoxBlurCpu_KeepsAConstantImage_AndAveragesAnImpulse()
    {
        byte[] flat = Enumerable.Repeat((byte)100, 5 * 5 * 4).ToArray();
        Assert.Equal(flat, GpuChecks.BoxBlurCpu(flat, 5, 5));
        var impulse = new byte[5 * 5 * 4];
        impulse[(2 * 5 + 2) * 4] = 90;
        byte[] blurred = GpuChecks.BoxBlurCpu(impulse, 5, 5);
        Assert.Equal(10, blurred[(2 * 5 + 2) * 4]);   // 90 / 9
        Assert.Equal(10, blurred[(1 * 5 + 1) * 4]);
        Assert.Equal(0, blurred[(0 * 5 + 0) * 4]);
    }

    // ---------- the GPU checks (skipped without a GL context) ----------

    private static void AssertCheck(string lesson, string fragment)
    {
        GpuCheckResult result = GpuHost.Run(() => GpuChecks.Execute(GpuChecks.All().Single(c => c.Lesson == lesson && c.Name.Contains(fragment))));
        Assert.True(result.Passed, result.ToString());
    }

    [GpuFact]
    public void Gpu_PingPongBlur_EqualsCpuWithinOneLevel() => AssertCheck("38", "ping-pong");

    [GpuFact]
    public void Gpu_PboRing_DeliversEveryFrameInOrder() => AssertCheck("38", "PBO");

    [GpuFact]
    public void Gpu_TileAtlas_UploadsEvictsAndInvalidates() => AssertCheck("38", "atlas");

    [GpuFact]
    public void Gpu_TargetPool_ReusesTheSameTexture() => AssertCheck("38", "pool");
}
