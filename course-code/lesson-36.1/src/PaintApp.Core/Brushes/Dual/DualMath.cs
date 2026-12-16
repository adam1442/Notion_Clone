using System.Numerics;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Core.Brushes.Dual;

public enum DualMode
{
    /// <summary>The primary tip paints only inside the dual stamps: alpha' = alpha * mask.</summary>
    Multiply,

    /// <summary>The primary tip paints only outside the dual stamps: alpha' = alpha * (1 - mask).</summary>
    Subtract,
}

/// <summary>Settings of the dual mask. Distances are in units of the primary radius (1 = the primary tip's radius).</summary>
public readonly record struct DualParams(float Size, float Spacing, float Scatter, int Count, float Hardness, DualMode Mode, bool PerTip)
{
    /// <summary>Cell edge of the stamp lattice: 2 * radius * spacing (spacing is a fraction of the dual diameter).</summary>
    public float Cell => 2f * Size * Spacing;
}

/// <summary>
/// Dual Brush mask: a lattice of cells, each holding <c>Count</c> round stamps at hashed positions. Pure functions;
/// the fragment shader in BrushRenderer repeats exactly this code. Our design, not Photoshop's algorithm
/// (Photoshop stamps a second brush along its own path; we use an analytic cell mask so CPU and GPU agree).
/// </summary>
public static class DualMath
{
    /// <summary>Spacing below this would let stamps reach beyond the 3x3 cell neighborhood the search looks at.</summary>
    public const float MinSpacing = 0.5f;

    /// <summary>Soft edge width (in stamp radii). Fixed (not fwidth) so CPU and GPU match.</summary>
    public const float EdgeSoftness = 0.05f;

    /// <summary>Seed as an integer: dab seeds are k / 2^24, so this is exact in float32.</summary>
    public static uint SeedOf(float dabSeed) => (uint)(dabSeed * 16777216f);

    /// <summary>Bijective 32-bit mixer (the same steps as MurmurHash3's finalizer variant by Chris Wellons, public domain).</summary>
    private static uint Mix(uint h)
    {
        unchecked
        {
            h ^= h >> 16;
            h *= 0x7feb352du;
            h ^= h >> 15;
            h *= 0x846ca68bu;
            h ^= h >> 16;
            return h;
        }
    }

    /// <summary>Chained integer hash of (seed, salt, cell, stamp index) mapped to [0, 1). Integer-only: identical on CPU and GPU.</summary>
    public static float Hash(uint seed, int cx, int cy, int k, uint salt)
    {
        unchecked
        {
            uint h = Mix(seed * 2654435761u + salt * 0x9E3779B9u);
            h = Mix(h ^ (uint)cx);
            h = Mix(h + (uint)cy);
            h = Mix(h ^ ((uint)k * 0x27d4eb2fu));
            return (h & 0xFFFFFFu) / 16777216f;
        }
    }

    /// <summary>The space the lattice lives in: tip-local (moves with each dab) or canvas pixels divided by the primary radius (fixed on the canvas).</summary>
    public static Vector2 Space(in Dab dab, Vector2 pixel, bool perTip) =>
        perTip ? TipMath.ToLocal(in dab, pixel) : (pixel / (dab.Diameter * 0.5f));

    /// <summary>Mask 0..1 at point <paramref name="p"/>: union (max) of the stamps of the 3x3 cells around it.</summary>
    public static float Mask(Vector2 p, in DualParams d, uint seed)
    {
        float g = d.Cell;
        int cx0 = (int)MathF.Floor(p.X / g);
        int cy0 = (int)MathF.Floor(p.Y / g);
        float best = 0f;

        for (int dy = -1; dy <= 1; dy++)
        {
            for (int dx = -1; dx <= 1; dx++)
            {
                int cx = cx0 + dx, cy = cy0 + dy;
                for (int k = 0; k < d.Count; k++)
                {
                    float scatter = k == 0 ? d.Scatter : 1f; // extra stamps are always free inside the cell
                    float ox = (Hash(seed, cx, cy, k, 1u) - 0.5f) * scatter;
                    float oy = (Hash(seed, cx, cy, k, 2u) - 0.5f) * scatter;
                    var center = new Vector2((cx + 0.5f + ox) * g, (cy + 0.5f + oy) * g);
                    float dist = (p - center).Length() / d.Size;
                    best = MathF.Max(best, TipMath.Edge(dist, d.Hardness, EdgeSoftness));
                }
            }
        }

        return best;
    }

    public static float Apply(float alpha, float mask, DualMode mode) =>
        mode == DualMode.Subtract ? alpha * (1f - mask) : alpha * mask;
}
