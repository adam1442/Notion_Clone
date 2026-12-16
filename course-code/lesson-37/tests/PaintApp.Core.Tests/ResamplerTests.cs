using PaintApp.Core.Geometry;
using PaintApp.Core.Transforms;

namespace PaintApp.Core.Tests;

public class ResamplerTests
{
    /// <summary>Premultiplied RGBA8 noise (seeded): every color channel is at most alpha, as in real layers.</summary>
    private static byte[] RandomRgba(int width, int height, int seed)
    {
        var random = new Random(seed);
        var data = new byte[width * height * 4];
        for (int i = 0; i < data.Length; i += 4)
        {
            int a = random.Next(256);
            data[i] = (byte)random.Next(a + 1);
            data[i + 1] = (byte)random.Next(a + 1);
            data[i + 2] = (byte)random.Next(a + 1);
            data[i + 3] = (byte)a;
        }
        return data;
    }

    private static byte[] Gray(int width, int height) =>
        Enumerable.Range(0, width * height).Select(i => (byte)(i + 1)).ToArray();

    [Theory]
    [InlineData(ResampleMode.Nearest)]
    [InlineData(ResampleMode.Bilinear)]
    public void Identity_ReproducesTheImageByteForByte(ResampleMode mode)
    {
        byte[] src = RandomRgba(7, 5, 11);
        byte[] result = Resampler.Resample(src, 7, 5, 4, Affine2.Identity, mode, new PixelRect(0, 0, 7, 5));
        Assert.Equal(src, result);
    }

    [Theory]
    [InlineData(ResampleMode.Nearest)]
    [InlineData(ResampleMode.Bilinear)]
    public void IntegerTranslation_ShiftsExactly_AndLeavesTheRestTransparent(ResampleMode mode)
    {
        byte[] src = RandomRgba(6, 4, 5);
        var dest = new PixelRect(0, 0, 9, 6);
        byte[] result = Resampler.Resample(src, 6, 4, 4, Affine2.Translation(2, 1), mode, dest);

        for (int y = 0; y < 6; y++)
        {
            for (int x = 0; x < 9; x++)
            {
                bool inside = x >= 2 && x < 8 && y >= 1 && y < 5;
                for (int c = 0; c < 4; c++)
                {
                    byte expected = inside ? src[((y - 1) * 6 + (x - 2)) * 4 + c] : (byte)0;
                    Assert.Equal(expected, result[(y * 9 + x) * 4 + c]);
                }
            }
        }
    }

    [Fact]
    public void Rotate90Clockwise_Nearest_IsAnExactPermutation()
    {
        byte[] src = Gray(4, 4);
        byte[] result = Resampler.Resample(src, 4, 4, 1, Affine2.Rotation(90, 2, 2), ResampleMode.Nearest, new PixelRect(0, 0, 4, 4));

        // source pixel (i, j) lands on (3 − j, i): the top-left pixel goes to the top-right corner
        for (int j = 0; j < 4; j++)
            for (int i = 0; i < 4; i++)
                Assert.Equal(src[j * 4 + i], result[i * 4 + (3 - j)]);
    }

    [Fact]
    public void ScaleUpByTwo_Nearest_DuplicatesEveryPixelIntoA2x2Block()
    {
        byte[] src = [10, 20, 30, 40];
        byte[] result = Resampler.Resample(src, 2, 2, 1, Affine2.Scale(2, 2), ResampleMode.Nearest, new PixelRect(0, 0, 4, 4));
        Assert.Equal(new byte[] { 10, 10, 20, 20, 10, 10, 20, 20, 30, 30, 40, 40, 30, 30, 40, 40 }, result);
    }

    [Fact]
    public void Bilinear_HalfPixelShift_AveragesTheTwoNeighbors_AndTheEdgeFades()
    {
        byte[] src = [0, 100, 200];
        byte[] result = Resampler.Resample(src, 3, 1, 1, Affine2.Translation(0.5, 0), ResampleMode.Bilinear, new PixelRect(0, 0, 4, 1));
        Assert.Equal(new byte[] { 0, 50, 150, 100 }, result);   // the last value: (200 + outside 0) / 2
    }

    [Fact]
    public void Bilinear_InterpolatesPremultipliedValues_SoColorDoesNotBleedFromTransparentPixels()
    {
        // opaque red next to fully transparent: halfway must be 50 % alpha RED, i.e. premultiplied (128, 0, 0, 128)
        byte[] src = [255, 0, 0, 255, 0, 0, 0, 0];
        byte[] result = Resampler.Resample(src, 2, 1, 4, Affine2.Translation(0.5, 0), ResampleMode.Bilinear, new PixelRect(1, 0, 1, 1));
        Assert.Equal(new byte[] { 128, 0, 0, 128 }, result);
    }

    [Fact]
    public void Bilinear_NeverBreaksThePremultipliedInvariant()
    {
        byte[] src = RandomRgba(23, 17, 99);
        Affine2 m = Affine2.Compose(11, 8, 1.7, 0.6, 33, 4, -3);
        PixelRect dest = Resampler.Footprint(23, 17, m, ResampleMode.Bilinear, new PixelRect(-50, -50, 200, 200));
        byte[] result = Resampler.Resample(src, 23, 17, 4, m, ResampleMode.Bilinear, dest);

        for (int i = 0; i < result.Length; i += 4)
        {
            Assert.True(result[i] <= result[i + 3] && result[i + 1] <= result[i + 3] && result[i + 2] <= result[i + 3]);
        }
    }

    [Fact]
    public void FarAwayDestination_IsFullyTransparent()
    {
        byte[] src = RandomRgba(5, 5, 1);
        byte[] result = Resampler.Resample(src, 5, 5, 4, Affine2.Translation(500, 500), ResampleMode.Bilinear, new PixelRect(0, 0, 8, 8));
        Assert.All(result, b => Assert.Equal(0, b));
    }

    [Theory]
    [InlineData(ResampleMode.Nearest)]
    [InlineData(ResampleMode.Bilinear)]
    public void Footprint_ContainsEveryNonZeroPixel(ResampleMode mode)
    {
        byte[] src = Enumerable.Repeat((byte)255, 20 * 10).ToArray();
        Affine2 m = Affine2.Compose(10, 5, 1.3, 1.3, 45, 30, 20);
        var big = new PixelRect(0, 0, 120, 120);

        byte[] everything = Resampler.Resample(src, 20, 10, 1, m, mode, big);
        PixelRect footprint = Resampler.Footprint(20, 10, m, mode, big);

        for (int y = 0; y < 120; y++)
        {
            for (int x = 0; x < 120; x++)
            {
                bool inside = x >= footprint.X && x < footprint.Right && y >= footprint.Y && y < footprint.Bottom;
                if (!inside) Assert.Equal(0, everything[y * 120 + x]);
            }
        }
        Assert.False(footprint.IsEmpty);
    }

    [Fact]
    public void Footprint_IsClippedToTheClipRectangle_AndEmptyWhenOutside()
    {
        var clip = new PixelRect(0, 0, 50, 50);
        PixelRect partly = Resampler.Footprint(40, 40, Affine2.Translation(30, 30), ResampleMode.Nearest, clip);
        Assert.Equal(new PixelRect(30, 30, 20, 20), partly);
        Assert.True(Resampler.Footprint(10, 10, Affine2.Translation(500, 0), ResampleMode.Nearest, clip).IsEmpty);
        Assert.True(Resampler.Footprint(10, 10, new Affine2(double.NaN, 0, 0, 1, 0, 0), ResampleMode.Nearest, clip).IsEmpty);
    }

    [Fact]
    public void BadArguments_AreRejectedWithClearErrors()
    {
        byte[] src = new byte[16];
        var dest = new PixelRect(0, 0, 2, 2);
        Assert.Throws<ArgumentException>(() => Resampler.Resample(src, 2, 2, 4, Affine2.Scale(0, 1), ResampleMode.Nearest, dest));
        Assert.Throws<ArgumentException>(() => Resampler.Resample(src, 3, 2, 4, Affine2.Identity, ResampleMode.Nearest, dest));
        Assert.Throws<ArgumentOutOfRangeException>(() => Resampler.Resample(src, 2, 2, 3, Affine2.Identity, ResampleMode.Nearest, dest));
        Assert.Empty(Resampler.Resample(src, 2, 2, 4, Affine2.Identity, ResampleMode.Nearest, PixelRect.Empty));
    }

    [Fact]
    public void SameInputs_GiveTheSameBytes_Twice()
    {
        byte[] src = RandomRgba(16, 16, 3);
        Affine2 m = Affine2.Compose(8, 8, 0.8, 1.2, 21, 2, 1);
        var dest = new PixelRect(-4, -4, 28, 28);
        Assert.Equal(
            Resampler.Resample(src, 16, 16, 4, m, ResampleMode.Bilinear, dest),
            Resampler.Resample(src, 16, 16, 4, m, ResampleMode.Bilinear, dest));
    }
}
