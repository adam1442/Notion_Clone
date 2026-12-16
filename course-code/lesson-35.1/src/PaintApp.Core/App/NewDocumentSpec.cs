using System.Numerics;
using PaintApp.Core.Artboards;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.App;

/// <summary>A named canvas size. Print sizes are given in pixels at the stated Dpi (A4 at 300 dpi = 210 × 297 mm → 2480 × 3508 px).</summary>
public sealed record DocumentPreset(string Category, string Name, int Width, int Height, int Dpi)
{
    public DocumentPreset Rotated => this with { Width = Height, Height = Width };

    public override string ToString() => $"{Name} — {Width} × {Height}";
}

public static class DocumentPresets
{
    /// <summary>Pixels for a paper size: round(millimetres / 25.4 * dpi).</summary>
    public static int MmToPixels(double millimetres, int dpi) => (int)Math.Round(millimetres / 25.4 * dpi);

    public static IReadOnlyList<DocumentPreset> All { get; } =
    [
        new("Screen", "HD 1080p", 1920, 1080, 72),
        new("Screen", "4K UHD", 3840, 2160, 72),
        new("Screen", "Square 2048", 2048, 2048, 72),
        new("Screen", "Instagram post 4:5", 1080, 1350, 72),
        new("Screen", "Icon 512", 512, 512, 72),
        new("Print", "A5 · 300 dpi", MmToPixels(148, 300), MmToPixels(210, 300), 300),
        new("Print", "A4 · 300 dpi", MmToPixels(210, 300), MmToPixels(297, 300), 300),
        new("Print", "A3 · 300 dpi", MmToPixels(297, 300), MmToPixels(420, 300), 300),
        new("Print", "US Letter · 300 dpi", 2550, 3300, 300),
        new("Print", "A4 · 150 dpi", MmToPixels(210, 150), MmToPixels(297, 150), 150),
    ];

    public static IReadOnlyList<string> Categories => [.. All.Select(p => p.Category).Distinct()];
}

/// <summary>
/// What the "New document" dialog collects. Limits (our design): each side 1..16384 and at most 64 million pixels
/// (a CPU layer is 4 bytes per pixel, so one full-size layer is at most 256 MB).
/// </summary>
public sealed record NewDocumentSpec(
    string Name,
    int Width,
    int Height,
    int Dpi = 72,
    ArtboardBackground Background = default,
    bool WithArtboard = true)
{
    public const int MaxSide = 16384;
    public const long MaxPixels = 64_000_000;

    public long Pixels => (long)Width * Height;

    /// <summary>One full-size RGBA8 layer, in bytes.</summary>
    public long LayerBytes => Pixels * 4;

    /// <summary>Null when valid, otherwise a short message the dialog can show.</summary>
    public string? Validate()
    {
        if (Width < 1 || Height < 1) return "Width and height must be at least 1 pixel.";
        if (Width > MaxSide || Height > MaxSide) return $"Each side must be at most {MaxSide} pixels.";
        if (Pixels > MaxPixels) return $"The canvas may have at most {MaxPixels:N0} pixels.";
        if (Dpi is < 1 or > 2400) return "Dpi must be between 1 and 2400.";
        return null;
    }

    public static NewDocumentSpec FromPreset(DocumentPreset preset, ArtboardBackground background = default, bool landscape = false)
    {
        DocumentPreset p = landscape == preset.Width < preset.Height ? preset.Rotated : preset;
        return new NewDocumentSpec(preset.Name, p.Width, p.Height, p.Dpi, background);
    }
}

public static class DocumentFactory
{
    /// <summary>
    /// A new document: one "Background" layer. With <see cref="NewDocumentSpec.WithArtboard"/> that layer is wrapped in a full-canvas artboard
    /// named after the document and the chosen color is the artboard background; otherwise the layer itself is filled with the color.
    /// Creating the document is not an undo step and the document starts clean.
    /// </summary>
    public static DocumentSession Create(NewDocumentSpec spec, ILayerSurfaceFactory? surfaces = null)
    {
        if (spec.Validate() is { } problem) throw new ArgumentException(problem, nameof(spec));

        var size = new CanvasSize(spec.Width, spec.Height);
        ILayerSurfaceFactory factory = surfaces ?? new CpuLayerSurfaceFactory();
        DocumentSession session = DocumentSession.New(size, factory);
        var full = new PixelRect(0, 0, size.Width, size.Height);
        var background = (Layer)session.Document.Tree.Root.Children[0];

        if (spec.WithArtboard)
        {
            var editor = new ArtboardEditor(session.Document, session.History, factory);
            editor.FromNodes([background], string.IsNullOrWhiteSpace(spec.Name) ? "Artboard 1" : spec.Name, full, spec.Background);
        }
        else if (!spec.Background.IsTransparent)
        {
            var color = new Vector4(spec.Background.R, spec.Background.G, spec.Background.B, spec.Background.A) / 255f;
            ((ICpuPixels)background.Surface).Fill(full, color);
        }

        session.History.Clear();
        session.Document.ActiveNodeId = background.Id;
        session.Dirty.MarkClean(session.Dirty.Capture());
        return session;
    }
}
