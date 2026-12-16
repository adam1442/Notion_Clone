namespace PaintApp.Core.Gpu;

/// <summary>Seeded test images (lesson 38): the same bytes on every run and every machine, so a failing GPU comparison can be reproduced anywhere.</summary>
public static class TestPattern
{
    /// <summary>Premultiplied RGBA8 noise, row 0 = top. <paramref name="opaque"/>: alpha 255 everywhere.</summary>
    public static byte[] Noise(int width, int height, int seed, bool opaque = false)
    {
        var rng = new Random(seed);
        var data = new byte[width * height * 4];
        for (int p = 0; p < width * height; p++)
        {
            int a = opaque ? 255 : rng.Next(256);
            data[p * 4] = (byte)(rng.Next(256) * a / 255);
            data[p * 4 + 1] = (byte)(rng.Next(256) * a / 255);
            data[p * 4 + 2] = (byte)(rng.Next(256) * a / 255);
            data[p * 4 + 3] = (byte)a;
        }

        return data;
    }

    /// <summary>A smooth, recognizable picture (gradients + a diagonal + a ring) for figures: noise is useless for the human eye.</summary>
    public static byte[] Picture(int width, int height)
    {
        var data = new byte[width * height * 4];
        for (int y = 0; y < height; y++)
        {
            for (int x = 0; x < width; x++)
            {
                double dx = x - width / 2.0, dy = y - height / 2.0;
                double ring = Math.Abs(Math.Sqrt(dx * dx + dy * dy) - Math.Min(width, height) * 0.32) < 2.5 ? 1 : 0;
                int r = (int)(255.0 * x / Math.Max(1, width - 1));
                int g = (int)(255.0 * y / Math.Max(1, height - 1));
                int b = Math.Abs(x - y) < 2 ? 255 : 90;
                int o = (y * width + x) * 4;
                data[o] = (byte)(ring > 0 ? 255 : r);
                data[o + 1] = (byte)(ring > 0 ? 255 : g);
                data[o + 2] = (byte)(ring > 0 ? 255 : b);
                data[o + 3] = 255;
            }
        }

        return data;
    }
}
