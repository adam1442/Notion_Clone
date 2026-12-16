using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Finish;

/// <summary>
/// The math of Wet Edges (our design, not Photoshop's): rho = mean alpha in the (2r+1)^2 window around the pixel (outside the plane counts as 0);
/// <c>scale = 1 - strength * MaxThinning * smoothstep(0.5, 1, rho)</c>. At a straight stroke edge rho = 0.5 (scale 1: the rim keeps its density);
/// deeper than r pixels inside rho = 1 (scale 1 - strength * MaxThinning: the middle gets thinner). GLSL twin: <c>WetEdgesGlsl</c>.
/// </summary>
public static class WetEdgesMath
{
    public const float MaxThinning = 0.65f;

    /// <summary>Window mean for every pixel, computed with a summed-area table in O(width * height) whatever the radius.</summary>
    public static float[] Neighborhood(AlphaPlane plane, int radius)
    {
        int w = plane.Width, h = plane.Height;
        var sat = new double[(w + 1) * (h + 1)];
        for (int y = 0; y < h; y++)
        {
            double row = 0;
            for (int x = 0; x < w; x++)
            {
                row += plane.Data[y * w + x];
                sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row;
            }
        }

        double area = (2.0 * radius + 1) * (2.0 * radius + 1);
        var mean = new float[w * h];
        for (int y = 0; y < h; y++)
        {
            int y0 = Math.Max(0, y - radius), y1 = Math.Min(h - 1, y + radius) + 1;
            for (int x = 0; x < w; x++)
            {
                int x0 = Math.Max(0, x - radius), x1 = Math.Min(w - 1, x + radius) + 1;
                double sum = sat[y1 * (w + 1) + x1] - sat[y0 * (w + 1) + x1] - sat[y1 * (w + 1) + x0] + sat[y0 * (w + 1) + x0];
                mean[y * w + x] = (float)(sum / area);
            }
        }

        return mean;
    }

    public static float Scale(float rho, float strength)
    {
        float t = Math.Clamp((rho - 0.5f) / 0.5f, 0f, 1f);
        return 1f - strength * MaxThinning * (t * t * (3f - 2f * t));
    }
}

/// <summary>Wet Edges, Order 800 (no per-dab effect): an <see cref="IStrokeAlphaFilter"/> that thins the interior of the stroke.</summary>
public sealed class WetEdges : BrushParameter<WetEdges>, IStrokeAlphaFilter
{
    public override int Order => 800;

    /// <summary>0..1; 0 = off.</summary>
    public float Strength { get; set => field = Math.Clamp(value, 0f, 1f); } = 0.8f;

    /// <summary>Rim width in pixels, 1..8 (the shader loops over (2r+1)^2 texels, so it is capped).</summary>
    public int Radius { get; set => field = Math.Clamp(value, 1, 8); } = 4;

    public override void Apply(ref DabDraft dab, in DabContext context) { }

    /// <summary>The window is (2r+1)² around each pixel, so r pixels of context are enough.</summary>
    public int Margin => Radius;

    public void Apply(AlphaPlane plane)
    {
        if (Strength <= 0f) return;

        float[] mean = WetEdgesMath.Neighborhood(plane, Radius);
        for (int i = 0; i < plane.Data.Length; i++)
        {
            if (plane.Data[i] > 0f) plane.Data[i] *= WetEdgesMath.Scale(mean[i], Strength);
        }
    }
}
