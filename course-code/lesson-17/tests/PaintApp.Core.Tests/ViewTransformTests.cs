using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Tests;

public class ViewTransformTests
{
    [Fact]
    public void FitToViewport_CentersCanvasAndPicksSmallerScale()
    {
        var view = new ViewTransform();

        view.FitToViewport(new Vector2(1000, 800), new CanvasSize(500, 200), margin: 0);

        Assert.Equal(2f, view.Zoom, 1e-4f);
        Assert.Equal(0f, view.Offset.X, 1e-4f);
        Assert.Equal(200f, view.Offset.Y, 1e-4f); // (800 - 200*2) / 2
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(100, 50)]
    [InlineData(2047, 1535)]
    public void ScreenAndCanvasConversions_AreInverse(float x, float y)
    {
        var view = new ViewTransform { Zoom = 0.5f, Offset = new Vector2(40, 30) };
        var canvasPoint = new Vector2(x, y);

        var back = view.ScreenToCanvas(view.CanvasToScreen(canvasPoint));

        Assert.Equal(x, back.X, 1e-3f);
        Assert.Equal(y, back.Y, 1e-3f);
    }

    [Fact]
    public void Zoom_IsClamped()
    {
        var view = new ViewTransform { Zoom = 1000f };
        Assert.Equal(ViewTransform.MaxZoom, view.Zoom);

        view.Zoom = 0f;
        Assert.Equal(ViewTransform.MinZoom, view.Zoom);
    }

    [Fact]
    public void FitToViewport_IgnoresCollapsedWindow()
    {
        var view = new ViewTransform { Zoom = 3f };

        view.FitToViewport(new Vector2(10, 10), new CanvasSize(100, 100)); // margin 24 > viewport

        Assert.Equal(3f, view.Zoom);
    }
}
