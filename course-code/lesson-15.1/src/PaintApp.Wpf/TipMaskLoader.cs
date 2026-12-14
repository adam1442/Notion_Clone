using System.Windows.Media;
using System.Windows.Media.Imaging;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Wpf;

public static class TipMaskLoader
{
    /// <summary>Loads an image as a tip: uses its alpha if it has transparency, otherwise dark = ink (alpha = 255 - luminance).</summary>
    public static TipMask Load(string path, int decodeWidth)
    {
        var source = new BitmapImage();
        source.BeginInit();
        source.UriSource = new Uri(path);
        source.DecodePixelWidth = decodeWidth;
        source.CacheOption = BitmapCacheOption.OnLoad;
        source.EndInit();

        var bgra = new FormatConvertedBitmap(source, PixelFormats.Bgra32, null, 0);
        int width = bgra.PixelWidth;
        int height = bgra.PixelHeight;
        var pixels = new byte[width * height * 4];
        bgra.CopyPixels(pixels, width * 4, 0);

        bool hasAlpha = false;
        for (int i = 3; i < pixels.Length; i += 4)
        {
            if (pixels[i] < 255) { hasAlpha = true; break; }
        }

        var alpha = new byte[width * height];
        for (int i = 0; i < alpha.Length; i++)
        {
            byte b = pixels[i * 4], g = pixels[i * 4 + 1], r = pixels[i * 4 + 2], a = pixels[i * 4 + 3];
            alpha[i] = hasAlpha ? a : (byte)(255 - (0.2126f * r + 0.7152f * g + 0.0722f * b));
        }
        return new TipMask(width, height, alpha);
    }
}
