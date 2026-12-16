using System.Numerics;
using PaintApp.Core.Artboards;
using PaintApp.Core.Documents;

namespace PaintApp.Core.Export;

/// <param name="Scale">Output size = round(size * Scale); 0.05..16. Below 1 an exact area average is used, above 1 bilinear with clamped edges.</param>
/// <param name="Matte">Null keeps the alpha channel (PNG). A color flattens the image onto it (needed for JPEG, which has no alpha).</param>
public sealed record ExportOptions(
    float Scale = 1f,
    ExportScope Scope = ExportScope.ArtboardOnly,
    ArtboardBackground? Matte = null,
    int Dpi = 72,
    PngFilterMode Filter = PngFilterMode.Adaptive,
    bool SkipHidden = true)
{
    public const float MinScale = 0.05f;
    public const float MaxScale = 16f;
    public const long MaxPixels = 100_000_000;

    public void Validate()
    {
        if (!float.IsFinite(Scale) || Scale < MinScale || Scale > MaxScale)
            throw new ArgumentOutOfRangeException(nameof(Scale), $"Scale must be in {MinScale}..{MaxScale}.");
        if (Dpi is < 0 or > 10_000) throw new ArgumentOutOfRangeException(nameof(Dpi));
    }
}

/// <summary>Straight RGBA8, row 0 = top.</summary>
public sealed record ExportImage(int Width, int Height, byte[] Rgba);

public sealed record ExportJob(Artboard Board, string FileName);

public sealed record ExportedFile(string FileName, int Width, int Height, long Bytes);

public sealed record ExportReport(IReadOnlyList<ExportedFile> Files, IReadOnlyList<string> Skipped);

/// <summary>Resampling of straight RGBA8 images. Averaging is done on PREMULTIPLIED float values so transparent pixels never bleed their color.</summary>
public static class ImageScaler
{
    public static (int Width, int Height) TargetSize(int width, int height, float scale)
    {
        int w = Math.Max(1, (int)MathF.Round(width * scale));
        int h = Math.Max(1, (int)MathF.Round(height * scale));
        return (w, h);
    }

    public static byte[] Scale(ReadOnlySpan<byte> rgba, int width, int height, int newWidth, int newHeight)
    {
        if (rgba.Length != width * height * 4) throw new ArgumentException("Length does not match the size.", nameof(rgba));
        if (newWidth == width && newHeight == height) return rgba.ToArray();

        var src = new Vector4[width * height];
        for (int i = 0; i < src.Length; i++)
        {
            float a = rgba[i * 4 + 3] / 255f;
            src[i] = new Vector4(rgba[i * 4] / 255f * a, rgba[i * 4 + 1] / 255f * a, rgba[i * 4 + 2] / 255f * a, a);
        }

        var result = new byte[newWidth * newHeight * 4];
        double sx = (double)width / newWidth;
        double sy = (double)height / newHeight;
        for (int y = 0; y < newHeight; y++)
        {
            for (int x = 0; x < newWidth; x++)
            {
                Vector4 p = sx > 1 || sy > 1 ? Box(src, width, height, x * sx, (x + 1) * sx, y * sy, (y + 1) * sy) : Bilinear(src, width, height, (x + 0.5) * sx - 0.5, (y + 0.5) * sy - 0.5);
                ArtboardCompositor.ToStraight(p, result.AsSpan((y * newWidth + x) * 4, 4));
            }
        }

        return result;
    }

    /// <summary>Exact area average over the source rectangle [x0,x1) × [y0,y1) (fractional edges are weighted by their covered area).</summary>
    private static Vector4 Box(Vector4[] src, int width, int height, double x0, double x1, double y0, double y1)
    {
        Vector4 sum = Vector4.Zero;
        double total = 0;
        for (int y = (int)Math.Floor(y0); y < Math.Ceiling(y1) && y < height; y++)
        {
            double wy = Math.Min(y + 1, y1) - Math.Max(y, y0);
            for (int x = (int)Math.Floor(x0); x < Math.Ceiling(x1) && x < width; x++)
            {
                double w = (Math.Min(x + 1, x1) - Math.Max(x, x0)) * wy;
                sum += src[y * width + x] * (float)w;
                total += w;
            }
        }

        return total > 0 ? sum / (float)total : Vector4.Zero;
    }

    private static Vector4 Bilinear(Vector4[] src, int width, int height, double fx, double fy)
    {
        int x0 = (int)Math.Floor(fx);
        int y0 = (int)Math.Floor(fy);
        float tx = (float)(fx - x0);
        float ty = (float)(fy - y0);
        Vector4 At(int x, int y) => src[Math.Clamp(y, 0, height - 1) * width + Math.Clamp(x, 0, width - 1)];
        Vector4 top = Vector4.Lerp(At(x0, y0), At(x0 + 1, y0), tx);
        Vector4 bottom = Vector4.Lerp(At(x0, y0 + 1), At(x0 + 1, y0 + 1), tx);
        return Vector4.Lerp(top, bottom, ty);
    }
}

/// <summary>
/// Artboard export (lesson 25). Pipeline per board:  Render (lesson 22) → Scale → [Matte] → PNG encode.
/// The service never touches the file system: the caller passes a <c>write(fileName, bytes)</c> delegate, so tests run in memory.
/// </summary>
public static class ExportService
{
    public static ExportImage Render(PaintDocument document, Artboard board, ExportOptions options)
    {
        options.Validate();
        (int w, int h) = ImageScaler.TargetSize(board.Bounds.Width, board.Bounds.Height, options.Scale);
        if ((long)w * h > ExportOptions.MaxPixels)
            throw new InvalidOperationException($"The output would be {w}x{h} pixels; the limit is {ExportOptions.MaxPixels:N0} pixels.");

        byte[] rgba = ArtboardCompositor.Render(document, board, options.Scope);
        rgba = ImageScaler.Scale(rgba, board.Bounds.Width, board.Bounds.Height, w, h);
        if (options.Matte is { } matte) FlattenOnto(rgba, matte);
        return new ExportImage(w, h, rgba);
    }

    /// <summary>Straight over: out = c * a + matte * (1 - a); the result is opaque. The matte's own alpha is ignored.</summary>
    public static void FlattenOnto(Span<byte> rgba, ArtboardBackground matte)
    {
        for (int i = 0; i < rgba.Length; i += 4)
        {
            int a = rgba[i + 3];
            rgba[i] = (byte)((rgba[i] * a + matte.R * (255 - a) + 127) / 255);
            rgba[i + 1] = (byte)((rgba[i + 1] * a + matte.G * (255 - a) + 127) / 255);
            rgba[i + 2] = (byte)((rgba[i + 2] * a + matte.B * (255 - a) + 127) / 255);
            rgba[i + 3] = 255;
        }
    }

    public static byte[] EncodePng(ExportImage image, ExportOptions options) =>
        PngEncoder.Encode(image.Width, image.Height, image.Rgba, new PngOptions(options.Filter, Dpi: options.Dpi));

    /// <summary>One job per artboard in stacking order (bottom to top), hidden boards skipped when requested, with unique file names.</summary>
    public static IReadOnlyList<ExportJob> Plan(PaintDocument document, ExportOptions options, string extension = ".png", IEnumerable<string>? alreadyTaken = null)
    {
        var taken = new HashSet<string>(alreadyTaken ?? [], StringComparer.OrdinalIgnoreCase);
        var jobs = new List<ExportJob>();
        foreach (Artboard board in document.Artboards.Active)
        {
            if (options.SkipHidden && !board.Group.Visible) continue;
            jobs.Add(new ExportJob(board, ExportNaming.Unique(board.Name, extension, taken)));
        }

        return jobs;
    }

    public static ExportReport ExportAll(PaintDocument document, ExportOptions options, Action<string, byte[]> write, IProgress<double>? progress = null)
    {
        options.Validate();
        IReadOnlyList<ExportJob> jobs = Plan(document, options);
        var files = new List<ExportedFile>();
        var skipped = new List<string>();
        if (options.SkipHidden)
            skipped.AddRange(document.Artboards.Active.Where(b => !b.Group.Visible).Select(b => b.Name));

        for (int i = 0; i < jobs.Count; i++)
        {
            ExportImage image = Render(document, jobs[i].Board, options);
            byte[] png = EncodePng(image, options);
            write(jobs[i].FileName, png);
            files.Add(new ExportedFile(jobs[i].FileName, image.Width, image.Height, png.LongLength));
            progress?.Report((i + 1d) / jobs.Count);
        }

        return new ExportReport(files, skipped);
    }
}
