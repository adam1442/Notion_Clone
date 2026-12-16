using System.Numerics;
using PaintApp.Core.Artboards;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.App;

/// <summary>
/// The screen copy of the document: a BGRA8 buffer (WPF's <c>PixelFormats.Bgr32</c>, 4 bytes per pixel, row 0 = top) that the window shows through a WriteableBitmap.
/// Each pixel = ArtboardCompositor.FlattenPixel (premultiplied) over a checkerboard:  out = p.rgb + checker * (1 − p.a).
/// Only the rectangle that changed is recomputed; rows run in parallel. The result is opaque, so the alpha byte is always 255.
/// </summary>
public static class DocumentRaster
{
    public const int CheckerSize = 8;
    public const float CheckerLight = 0.80f;
    public const float CheckerDark = 0.62f;

    public static int Stride(int width) => width * 4;

    public static float Checker(int x, int y) => ((x / CheckerSize) + (y / CheckerSize)) % 2 == 0 ? CheckerLight : CheckerDark;

    public static void Refresh(PaintDocument document, PixelRect rect, byte[] bgra)
    {
        int width = document.Size.Width;
        int height = document.Size.Height;
        if (bgra.Length < width * height * 4) throw new ArgumentException("The buffer is smaller than width * height * 4.", nameof(bgra));

        PixelRect r = rect.Intersect(new PixelRect(0, 0, width, height));
        if (r.IsEmpty) return;

        Parallel.For(r.Y, r.Bottom, y =>
        {
            for (int x = r.X; x < r.Right; x++)
            {
                Vector4 p = ArtboardCompositor.FlattenPixel(document, x, y);
                float back = Checker(x, y) * (1f - p.W);
                int i = (y * width + x) * 4;
                bgra[i] = ToByte(p.Z + back);
                bgra[i + 1] = ToByte(p.Y + back);
                bgra[i + 2] = ToByte(p.X + back);
                bgra[i + 3] = 255;
            }
        });
    }

    private static byte ToByte(float v) => (byte)MathF.Round(Math.Clamp(v, 0f, 1f) * 255f);
}
