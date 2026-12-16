using System.Numerics;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;
using PaintApp.Core.Transforms;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 41: Distort, Perspective and Warp. Pure math first, then resamplers, then the controllers, then the whole session.</summary>
public class DistortWarpTests
{
    private const int W = 200, H = 120;
    private static readonly PixelRect Whole = new(0, 0, W, H);
    private static readonly Vector4 Red = new(1f, 0f, 0f, 1f);

    private static readonly Quad Rect = Quad.FromRect(new PixelRect(20, 10, 40, 30));
    private static readonly PixelRect Box = new(20, 10, 40, 30);

    private static void Near((double X, double Y) a, (double X, double Y) b, double tol = 1e-6)
    {
        Assert.True(Math.Abs(a.X - b.X) <= tol && Math.Abs(a.Y - b.Y) <= tol, $"({a.X}, {a.Y}) is not ({b.X}, {b.Y})");
    }

    /// <summary>Opaque gradient: red grows with x, green with y. Premultiplied = straight because alpha is 255.</summary>
    private static byte[] Gradient(int w, int h)
    {
        var bytes = new byte[w * h * 4];
        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                int i = (y * w + x) * 4;
                bytes[i] = (byte)(x * 255 / Math.Max(1, w - 1));
                bytes[i + 1] = (byte)(y * 255 / Math.Max(1, h - 1));
                bytes[i + 2] = 128;
                bytes[i + 3] = 255;
            }
        }

        return bytes;
    }

    private static int MaxDifference(byte[] a, byte[] b)
    {
        Assert.Equal(a.Length, b.Length);
        int max = 0;
        for (int i = 0; i < a.Length; i++) max = Math.Max(max, Math.Abs(a[i] - b[i]));
        return max;
    }

    private static (double X, double Y) Intersect((double X, double Y) a, (double X, double Y) b, (double X, double Y) c, (double X, double Y) d)
    {
        double d1x = b.X - a.X, d1y = b.Y - a.Y, d2x = d.X - c.X, d2y = d.Y - c.Y;
        double t = ((c.X - a.X) * d2y - (c.Y - a.Y) * d2x) / (d1x * d2y - d1y * d2x);
        return (a.X + t * d1x, a.Y + t * d1y);
    }

    // ───────────── Homography ─────────────

    [Fact]
    public void FromAffine_GivesTheSamePointsAsTheAffine()
    {
        Affine2 a = Affine2.Rotation(30, 5, 7).Then(Affine2.Translation(3, -2));
        Homography h = Homography.FromAffine(a);
        foreach ((double x, double y) in new[] { (0.0, 0.0), (10.0, 4.0), (-3.5, 20.25) })
            Near(h.Apply(x, y), a.Apply(x, y), 1e-9);
    }

    [Fact]
    public void Then_DoesTheFirstOneFirst()
    {
        Homography.TryFromQuad(40, 30, new Quad((0, 0), (50, 5), (45, 40), (-5, 30)), out Homography p);
        Homography t = Homography.FromAffine(Affine2.Translation(100, 50));
        (double x, double y) = p.Apply(12, 9);
        Near(p.Then(t).Apply(12, 9), (x + 100, y + 50), 1e-9);
        Near(t.Then(p).Apply(12, 9), p.Apply(112, 59), 1e-9);
    }

    [Fact]
    public void TryInvert_UndoesTheMapping()
    {
        Assert.True(Homography.TryFromQuad(40, 30, new Quad((10, 5), (70, 15), (60, 60), (5, 45)), out Homography h));
        Assert.True(h.TryInvert(out Homography back));
        for (int y = 0; y <= 30; y += 6)
            for (int x = 0; x <= 40; x += 8)
            {
                (double px, double py) = h.Apply(x, y);
                Near(back.Apply(px, py), (x, y), 1e-8);
            }
    }

    [Fact]
    public void TryInvert_FailsForASingularMatrix()
    {
        Assert.False(new Homography(1, 2, 3, 2, 4, 6, 0, 0, 1).TryInvert(out _));
    }

    [Fact]
    public void FromQuad_MapsTheFourCornersExactly()
    {
        var quad = new Quad((10, 5), (70, 15), (60, 60), (5, 45));
        Assert.True(Homography.TryFromQuad(40, 30, quad, out Homography h));
        Near(h.Apply(0, 0), quad.P0);
        Near(h.Apply(40, 0), quad.P1);
        Near(h.Apply(40, 30), quad.P2);
        Near(h.Apply(0, 30), quad.P3);
    }

    [Fact]
    public void FromQuad_OfAParallelogram_IsAnAffineTransform()
    {
        Quad parallelogram = Quad.Transform(Box, Affine2.Rotation(20, 40, 25).Then(Affine2.Translation(7, 3)));
        Assert.True(Homography.TryFromQuad(Box.Width, Box.Height, new Quad(
            parallelogram.P0, parallelogram.P1, parallelogram.P2, parallelogram.P3), out Homography h));
        Assert.Equal(0, h.M20, 9);
        Assert.Equal(0, h.M21, 9);
        Assert.True(parallelogram.IsParallelogram());
    }

    [Fact]
    public void FromQuad_TheCenterLandsWhereTheDiagonalsCross()
    {
        // A property of every homography that no formula copy can fake: the center of the box is where the two diagonals cross,
        // and projective maps keep "diagonals" diagonals, so the image of the center is the crossing of the image diagonals.
        var quad = new Quad((10, 5), (70, 15), (60, 60), (5, 45));
        Assert.True(Homography.TryFromQuad(40, 30, quad, out Homography h));
        Near(h.Apply(20, 15), Intersect(quad.P0, quad.P2, quad.P1, quad.P3), 1e-8);
    }

    [Fact]
    public void FromQuad_KeepsStraightLinesStraight()
    {
        Assert.True(Homography.TryFromQuad(40, 30, new Quad((10, 5), (70, 15), (60, 60), (5, 45)), out Homography h));
        (double ax, double ay) = h.Apply(2, 3);
        (double bx, double by) = h.Apply(22, 13);
        (double cx, double cy) = h.Apply(38, 21);                         // same line y = 3 + (x-2)/2
        double cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        Assert.True(Math.Abs(cross) < 1e-6, $"cross {cross}");
    }

    [Fact]
    public void FromQuad_RejectsBowTieConcaveAndCollinearQuads()
    {
        Assert.False(Homography.TryFromQuad(40, 30, new Quad((0, 0), (40, 30), (40, 0), (0, 30)), out _));          // bow-tie
        Assert.False(Homography.TryFromQuad(40, 30, new Quad((0, 0), (40, 0), (10, 8), (0, 30)), out _));           // reflex corner
        Assert.False(Homography.TryFromQuad(40, 30, new Quad((0, 0), (20, 0), (40, 0), (0, 0)), out _));            // flat
        Assert.False(Homography.TryFromQuad(0, 30, Rect, out _));
    }

    [Fact]
    public void TryApply_RefusesAPointBehindTheHorizon()
    {
        var h = new Homography(1, 0, 0, 0, 1, 0, -0.01, 0, 1);      // w = 1 − 0.01·x: the horizon is the line x = 100
        Assert.True(h.TryApply(50, 10, out double x, out _));
        Assert.Equal(100, x, 9);
        Assert.False(h.TryApply(100, 10, out _, out _));
        Assert.False(h.TryApply(200, 10, out _, out _));
        Assert.True(double.IsNaN(h.Apply(200, 10).X));
    }

    // ───────────── Quad ─────────────

    [Fact]
    public void IsStrictlyConvex_AcceptsRectanglesAndMirrors_RejectsTheRest()
    {
        Assert.True(Rect.IsStrictlyConvex());
        Assert.True(new Quad(Rect.P1, Rect.P0, Rect.P3, Rect.P2).IsStrictlyConvex());                               // mirrored: still convex
        Assert.False(new Quad((0, 0), (40, 30), (40, 0), (0, 30)).IsStrictlyConvex());
        Assert.False(new Quad((0, 0), (10, 0), (3, 3), (0, 10)).IsStrictlyConvex());
        Assert.False(new Quad((0, 0), (10, 0), (20, 0), (30, 0)).IsStrictlyConvex());
        Assert.False(new Quad((0, 0), (double.NaN, 0), (10, 10), (0, 10)).IsStrictlyConvex());
    }

    [Fact]
    public void Contains_WorksForBothOrientationsAndTheBorder()
    {
        Assert.True(Rect.Contains(40, 25));
        Assert.True(Rect.Contains(20, 10));
        Assert.False(Rect.Contains(61, 25));
        var mirrored = new Quad(Rect.P1, Rect.P0, Rect.P3, Rect.P2);
        Assert.True(mirrored.Contains(40, 25));
        Assert.False(mirrored.Contains(19, 25));
    }

    [Fact]
    public void TryToAffine_ReproducesTheMatrixThatMadeTheQuad()
    {
        Affine2 m = Affine2.Rotation(25, 40, 25).Then(Affine2.Scale(1.5, 0.75, 10, 10)).Then(Affine2.Translation(11, -4));
        Assert.True(Quad.Transform(Box, m).TryToAffine(Box, out Affine2 back));
        foreach ((double x, double y) in new[] { (20.0, 10.0), (60.0, 40.0), (33.0, 21.0) })
            Near(back.Apply(x, y), m.Apply(x, y), 1e-9);
        Assert.False(new Quad((20, 10), (60, 10), (70, 40), (20, 40)).TryToAffine(Box, out _));                       // a trapezoid has no affine matrix
    }

    // ───────────── QuadMath ─────────────

    [Fact]
    public void MoveCorner_MovesOnlyThatCorner()
    {
        Quad q = QuadMath.MoveCorner(Rect, 2, (60, 40), (65, 52), TransformModifiers.None);
        Assert.Equal((65.0, 52.0), q.P2);
        Assert.Equal(Rect.P0, q.P0);
        Assert.Equal(Rect.P1, q.P1);
        Assert.Equal(Rect.P3, q.P3);
    }

    [Fact]
    public void MoveCorner_ShiftLocksTheDominantAxis_AltMovesTheOppositeCornerTheOtherWay()
    {
        Quad locked = QuadMath.MoveCorner(Rect, 0, (20, 10), (30, 12), TransformModifiers.Shift);
        Assert.Equal((30.0, 10.0), locked.P0);

        Quad symmetric = QuadMath.MoveCorner(Rect, 0, (20, 10), (24, 13), TransformModifiers.Alt);
        Assert.Equal((24.0, 13.0), symmetric.P0);
        Assert.Equal((56.0, 37.0), symmetric.P2);
    }

    [Fact]
    public void MoveEdge_MovesBothEnds()
    {
        Quad q = QuadMath.MoveEdge(Rect, 1, (60, 25), (66, 27), TransformModifiers.None);   // right edge = corners 1 and 2
        Assert.Equal((66.0, 12.0), q.P1);
        Assert.Equal((66.0, 42.0), q.P2);
        Assert.Equal(Rect.P0, q.P0);
    }

    [Theory]
    [InlineData(0), InlineData(1), InlineData(2), InlineData(3)]
    public void Perspective_MirrorsTheMoveOnTheNeighbor(int corner)
    {
        Quad horizontal = QuadMath.Perspective(Rect, corner, (0, 0), (7, 2));       // dominant axis = x
        Assert.Equal(Rect[corner].X + 7, horizontal[corner].X);
        Assert.Equal(Rect[corner].Y, horizontal[corner].Y);
        Assert.Equal(Rect[corner ^ 1].X - 7, horizontal[corner ^ 1].X);
        Assert.Equal(Rect[corner ^ 1].Y, horizontal[corner ^ 1].Y);

        Quad vertical = QuadMath.Perspective(Rect, corner, (0, 0), (2, -9));        // dominant axis = y
        Assert.Equal(Rect[corner].Y - 9, vertical[corner].Y);
        Assert.Equal(Rect[3 - corner].Y + 9, vertical[3 - corner].Y);
        Assert.Equal(Rect[corner].X, vertical[corner].X);
    }

    [Fact]
    public void RotateAll_TurnsAroundTheCentroid()
    {
        var square = Quad.FromRect(new PixelRect(0, 0, 20, 20));
        Quad q = QuadMath.RotateAll(square, (20, 10), (10, 20), TransformModifiers.None);      // pointer swept 90° clockwise
        Near(q.P0, square.P1, 1e-9);                                                              // top-left went to top-right
        Near(q.Centroid, square.Centroid, 1e-9);
    }

    [Fact]
    public void Functions_AreFunctionsOfTheirArguments()
    {
        Quad a = QuadMath.MoveCorner(Rect, 1, (60, 10), (71, 3), TransformModifiers.Alt);
        Quad b = QuadMath.MoveCorner(Rect, 1, (60, 10), (71, 3), TransformModifiers.Alt);
        Assert.Equal(a, b);
    }

    // ───────────── ProjectiveResampler ─────────────

    [Theory]
    [InlineData(ResampleMode.Nearest)]
    [InlineData(ResampleMode.Bilinear)]
    public void Identity_ReturnsTheSourceUntouched(ResampleMode mode)
    {
        byte[] src = Gradient(40, 30);
        byte[] result = ProjectiveResampler.Resample(src, 40, 30, 4, Homography.Identity, mode, new PixelRect(0, 0, 40, 30));
        Assert.Equal(src, result);
    }

    [Fact]
    public void AnAffineHomography_AgreesWithTheAffineResampler()
    {
        byte[] src = Gradient(40, 30);
        Affine2 a = Affine2.Rotation(30, 20, 15).Then(Affine2.Translation(30, 20));
        PixelRect dest = Resampler.Footprint(40, 30, a, ResampleMode.Bilinear, new PixelRect(0, 0, 200, 150));
        byte[] affine = Resampler.Resample(src, 40, 30, 4, a, ResampleMode.Bilinear, dest);
        byte[] projective = ProjectiveResampler.Resample(src, 40, 30, 4, Homography.FromAffine(a), ResampleMode.Bilinear, dest);
        Assert.True(MaxDifference(affine, projective) <= 1);
    }

    [Fact]
    public void ACornerOfTheSource_LandsAtTheCornerOfTheQuad()
    {
        byte[] src = Gradient(40, 30);
        var quad = new Quad((10, 5), (70, 15), (60, 60), (5, 45));
        Assert.True(Homography.TryFromQuad(40, 30, quad, out Homography h));
        (double X, double Y) target = h.Apply(10.5, 10.5);                                            // the center of source pixel (10, 10)
        PixelRect dest = new(0, 0, 100, 80);
        byte[] result = ProjectiveResampler.Resample(src, 40, 30, 4, h, ResampleMode.Nearest, dest);
        int o = ((int)Math.Floor(target.Y) * dest.Width + (int)Math.Floor(target.X)) * 4;
        Assert.InRange(result[o], src[(10 * 40 + 10) * 4] - 14, src[(10 * 40 + 10) * 4] + 14);        // within one source pixel of the gradient
        Assert.Equal(255, result[o + 3]);
    }

    [Fact]
    public void BehindTheHorizon_NothingIsPainted()
    {
        byte[] src = Gradient(40, 30);
        var quad = new Quad((0, 0), (40, 0), (22, 60), (18, 60));                                     // a strong funnel: the horizon is close below
        Assert.True(Homography.TryFromQuad(40, 30, quad, out Homography h));
        var dest = new PixelRect(-40, -60, 120, 260);
        byte[] result = ProjectiveResampler.Resample(src, 40, 30, 4, h, ResampleMode.Nearest, dest);
        int painted = 0, outside = 0;
        for (int row = 0; row < dest.Height; row++)
            for (int col = 0; col < dest.Width; col++)
            {
                if (result[(row * dest.Width + col) * 4 + 3] == 0) continue;
                painted++;
                if (!quad.Contains(dest.X + col + 0.5, dest.Y + row + 0.5)) outside++;
            }

        Assert.True(painted > 500);
        Assert.Equal(0, outside);                                                                      // no mirrored ghost beyond the horizon
    }

    [Fact]
    public void Footprint_CoversEveryPaintedPixel()
    {
        byte[] src = Gradient(40, 30);
        var quad = new Quad((15, 8), (75, 20), (62, 70), (4, 48));
        Assert.True(Homography.TryFromQuad(40, 30, quad, out Homography h));
        var big = new PixelRect(-20, -20, 140, 130);
        PixelRect foot = ProjectiveResampler.Footprint(40, 30, h, ResampleMode.Bilinear, big);
        byte[] result = ProjectiveResampler.Resample(src, 40, 30, 4, h, ResampleMode.Bilinear, big);
        for (int row = 0; row < big.Height; row++)
            for (int col = 0; col < big.Width; col++)
            {
                if (result[(row * big.Width + col) * 4 + 3] == 0) continue;
                int x = big.X + col, y = big.Y + row;
                Assert.True(x >= foot.X && x < foot.Right && y >= foot.Y && y < foot.Bottom, $"pixel {x},{y} is outside {foot}");
            }
    }

    [Fact]
    public void ASingularMatrix_Throws()
    {
        Assert.Throws<ArgumentException>(() => ProjectiveResampler.Resample(Gradient(4, 4), 4, 4, 4,
            new Homography(1, 2, 3, 2, 4, 6, 0, 0, 1), ResampleMode.Nearest, new PixelRect(0, 0, 4, 4)));
    }

    // ───────────── WarpGrid and MeshResampler ─────────────

    [Fact]
    public void AFlatGrid_IsTheLinearMap()
    {
        var q = new Quad((10, 5), (70, 15), (80, 62), (20, 52));                                      // a parallelogram
        WarpGrid grid = WarpGrid.FromQuad(q);
        Near(grid.Evaluate(0, 0), q.P0);
        Near(grid.Evaluate(1, 0), q.P1);
        Near(grid.Evaluate(1, 1), q.P2);
        Near(grid.Evaluate(0, 1), q.P3);
        Near(grid.Evaluate(0.25, 0.8), (10 + 0.25 * 60 + 0.8 * 10, 5 + 0.25 * 10 + 0.8 * 47), 1e-9);
        Assert.True(grid.IsFlat());
    }

    [Fact]
    public void MovingAHandle_BendsTheSurface_ButNeverTheCorners()
    {
        WarpGrid flat = WarpGrid.FromQuad(Rect);
        WarpGrid bent = flat.With(1, 1, (flat[1, 1].X, flat[1, 1].Y - 25)).With(2, 1, (flat[2, 1].X, flat[2, 1].Y - 25));
        Near(bent.Evaluate(0, 0), Rect.P0);
        Near(bent.Evaluate(1, 0), Rect.P1);
        Near(bent.Evaluate(1, 1), Rect.P2);
        Near(bent.Evaluate(0, 1), Rect.P3);
        Assert.True(bent.Evaluate(0.5, 0.5).Y < flat.Evaluate(0.5, 0.5).Y - 5);
        Assert.False(bent.IsFlat());
        Assert.False(bent.Equals(flat));
        Assert.True(flat.Equals(WarpGrid.FromQuad(Rect)));
    }

    [Fact]
    public void ASurfacePoint_StaysInsideTheHullOfTheControlPoints()
    {
        WarpGrid g = WarpGrid.FromQuad(Rect).With(1, 2, (10, 90)).With(2, 0, (90, -20));
        double minX = double.MaxValue, maxX = double.MinValue, minY = double.MaxValue, maxY = double.MinValue;
        for (int j = 0; j < 4; j++)
            for (int i = 0; i < 4; i++)
            {
                minX = Math.Min(minX, g[i, j].X); maxX = Math.Max(maxX, g[i, j].X);
                minY = Math.Min(minY, g[i, j].Y); maxY = Math.Max(maxY, g[i, j].Y);
            }

        for (double v = 0; v <= 1; v += 0.1)
            for (double u = 0; u <= 1; u += 0.1)
            {
                (double x, double y) = g.Evaluate(u, v);
                Assert.InRange(x, minX, maxX);
                Assert.InRange(y, minY, maxY);
            }
    }

    [Fact]
    public void AFlatMesh_EqualsAPlainMove()
    {
        byte[] src = Gradient(40, 30);
        WarpGrid grid = WarpGrid.FromQuad(Quad.FromRect(new PixelRect(20, 10, 40, 30)));
        PixelRect dest = MeshResampler.Footprint(grid, MeshResampler.DefaultSubdivisions, new PixelRect(0, 0, 100, 60));
        byte[] mesh = MeshResampler.Resample(src, 40, 30, 4, grid, MeshResampler.DefaultSubdivisions, ResampleMode.Nearest, dest);
        byte[] move = Resampler.Resample(src, 40, 30, 4, Affine2.Translation(20, 10), ResampleMode.Nearest, dest);
        Assert.Equal(move, mesh);                                                                      // every pixel, byte for byte
    }

    [Fact]
    public void PullingTheRightColumn_CarriesTheRightEdgeOfThePictureWithIt()
    {
        byte[] src = Gradient(40, 30);
        WarpGrid grid = WarpGrid.FromQuad(Quad.FromRect(new PixelRect(20, 10, 40, 30)));
        for (int j = 0; j < 4; j++) grid = grid.With(3, j, (grid[3, j].X + 15, grid[3, j].Y));      // the whole right column 15 px to the right
        var dest = new PixelRect(0, 0, 120, 60);
        byte[] result = MeshResampler.Resample(src, 40, 30, 4, grid, MeshResampler.DefaultSubdivisions, ResampleMode.Nearest, dest);
        int corner = (39 * dest.Width + 74) * 4;                                                      // half a pixel inside the new corner (75, 40)
        Assert.True(result[corner] >= 240, $"red {result[corner]}");
        Assert.Equal(255, result[corner + 3]);
        int start = (11 * dest.Width + 21) * 4;                                                       // near the untouched top-left corner
        Assert.True(result[start] < 20);
    }

    [Fact]
    public void TheMesh_IsDeterministic_AndItsFootprintCoversEverythingDrawn()
    {
        byte[] src = Gradient(40, 30);
        WarpGrid g = WarpGrid.FromQuad(Quad.FromRect(new PixelRect(30, 20, 40, 30))).With(1, 1, (40, 5)).With(2, 2, (80, 70)).With(0, 3, (12, 66));
        var big = new PixelRect(0, 0, 140, 110);
        byte[] a = MeshResampler.Resample(src, 40, 30, 4, g, 16, ResampleMode.Bilinear, big);
        byte[] b = MeshResampler.Resample(src, 40, 30, 4, g, 16, ResampleMode.Bilinear, big);
        Assert.Equal(a, b);

        PixelRect foot = MeshResampler.Footprint(g, 16, big);
        for (int row = 0; row < big.Height; row++)
            for (int col = 0; col < big.Width; col++)
            {
                if (a[(row * big.Width + col) * 4 + 3] == 0) continue;
                Assert.True(col >= foot.X && col < foot.Right && row >= foot.Y && row < foot.Bottom);
            }
    }

    [Fact]
    public void AFoldedWarp_StillRenders()
    {
        byte[] src = Gradient(40, 30);
        WarpGrid g = WarpGrid.FromQuad(Quad.FromRect(new PixelRect(30, 20, 40, 30)));
        g = g.With(3, 0, (-30, 25)).With(3, 3, (-10, 60));                                            // the right side folded over the left
        byte[] result = MeshResampler.Resample(src, 40, 30, 4, g, 16, ResampleMode.Bilinear, new PixelRect(-50, 0, 150, 100));
        Assert.Contains(result, b => b != 0);
    }

    // ───────────── QuadController ─────────────

    private static QuadController Quads(QuadKind kind = QuadKind.Distort) => new(Box, Rect, kind);

    [Fact]
    public void DraggingACorner_FollowsThePointerMovement_WithoutAJumpOnPress()
    {
        QuadController c = Quads();
        Assert.True(c.PointerDown(21, 11, 1));                              // one pixel off the corner: the corner must not jump
        c.PointerMove(25, 18, TransformModifiers.None);
        Assert.Equal((24.0, 17.0), c.Current.P0);                           // moved by the pointer's MOVE (4, 7)

        QuadController exact = Quads();
        Assert.True(exact.PointerDown(20, 10, 1));
        exact.PointerMove(25, 18, TransformModifiers.None);
        Assert.Equal((25.0, 18.0), exact.Current.P0);                       // pressed on the corner: it sits under the pointer
        Assert.True(c.PointerUp());
        Assert.True(c.HasChanged);
    }

    [Fact]
    public void AnUnusableShape_IsIgnored_TheHandleSticksUntilTheShapeIsLegalAgain()
    {
        QuadController c = Quads();
        Assert.True(c.PointerDown(20, 10, 1));
        c.PointerMove(30, 15, TransformModifiers.None);
        Assert.Equal((30.0, 15.0), c.Current.P0);
        c.PointerMove(100, 100, TransformModifiers.None);                  // would cross the opposite corner: concave
        Assert.Equal((30.0, 15.0), c.Current.P0);
        c.PointerMove(22, 12, TransformModifiers.None);
        Assert.Equal((22.0, 12.0), c.Current.P0);
        Assert.True(QuadController.IsUsable(Box, c.Current));
    }

    [Fact]
    public void DraggingBackToTheStart_IsNotAChange()
    {
        QuadController c = Quads();
        Assert.True(c.PointerDown(60, 40, 1));
        c.PointerMove(80, 70, TransformModifiers.None);
        c.PointerMove(60, 40, TransformModifiers.None);
        Assert.False(c.PointerUp());
        Assert.False(c.HasChanged);
        Assert.False(c.CanUndoStep);
    }

    [Fact]
    public void CancelDrag_AndUndoRedo_PutTheQuadBack()
    {
        QuadController c = Quads();
        Assert.True(c.PointerDown(20, 10, 1));
        c.PointerMove(30, 20, TransformModifiers.None);
        c.CancelDrag();
        Assert.Equal(Rect, c.Current);

        Assert.True(c.PointerDown(20, 10, 1));
        c.PointerMove(30, 20, TransformModifiers.None);
        c.PointerUp();
        Quad moved = c.Current;
        Assert.True(c.UndoStep());
        Assert.Equal(Rect, c.Current);
        Assert.True(c.RedoStep());
        Assert.Equal(moved, c.Current);
        Assert.True(c.Reset());
        Assert.Equal(Rect, c.Current);
        Assert.True(c.UndoStep());
        Assert.Equal(moved, c.Current);
    }

    [Fact]
    public void HitTest_PrefersCornersThenSidesThenTheBodyThenTheRotateRing()
    {
        QuadController c = Quads();
        Assert.Equal(TransformHandle.TopLeft, c.HitTest(23, 13, 1));
        Assert.Equal(TransformHandle.Top, c.HitTest(40, 12, 1));
        Assert.Equal(TransformHandle.Body, c.HitTest(40, 25, 1));
        Assert.Equal(TransformHandle.Rotate, c.HitTest(10, 25, 1));
        Assert.Equal(TransformHandle.None, c.HitTest(200, 200, 1));
    }

    [Fact]
    public void Perspective_HasNoSideHandles_AndMirrorsCornerMoves()
    {
        QuadController c = Quads(QuadKind.Perspective);
        Assert.Equal(4, c.VisibleHandles().Count);
        Assert.Equal(TransformHandle.Body, c.HitTest(40, 10, 1));          // where the Top handle would be
        Assert.True(c.PointerDown(20, 10, 1));
        c.PointerMove(26, 11, TransformModifiers.None);
        Assert.Equal((26.0, 10.0), c.Current.P0);
        Assert.Equal((54.0, 10.0), c.Current.P1);                          // the other end of the top edge went the other way
    }

    // ───────────── WarpController ─────────────

    [Fact]
    public void Warp_DragAControlPoint_AndTheBody()
    {
        var c = new WarpController(Box, WarpGrid.FromQuad(Rect));
        Assert.Equal(WarpHitKind.Control, c.HitTest(20, 10, 1).Kind);
        Assert.Equal(WarpHitKind.Body, c.HitTest(26.6, 15, 1).Kind);      // farther than 7 px from every control point
        Assert.Equal(WarpHitKind.None, c.HitTest(150, 100, 1).Kind);

        double inner = c.Current[1, 1].X;
        Assert.True(c.PointerDown(c.Current[1, 1].X, c.Current[1, 1].Y, 1));
        c.PointerMove(c.Current[1, 1].X + 3, c.Current[1, 1].Y - 9, TransformModifiers.None);
        Assert.True(c.PointerUp());
        Assert.Equal(inner + 3, c.Current[1, 1].X, 9);
        Assert.Equal(Rect.P0, c.Current.Corners.P0);

        Assert.True(c.UndoStep());
        Assert.False(c.HasChanged);

        Assert.True(c.PointerDown(40, 25, 1));
        c.PointerMove(50, 35, TransformModifiers.None);
        c.PointerUp();
        Near(c.Current.Corners.P0, (30, 20));
        Assert.True(c.Reset());
        Assert.False(c.HasChanged);
    }

    // ───────────── The session ─────────────

    private static CpuLayerSurface Surface(PixelRect? red = null)
    {
        var surface = new CpuLayerSurface(W, H);
        surface.Fill(red ?? new PixelRect(60, 40, 40, 40), Red);
        return surface;
    }

    private static TransformSession Begin(CpuLayerSurface surface, SelectionMask? selection = null, ResampleMode mode = ResampleMode.Bilinear) =>
        TransformSession.Begin(surface, SurfaceRowOrder.TopFirst, selection, mode)!;

    private static byte[] Bytes(CpuLayerSurface s) => s.ReadPixels(Whole);

    private static int Alpha(byte[] bytes, int x, int y) => bytes[(y * W + x) * 4 + 3];

    private static void Drag(TransformSession session, (double X, double Y) from, (double X, double Y) to, TransformModifiers mods = TransformModifiers.None)
    {
        Assert.True(session.PointerDown(from.X, from.Y, 1));
        session.PointerMove(to.X, to.Y, mods);
        session.PointerUp();
    }

    private static SelectionMask RectMask(PixelRect r)
    {
        var cov = new byte[W * H];
        for (int y = r.Y; y < r.Bottom; y++)
            for (int x = r.X; x < r.Right; x++) cov[y * W + x] = 255;
        return new SelectionMask(W, H, cov);
    }

    [Fact]
    public void ANewSession_IsFree_AndEveryKindCanBeEnteredFromIt()
    {
        foreach (TransformKind kind in new[] { TransformKind.Distort, TransformKind.Perspective, TransformKind.Warp })
        {
            TransformSession s = Begin(Surface());
            Assert.Equal(TransformKind.Free, s.Kind);
            Assert.True(s.SetKind(kind, out _));
            Assert.Equal(kind, s.Kind);
            Assert.False(s.HasChanged);
        }
    }

    [Fact]
    public void Distort_ShowsThePreviewOnTheLayer_AndCancelRestoresEveryByte()
    {
        CpuLayerSurface surface = Surface();
        byte[] original = Bytes(surface);
        TransformSession s = Begin(surface);
        Assert.True(s.SetKind(TransformKind.Distort, out _));
        Drag(s, (58, 38), (70, 46));                                       // the box is the drawing + 2 px: 58..102 × 38..82

        Assert.NotEqual(original, Bytes(surface));
        Assert.True(s.HasChanged);
        s.Cancel();
        Assert.Equal(original, Bytes(surface));
    }

    [Theory]
    [InlineData(TransformKind.Distort)]
    [InlineData(TransformKind.Perspective)]
    [InlineData(TransformKind.Warp)]
    public void Commit_IsOneUndoStep_AndUndoRedoAreExact(TransformKind kind)
    {
        CpuLayerSurface surface = Surface();
        byte[] original = Bytes(surface);
        var history = new UndoStack();
        TransformSession s = Begin(surface);
        Assert.True(s.SetKind(kind, out _));

        if (kind == TransformKind.Warp)
        {
            Assert.True(s.PointerDown(58, 38, 1));                            // corner control point
            s.PointerMove(72, 30, TransformModifiers.None);
            s.PointerUp();
        }
        else Drag(s, (58, 38), (72, 38));

        Assert.True(s.Commit(history, null, out _));
        byte[] after = Bytes(surface);
        Assert.NotEqual(original, after);
        Assert.Equal(1, history.UndoCount);
        Assert.True(history.Undo());
        Assert.Equal(original, Bytes(surface));
        Assert.True(history.Redo());
        Assert.Equal(after, Bytes(surface));
    }

    [Fact]
    public void ChangingNothing_WritesNothing_AndPushesNoStep()
    {
        CpuLayerSurface surface = Surface();
        byte[] original = Bytes(surface);
        var history = new UndoStack();
        TransformSession s = Begin(surface);
        Assert.True(s.SetKind(TransformKind.Distort, out _));
        Assert.False(s.Commit(history, null, out _));
        Assert.Equal(original, Bytes(surface));
        Assert.Equal(0, history.UndoCount);
    }

    [Fact]
    public void SwitchingFromFree_DoesNotChangeWhatIsOnTheLayer()
    {
        CpuLayerSurface surface = Surface();
        TransformSession s = Begin(surface);
        Drag(s, (80, 60), (95, 66));                                        // Free: move the body
        byte[] before = Bytes(surface);
        Assert.True(s.SetKind(TransformKind.Distort, out _));
        Assert.True(MaxDifference(before, Bytes(surface)) <= 1);
        Assert.True(s.SetKind(TransformKind.Warp, out _));
        Assert.True(MaxDifference(before, Bytes(surface)) <= 3);            // the mesh has hard edges; the inside agrees
    }

    [Fact]
    public void LeavingATrapezoid_ForFreeOrWarp_IsRefused_ButPerspectiveAndDistortAreFine()
    {
        TransformSession s = Begin(Surface());
        Assert.True(s.SetKind(TransformKind.Perspective, out _));
        Drag(s, (58, 38), (66, 38));
        Assert.False(s.SetKind(TransformKind.Free, out _));
        Assert.False(s.SetKind(TransformKind.Warp, out _));
        Assert.Equal(TransformKind.Perspective, s.Kind);
        Assert.True(s.SetKind(TransformKind.Distort, out _));
        Assert.True(s.ResetShape() != PixelRect.Empty);
        Assert.True(s.SetKind(TransformKind.Free, out _));                  // after the reset it is a rectangle again
    }

    [Fact]
    public void ADistortThatIsAParallelogram_CanComeBackToFree()
    {
        CpuLayerSurface surface = Surface();
        TransformSession s = Begin(surface);
        Assert.True(s.SetKind(TransformKind.Distort, out _));
        Drag(s, (80, 60), (95, 66), TransformModifiers.None);              // body: the quad moves as a whole
        byte[] shown = Bytes(surface);
        Assert.True(s.SetKind(TransformKind.Free, out _));
        Assert.True(MaxDifference(shown, Bytes(surface)) <= 1);            // the picture did not jump when the handles changed kind
        Near(s.PivotCanvas, (95, 66), 1e-9);                                // the matrix came back WITH the move (the pivot travels with the box)
        Assert.True(s.TryGetParts(out AffineParts parts));
        Assert.Equal(1.0, parts.ScaleX, 6);
        Assert.Equal(1.0, parts.ScaleY, 6);
    }

    [Fact]
    public void ABentWarp_CannotBeLeft_UntilItIsReset()
    {
        TransformSession s = Begin(Surface());
        Assert.True(s.SetKind(TransformKind.Warp, out _));
        Assert.True(s.PointerDown(102, 82, 1));
        s.PointerMove(120, 90, TransformModifiers.None);
        s.PointerUp();
        Assert.False(s.SetKind(TransformKind.Free, out _));
        Assert.False(s.SetKind(TransformKind.Distort, out _));
        s.ResetShape();
        Assert.True(s.SetKind(TransformKind.Distort, out _));
    }

    [Fact]
    public void Perspective_MakesTheFarEdgeNarrower()
    {
        CpuLayerSurface surface = Surface();
        TransformSession s = Begin(surface);
        Assert.True(s.SetKind(TransformKind.Perspective, out _));
        Drag(s, (58, 38), (78, 38));                                        // top-left 20 px inward, top-right 20 px inward as well
        byte[] bytes = Bytes(surface);

        int top = 0, bottom = 0;
        for (int x = 0; x < W; x++)
        {
            if (Alpha(bytes, x, 44) > 200) top++;
            if (Alpha(bytes, x, 62) > 200) bottom++;      // rows 44 and 62 are inside the red square (the 2 px margin ends at the near edge)
        }

        Assert.True(top > 0 && bottom > 0, $"top {top}, bottom {bottom}");
        Assert.True(top < bottom - 8, $"top row {top} px, bottom row {bottom} px");
    }

    [Fact]
    public void TheSelection_IsDistortedWithThePixels()
    {
        CpuLayerSurface surface = Surface();
        var history = new UndoStack();
        var state = new SelectionState(W, H, history);
        state.Apply(RectMask(new PixelRect(60, 40, 40, 40)), SelectionOp.Replace);
        history.Clear();

        TransformSession s = Begin(surface, state.Current);
        Assert.True(s.SetKind(TransformKind.Distort, out _));
        Drag(s, (100, 40), (130, 52));                                       // top-right corner
        Assert.True(s.Commit(history, state, out _));

        byte[] bytes = Bytes(surface);
        int minX = W, maxX = -1, minY = H, maxY = -1, mMinX = W, mMaxX = -1, mMinY = H, mMaxY = -1;
        for (int y = 0; y < H; y++)
            for (int x = 0; x < W; x++)
            {
                // both measured at 50 %: the mask has a soft fringe (bilinear) that its raw Bounds would include
                if (Alpha(bytes, x, y) > 127) { minX = Math.Min(minX, x); maxX = Math.Max(maxX, x); minY = Math.Min(minY, y); maxY = Math.Max(maxY, y); }
                if (state.Current![x, y] > 127) { mMinX = Math.Min(mMinX, x); mMaxX = Math.Max(mMaxX, x); mMinY = Math.Min(mMinY, y); mMaxY = Math.Max(mMaxY, y); }
            }

        Assert.InRange(mMinX - minX, -1, 1);
        Assert.InRange(mMaxX - maxX, -1, 1);
        Assert.InRange(mMinY - minY, -1, 1);
        Assert.InRange(mMaxY - maxY, -1, 1);
        Assert.True(maxX > 110, "the picture really was distorted");
        Assert.True(history.Undo());
        Assert.Equal(new PixelRect(60, 40, 40, 40), state.Current!.Bounds);  // one Ctrl+Z restores the selection too
    }

    [Fact]
    public void UndoInsideTheSession_StepsBackOneDrag()
    {
        TransformSession s = Begin(Surface());
        Assert.True(s.SetKind(TransformKind.Distort, out _));
        Drag(s, (58, 38), (66, 44));
        Drag(s, (102, 82), (110, 90));
        Assert.True(s.UndoStep() != PixelRect.Empty);
        Assert.True(s.HasChanged);
        Assert.True(s.UndoStep() != PixelRect.Empty);
        Assert.False(s.HasChanged);
        Assert.True(s.RedoStep() != PixelRect.Empty);
        Assert.True(s.HasChanged);
    }

    [Fact]
    public void TheOverlay_DescribesWhatEachKindDraws()
    {
        TransformSession s = Begin(Surface());
        Assert.True(s.Overlay(1).ShowPivot);

        Assert.True(s.SetKind(TransformKind.Distort, out _));
        TransformOverlay distort = s.Overlay(1);
        Assert.Equal(8, distort.Handles.Count);
        Assert.False(distort.ShowPivot);

        Assert.True(s.SetKind(TransformKind.Perspective, out _));
        Assert.Equal(4, s.Overlay(1).Handles.Count);

        Assert.True(s.SetKind(TransformKind.Distort, out _));
        Assert.True(s.SetKind(TransformKind.Free, out _));
        Assert.True(s.SetKind(TransformKind.Warp, out _));
        TransformOverlay warp = s.Overlay(1);
        Assert.Equal(16, warp.ControlPoints!.Count);
        Assert.Equal(8, warp.Lines!.Count);
        Assert.True(warp.Quad.Count >= 4);
        Assert.Contains("Warp", s.Describe());
    }

    [Fact]
    public void Nudge_MovesEveryKind()
    {
        foreach (TransformKind kind in new[] { TransformKind.Free, TransformKind.Distort, TransformKind.Warp })
        {
            CpuLayerSurface surface = Surface();
            TransformSession s = Begin(surface);
            Assert.True(s.SetKind(kind, out _));
            Assert.True(s.Nudge(5, 3) != PixelRect.Empty);
            Assert.Equal(255, Alpha(Bytes(surface), 90, 70));                // still painted inside the moved square
            Assert.Equal(0, Alpha(Bytes(surface), 61, 41));                  // the top-left corner of the old square is now empty
        }
    }

    [Fact]
    public void RandomUsableQuads_AlwaysMapTheirCorners()
    {
        var rng = new Random(41);                                             // seeded: the same quads on every run
        int checkedCount = 0;
        for (int n = 0; n < 200; n++)
        {
            Quad q = new(
                (20 + rng.Next(-25, 26), 10 + rng.Next(-25, 26)), (60 + rng.Next(-25, 26), 10 + rng.Next(-25, 26)),
                (60 + rng.Next(-25, 26), 40 + rng.Next(-25, 26)), (20 + rng.Next(-25, 26), 40 + rng.Next(-25, 26)));
            bool usable = QuadController.IsUsable(Box, q);
            Assert.Equal(q.IsStrictlyConvex() && Homography.TryFromQuad(40, 30, q, out _), usable);
            if (!usable) continue;

            checkedCount++;
            Assert.True(Homography.TryFromQuad(40, 30, q, out Homography h));
            Near(h.Apply(0, 0), q.P0, 1e-6);
            Near(h.Apply(40, 0), q.P1, 1e-6);
            Near(h.Apply(40, 30), q.P2, 1e-6);
            Near(h.Apply(0, 30), q.P3, 1e-6);
        }

        Assert.True(checkedCount > 50);
    }
}
