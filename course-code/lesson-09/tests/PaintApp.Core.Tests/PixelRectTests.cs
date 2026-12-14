using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Tests;

public class PixelRectTests
{
    [Fact]
    public void Union_ContainsBoth_AndIgnoresEmpty()
    {
        var a = new PixelRect(0, 0, 10, 10);
        var b = new PixelRect(20, 5, 5, 5);

        Assert.Equal(new PixelRect(0, 0, 25, 10), a.Union(b));
        Assert.Equal(a, a.Union(PixelRect.Empty));
        Assert.Equal(b, PixelRect.Empty.Union(b));
    }

    [Fact]
    public void Intersect_ClampsToCanvas_OrReturnsEmpty()
    {
        var canvas = new PixelRect(0, 0, 10, 10);

        Assert.Equal(canvas, new PixelRect(-5, -5, 20, 20).Intersect(canvas));
        Assert.True(new PixelRect(50, 50, 4, 4).Intersect(canvas).IsEmpty);
    }

    [Fact]
    public void FromBounds_RoundsOutwards()
    {
        Assert.Equal(new PixelRect(1, 2, 5, 4), PixelRect.FromBounds(1.2f, 2.7f, 5.1f, 6.0f));
    }

    [Fact]
    public void DabBounds_IncludeOnePixelMargin()
    {
        var dab = new Dab(new Vector2(10, 10), 8f);
        Assert.Equal(new PixelRect(5, 5, 10, 10), dab.Bounds);
    }
}
