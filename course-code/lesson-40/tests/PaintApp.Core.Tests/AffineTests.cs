using PaintApp.Core.Geometry;

namespace PaintApp.Core.Tests;

public class AffineTests
{
    private static void AssertPoint((double X, double Y) actual, double x, double y, int precision = 9)
    {
        Assert.Equal(x, actual.X, precision);
        Assert.Equal(y, actual.Y, precision);
    }

    private static Affine2 RandomMatrix(Random random)
    {
        // rotation · scale · skew · translation: never singular because every scale is at least 0.3 in magnitude
        double sx = (random.NextDouble() * 2.7 + 0.3) * (random.Next(2) == 0 ? 1 : -1);
        double sy = random.NextDouble() * 2.7 + 0.3;
        return Affine2.Scale(sx, sy, random.Next(-50, 50), random.Next(-50, 50))
            .Then(Affine2.Skew(random.Next(-30, 30), 0))
            .Then(Affine2.Rotation(random.Next(0, 360), random.Next(-50, 50), random.Next(-50, 50)))
            .Then(Affine2.Translation(random.Next(-100, 100), random.Next(-100, 100)));
    }

    [Fact]
    public void Identity_LeavesPointsAndIsRecognized()
    {
        Assert.True(Affine2.Identity.IsIdentity);
        AssertPoint(Affine2.Identity.Apply(3.5, -2), 3.5, -2);
        Assert.False(Affine2.Translation(0.001, 0).IsIdentity);
    }

    [Fact]
    public void Translation_MovesPoints() => AssertPoint(Affine2.Translation(5, -3).Apply(1, 1), 6, -2);

    [Fact]
    public void Rotation90_IsClockwiseOnScreen()
    {
        // y points down: the point to the right of the origin goes DOWN under a positive angle.
        AssertPoint(Affine2.Rotation(90).Apply(1, 0), 0, 1);
        AssertPoint(Affine2.Rotation(90).Apply(0, 1), -1, 0);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(17)]
    [InlineData(90)]
    [InlineData(-123.5)]
    public void Rotation_KeepsThePivotFixed(double degrees) =>
        AssertPoint(Affine2.Rotation(degrees, 40, 25).Apply(40, 25), 40, 25);

    [Fact]
    public void Scale_KeepsThePivotFixed_AndNegativeFlips()
    {
        AssertPoint(Affine2.Scale(3, 0.5, 10, 20).Apply(10, 20), 10, 20);
        AssertPoint(Affine2.Scale(-1, 1, 5, 0).Apply(2, 7), 8, 7);
    }

    [Fact]
    public void Skew_ShiftsXInProportionToY() => AssertPoint(Affine2.Skew(45, 0).Apply(0, 1), 1, 1);

    [Fact]
    public void Then_AppliesTheLeftOperandFirst()
    {
        AssertPoint(Affine2.Translation(10, 0).Then(Affine2.Scale(2, 2)).Apply(1, 1), 22, 2);
        AssertPoint(Affine2.Scale(2, 2).Then(Affine2.Translation(10, 0)).Apply(1, 1), 12, 2);
    }

    [Fact]
    public void Then_IsAssociative_AndMatchesStepByStepApplication()
    {
        var random = new Random(2024);   // fixed seed: the test is repeatable
        for (int i = 0; i < 100; i++)
        {
            Affine2 a = RandomMatrix(random), b = RandomMatrix(random), c = RandomMatrix(random);
            double x = random.Next(-80, 80), y = random.Next(-80, 80);

            (double X, double Y) left = a.Then(b).Then(c).Apply(x, y);
            (double X, double Y) right = a.Then(b.Then(c)).Apply(x, y);
            (double X, double Y) steps = c.Apply(b.Apply(a.Apply(x, y).X, a.Apply(x, y).Y).X, b.Apply(a.Apply(x, y).X, a.Apply(x, y).Y).Y);

            AssertPoint(left, right.X, right.Y, 6);
            AssertPoint(left, steps.X, steps.Y, 6);
        }
    }

    [Fact]
    public void Invert_RoundTripsRandomMatrices()
    {
        var random = new Random(7);
        for (int i = 0; i < 200; i++)
        {
            Affine2 m = RandomMatrix(random);
            double x = random.Next(-200, 200), y = random.Next(-200, 200);
            (double px, double py) = m.Apply(x, y);
            AssertPoint(m.Invert().Apply(px, py), x, y, 7);
            Assert.True(m.Then(m.Invert()).Determinant > 0.999999);
        }
    }

    [Fact]
    public void TryInvert_RejectsSingularAndNonFiniteMatrices()
    {
        Assert.False(Affine2.Scale(0, 1).TryInvert(out _));
        Assert.False(new Affine2(1, 2, 2, 4, 0, 0).TryInvert(out _));        // rows are proportional
        Assert.False(new Affine2(double.NaN, 0, 0, 1, 0, 0).TryInvert(out _));
        Assert.Throws<InvalidOperationException>(() => Affine2.Scale(0, 1).Invert());
    }

    [Fact]
    public void Compose_ScalesThenRotatesThenMoves_AndKeepsThePivotPlusMove()
    {
        // scale first: (1,0) → (2,0); then rotate 90° → (0,2). Rotating first would give (0,1) and then (0,1).
        AssertPoint(Affine2.Compose(0, 0, 2, 1, 90, 0, 0).Apply(1, 0), 0, 2);
        AssertPoint(Affine2.Compose(50, 40, 2, 3, 30, 5, -7).Apply(50, 40), 55, 33);
    }

    [Fact]
    public void TransformedBounds_OfARotatedRectangle()
    {
        (double l, double t, double r, double b) = Affine2.Rotation(90).TransformedBounds(40, 20);
        Assert.Equal(-20, l, 9);
        Assert.Equal(0, t, 9);
        Assert.Equal(0, r, 9);
        Assert.Equal(40, b, 9);

        (double l2, _, double r2, _) = Affine2.Rotation(45, 50, 50).TransformedBounds(100, 100);
        Assert.Equal(100 * Math.Sqrt(2), r2 - l2, 6);   // the diagonal
    }
}
