using System.Numerics;
using System.Windows;
using System.Windows.Media;
using PaintApp.Core.Geometry;
using PaintApp.Core.Vector;
using CoreCap = PaintApp.Core.Vector.LineCap;
using CoreFillRule = PaintApp.Core.Selection.FillRule;
using CoreJoin = PaintApp.Core.Vector.LineJoin;

namespace PaintApp.Wpf;

/// <summary>
/// Turns Core vector objects into WPF geometry for the live layer above the picture. WPF draws geometry on the GPU (its own Direct3D renderer),
/// so a path costs nothing per pixel; it is baked into pixels only on "Rasterize", Save and Export. COMPILED, NOT RUN.
///   screen point = ViewTransform.CanvasToScreen( object.Transform.Apply(local point) )
/// </summary>
public static class VectorOverlay
{
    public static Point ToScreen(VectorObject obj, Vector2 local, ViewTransform view)
    {
        (double x, double y) = obj.Transform.Apply(local.X, local.Y);
        Vector2 s = view.CanvasToScreen(new Vector2((float)x, (float)y));
        return new Point(s.X, s.Y);
    }

    public static Geometry ToGeometry(VectorObject obj, ViewTransform view, VectorPath? pathOverride = null)
    {
        VectorPath path = pathOverride ?? obj.Path;
        var geometry = new StreamGeometry { FillRule = obj.Style.FillRule == CoreFillRule.EvenOdd ? FillRule.EvenOdd : FillRule.Nonzero };
        using StreamGeometryContext ctx = geometry.Open();
        IReadOnlyList<PathVerb> verbs = path.Verbs;
        IReadOnlyList<Vector2> pts = path.Points;
        int p = 0;
        for (int v = 0; v < verbs.Count; v++)
        {
            switch (verbs[v])
            {
                case PathVerb.Move:
                    bool closed = false;                                     // look ahead: does this sub-path end with Close?
                    for (int k = v + 1; k < verbs.Count && verbs[k] != PathVerb.Move; k++) closed |= verbs[k] == PathVerb.Close;
                    ctx.BeginFigure(ToScreen(obj, pts[p++], view), isFilled: true, isClosed: closed);
                    break;
                case PathVerb.Line:
                    ctx.LineTo(ToScreen(obj, pts[p++], view), true, false);
                    break;
                case PathVerb.Cubic:
                    ctx.BezierTo(ToScreen(obj, pts[p], view), ToScreen(obj, pts[p + 1], view), ToScreen(obj, pts[p + 2], view), true, false);
                    p += 3;
                    break;
            }
        }

        geometry.Freeze();
        return geometry;
    }

    private static SolidColorBrush Brush(VectorColor c)
    {
        var b = new SolidColorBrush(Color.FromArgb(c.A, c.R, c.G, c.B));
        b.Freeze();
        return b;
    }

    public static Brush? FillBrush(VectorStyle s) => s.Fill is { } f ? Brush(f) : null;

    public static Pen? StrokePen(VectorObject obj, ViewTransform view)
    {
        VectorStyle s = obj.Style;
        if (!s.HasStroke) return null;
        double scale = Math.Sqrt(Math.Abs(obj.Transform.Determinant)) * view.Zoom;     // uniform part of object scale × zoom
        double thickness = Math.Max(0.5, s.StrokeWidth * scale);
        var pen = new Pen(Brush(s.Stroke!.Value), thickness)
        {
            StartLineCap = s.Cap == CoreCap.Round ? PenLineCap.Round : s.Cap == CoreCap.Square ? PenLineCap.Square : PenLineCap.Flat,
            LineJoin = s.Join == CoreJoin.Round ? PenLineJoin.Round : s.Join == CoreJoin.Bevel ? PenLineJoin.Bevel : PenLineJoin.Miter,
            MiterLimit = s.MiterLimit,
        };
        pen.EndLineCap = pen.StartLineCap;
        pen.DashCap = pen.StartLineCap;
        if (s.Dash is { Count: > 0 } dash)
        {
            double unit = Math.Max(0.0001, s.StrokeWidth);                            // WPF dash lengths are in multiples of the thickness
            pen.DashStyle = new DashStyle(dash.Select(d => d / unit), s.DashOffset / unit);
        }

        pen.Freeze();
        return pen;
    }
}
