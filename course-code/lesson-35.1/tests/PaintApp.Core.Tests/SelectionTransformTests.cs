using PaintApp.Core.Geometry;
using PaintApp.Core.Selection;
using PaintApp.Core.Transforms;

namespace PaintApp.Core.Tests;

public class SelectionTransformTests
{
    private const int W = 60;
    private const int H = 50;

    private static double Area(SelectionMask m)
    {
        double sum = 0;
        foreach (byte b in m.Coverage) sum += b / 255.0;
        return sum;
    }

    [Fact]
    public void Translation_MovesTheBounds()
    {
        SelectionMask box = SelectionShapes.Rectangle(W, H, 10, 10, 20, 18);
        foreach (ResampleMode mode in Enum.GetValues<ResampleMode>())
            Assert.Equal(new PixelRect(15, 7, 10, 8), SelectionTransform.Apply(box, Affine2.Translation(5, -3), mode).Bounds);
    }

    [Fact]
    public void FourQuarterTurns_Nearest_ReturnTheOriginalMaskExactly()
    {
        SelectionMask box = SelectionShapes.Rectangle(W, H, 20, 22, 28, 26).Combine(SelectionShapes.Rectangle(W, H, 20, 22, 22, 28), SelectionOp.Add);
        SelectionMask turned = box;
        for (int i = 0; i < 4; i++) turned = SelectionTransform.Apply(turned, Affine2.Rotation(90, 24, 24), ResampleMode.Nearest);
        Assert.Equal(box.Coverage.ToArray(), turned.Coverage.ToArray());
    }

    [Fact]
    public void Rotation_Bilinear_KeepsTheAreaWithinTwoPercent()
    {
        SelectionMask disc = SelectionShapes.Ellipse(W, H, 30f, 25f, 12f, 7f);
        SelectionMask turned = SelectionTransform.Apply(disc, Affine2.Rotation(37, 30, 25), ResampleMode.Bilinear);
        Assert.InRange(Area(turned) / Area(disc), 0.98, 1.02);
    }

    [Fact]
    public void ScalingByTwo_MultipliesTheAreaByFour_WithinTwoPercent()
    {
        SelectionMask disc = SelectionShapes.Ellipse(W, H, 30f, 25f, 8f, 6f);
        SelectionMask grown = SelectionTransform.Apply(disc, Affine2.Scale(2, 2, 30, 25), ResampleMode.Bilinear);
        Assert.InRange(Area(grown) / Area(disc), 3.92, 4.08);
    }

    [Fact]
    public void Nearest_KeepsABinaryMaskBinary_Bilinear_AddsSoftEdges()
    {
        SelectionMask box = SelectionShapes.Rectangle(W, H, 15, 15, 35, 30);
        Affine2 m = Affine2.Rotation(30, 25, 22);

        Assert.All(SelectionTransform.Apply(box, m, ResampleMode.Nearest).Coverage.ToArray(), b => Assert.True(b is 0 or 255));
        Assert.Contains(SelectionTransform.Apply(box, m, ResampleMode.Bilinear).Coverage.ToArray(), b => b is > 0 and < 255);
    }

    [Fact]
    public void LeavingTheCanvas_GivesAnEmptyMask_AndAnEmptyMaskIsReturnedAsIs()
    {
        SelectionMask box = SelectionShapes.Rectangle(W, H, 10, 10, 20, 20);
        Assert.True(SelectionTransform.Apply(box, Affine2.Translation(1000, 0), ResampleMode.Bilinear).IsEmpty);

        SelectionMask empty = SelectionMask.Empty(W, H);
        Assert.Same(empty, SelectionTransform.Apply(empty, Affine2.Rotation(10), ResampleMode.Nearest));
    }

    [Fact]
    public void SingularMatrix_IsRejected()
    {
        SelectionMask box = SelectionShapes.Rectangle(W, H, 10, 10, 20, 20);
        Assert.Throws<ArgumentException>(() => SelectionTransform.Apply(box, Affine2.Scale(0, 1), ResampleMode.Bilinear));
    }
}
