using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Tests;

public class DabRandomTests
{
    private const int N = 20000;
    private static readonly int Channel = RandomChannel.Of("test.channel");

    [Fact]
    public void Value_IsDeterministicAndStateless()
    {
        var a = new DabRandom(123);
        float first = a.Value(10, 0, Channel);
        for (int i = 0; i < 500; i++) _ = a.Value(i, 1, Channel + 1); // unrelated calls
        Assert.Equal(first, a.Value(10, 0, Channel));
        Assert.Equal(first, new DabRandom(123).Value(10, 0, Channel));
    }

    [Fact]
    public void Value_DependsOnEveryInput()
    {
        var r = new DabRandom(1);
        float v = r.Value(5, 0, Channel);
        Assert.NotEqual(v, new DabRandom(2).Value(5, 0, Channel));
        Assert.NotEqual(v, r.Value(6, 0, Channel));
        Assert.NotEqual(v, r.Value(5, 1, Channel));
        Assert.NotEqual(v, r.Value(5, 0, Channel + 1));
    }

    [Fact]
    public void Value_IsInHalfOpenUnitRange_AndRoughlyUniform()
    {
        var r = new DabRandom(42);
        var buckets = new int[10];
        double sum = 0, sumSq = 0;
        for (int i = 0; i < N; i++)
        {
            float u = r.Value(i, 0, Channel);
            Assert.InRange(u, 0f, 0.99999994f);
            buckets[(int)(u * 10)]++;
            sum += u;
            sumSq += u * u;
        }
        double mean = sum / N;
        double variance = sumSq / N - mean * mean;
        Assert.InRange(mean, 0.49, 0.51);                 // sd of the mean is ~0.002
        Assert.InRange(variance, 1.0 / 12 - 0.004, 1.0 / 12 + 0.004);
        foreach (int count in buckets) Assert.InRange(count, 1700, 2300); // expected 2000, sd ~42
    }

    [Fact]
    public void Channels_AreUncorrelated()
    {
        var r = new DabRandom(7);
        int other = RandomChannel.Of("test.other");
        double sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0;
        for (int i = 0; i < N; i++)
        {
            double x = r.Value(i, 0, Channel), y = r.Value(i, 0, other);
            sx += x; sy += y; sxy += x * y; sxx += x * x; syy += y * y;
        }
        double cov = sxy / N - sx / N * (sy / N);
        double corr = cov / Math.Sqrt((sxx / N - sx / N * (sx / N)) * (syy / N - sy / N * (sy / N)));
        Assert.InRange(corr, -0.03, 0.03);                // sd of the estimate is ~0.007
    }

    [Fact]
    public void Signed_IsInMinusOneToOne()
    {
        var r = new DabRandom(9);
        for (int i = 0; i < 1000; i++) Assert.InRange(r.Signed(i, 0, Channel), -1f, 1f);
    }

    [Fact]
    public void RandomChannel_IsStableAndDistinct()
    {
        Assert.Equal(RandomChannel.Of("shape.size"), RandomChannel.Of("shape.size"));
        Assert.NotEqual(RandomChannel.Of("shape.size"), RandomChannel.Of("shape.angle"));
    }
}
