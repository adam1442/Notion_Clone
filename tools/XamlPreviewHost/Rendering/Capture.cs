using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace XamlPreviewHost.Rendering;

internal static class Capture
{
    /// <summary>Background fill drawn below the element: white | dark | checker | transparent (null = nothing).</summary>
    public static DrawingVisual? Background(string kind, double width, double height)
    {
        Brush? brush = kind switch
        {
            "white" => Brushes.White,
            "dark" => Freeze(new SolidColorBrush(Color.FromRgb(0x1E, 0x1E, 0x1E))),
            "checker" => Checker(),
            _ => null,
        };
        if (brush == null) return null;
        var dv = new DrawingVisual();
        using (var dc = dv.RenderOpen())
            dc.DrawRectangle(brush, null, new Rect(0, 0, width, height));
        return dv;
    }

    private static Brush Checker()
    {
        var light = Freeze(new SolidColorBrush(Color.FromRgb(0xFF, 0xFF, 0xFF)));
        var dark = Freeze(new SolidColorBrush(Color.FromRgb(0xE4, 0xE4, 0xE4)));
        var group = new DrawingGroup();
        group.Children.Add(new GeometryDrawing(light, null, new RectangleGeometry(new Rect(0, 0, 16, 16))));
        group.Children.Add(new GeometryDrawing(dark, null, new RectangleGeometry(new Rect(0, 0, 8, 8))));
        group.Children.Add(new GeometryDrawing(dark, null, new RectangleGeometry(new Rect(8, 8, 8, 8))));
        group.Freeze();
        var brush = new DrawingBrush(group)
        {
            TileMode = TileMode.Tile,
            Viewbox = new Rect(0, 0, 16, 16),
            ViewboxUnits = BrushMappingMode.Absolute,
            Viewport = new Rect(0, 0, 16, 16),
            ViewportUnits = BrushMappingMode.Absolute,
        };
        brush.Freeze();
        return brush;
    }

    private static Brush Freeze(SolidColorBrush b)
    {
        b.Freeze();
        return b;
    }

    /// <summary>Renders the element (already laid out at width x height DIPs) to PNG bytes.</summary>
    public static byte[] Png(FrameworkElement root, double width, double height, int pixelWidth, int pixelHeight, double dpi, string background)
    {
        var rtb = new RenderTargetBitmap(pixelWidth, pixelHeight, dpi, dpi, PixelFormats.Pbgra32);
        var bg = Background(background, width, height);
        if (bg != null) rtb.Render(bg);
        rtb.Render(root);
        var enc = new PngBitmapEncoder();
        enc.Frames.Add(BitmapFrame.Create(rtb));
        using var ms = new MemoryStream();
        enc.Save(ms);
        return ms.ToArray();
    }
}
