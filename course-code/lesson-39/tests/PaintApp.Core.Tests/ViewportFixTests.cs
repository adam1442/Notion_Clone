using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Geometry;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 25.2: the whole canvas must be reachable and visible, whatever the canvas or window size.</summary>
public class ViewportFixTests
{
    [Theory]
    [InlineData(1920, 1080, 1200, 800)]
    [InlineData(3840, 2160, 900, 600)]
    [InlineData(16384, 4096, 1000, 700)]
    [InlineData(64, 48, 1000, 700)]
    [InlineData(5000, 100, 800, 800)]
    [InlineData(100, 5000, 800, 800)]
    public void Fit_ShowsTheWholeCanvas_ForAnySize(int w, int h, int vw, int vh)
    {
        var view = new ViewTransform();
        var canvas = new CanvasSize(w, h);
        var viewport = new Vector2(vw, vh);
        view.FitToViewport(viewport, canvas);

        Assert.Equal(1f, ViewportMath.VisibleFraction(view, viewport, canvas), 3);
        ViewportMath.ClampPan(view, viewport, canvas);                       // Fit is already inside the allowed range
        Assert.Equal(1f, ViewportMath.VisibleFraction(view, viewport, canvas), 3);
    }

    [Fact]
    public void At100Percent_OnlyTheViewportSizedPartIsVisible()
    {
        var view = new ViewTransform { Zoom = 1f, Offset = Vector2.Zero };
        ViewportMath.CanvasRectF r = ViewportMath.VisibleCanvasRect(view, new Vector2(800, 600), new CanvasSize(1920, 1080));
        Assert.Equal(0f, r.X);
        Assert.Equal(800f, r.Width);
        Assert.Equal(600f, r.Height);
    }

    [Fact]
    public void VisibleRect_FollowsThePan_AndIsEmptyWhenTheCanvasIsOffScreen()
    {
        var view = new ViewTransform { Zoom = 2f, Offset = new Vector2(-400, -200) };       // canvas point (200,100) is at the top-left corner
        ViewportMath.CanvasRectF r = ViewportMath.VisibleCanvasRect(view, new Vector2(800, 600), new CanvasSize(1920, 1080));
        Assert.Equal(200f, r.X);
        Assert.Equal(100f, r.Y);
        Assert.Equal(400f, r.Width);
        Assert.Equal(300f, r.Height);

        view.Offset = new Vector2(5000, 5000);
        Assert.True(ViewportMath.VisibleCanvasRect(view, new Vector2(800, 600), new CanvasSize(1920, 1080)).IsEmpty);
    }

    [Fact]
    public void ClampPan_NeverLetsTheCanvasLeaveTheViewport()
    {
        var viewport = new Vector2(800, 600);
        var canvas = new CanvasSize(1920, 1080);
        foreach (Vector2 start in new[] { new Vector2(99999, 99999), new Vector2(-99999, -99999), new Vector2(99999, -99999) })
        {
            var view = new ViewTransform { Zoom = 1f, Offset = start };
            ViewportMath.ClampPan(view, viewport, canvas, 64f);
            Assert.True(ViewportMath.VisibleFraction(view, viewport, canvas) > 0f);
        }
    }

    [Fact]
    public void ClampPan_LeavesAValidOffsetUntouched_AndHandlesATinyCanvas()
    {
        var view = new ViewTransform { Zoom = 1f, Offset = new Vector2(-100, -50) };
        ViewportMath.ClampPan(view, new Vector2(800, 600), new CanvasSize(1920, 1080));
        Assert.Equal(new Vector2(-100, -50), view.Offset);

        var tiny = new ViewTransform { Zoom = 0.02f, Offset = new Vector2(-500, 900) };    // canvas only 2 px wide on screen
        ViewportMath.ClampPan(tiny, new Vector2(800, 600), new CanvasSize(100, 100));
        Assert.True(ViewportMath.VisibleFraction(tiny, new Vector2(800, 600), new CanvasSize(100, 100)) > 0f);
    }

    [Fact]
    public void ZoomAt_KeepsThePointUnderTheCursor_EvenWhenTheClampIsApplied()
    {
        var view = new ViewTransform();
        var viewport = new Vector2(1000, 700);
        var canvas = new CanvasSize(1920, 1080);
        view.FitToViewport(viewport, canvas);
        var cursor = new Vector2(500, 350);
        Vector2 before = view.ScreenToCanvas(cursor);
        ViewportMath.ZoomAt(view, cursor, view.Zoom * 2f);
        ViewportMath.ClampPan(view, viewport, canvas);
        Vector2 after = view.ScreenToCanvas(cursor);
        Assert.Equal(before.X, after.X, 2);
        Assert.Equal(before.Y, after.Y, 2);
    }
}
