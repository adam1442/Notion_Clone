using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using PaintApp.Core.Presets;

namespace PaintApp.Core.Documents;

public sealed record DocumentLoadResult(PaintDocument Document, IReadOnlyList<string> Warnings);

/// <summary>
/// Reads a <c>.paintdoc</c> from any seekable stream. The rule for the whole class: a bad file produces a <see cref="DocumentFormatException"/>
/// with a readable message and nothing else (no <see cref="OutOfMemoryException"/>, no <see cref="InvalidDataException"/>, no half-built document).
/// Nothing is extracted to disk, so there is no "zip slip" path problem: entry names are only dictionary keys.
/// </summary>
public static class DocumentReader
{
    public static DocumentLoadResult Read(
        Stream input,
        ILayerSurfaceFactory factory,
        LoadOptions? options = null,
        IProgress<double>? progress = null,
        CancellationToken cancel = default)
    {
        ArgumentNullException.ThrowIfNull(factory);
        options ??= new LoadOptions();
        var warnings = new List<string>();

        try
        {
            using ZipArchive zip = Open(input);
            ParsedManifest manifest = ReadManifest(zip, options, warnings);
            CheckBudget(manifest, options);

            var tree = new LayerTree();
            int total = Math.Max(1, Count(manifest.Nodes));
            int done = 0;
            Build(tree, tree.Root, manifest.Nodes);
            return Finish(manifest, tree, warnings);

            void Build(LayerTree t, LayerGroup parent, List<ParsedNode> nodes)
            {
                foreach (ParsedNode n in nodes)
                {
                    cancel.ThrowIfCancellationRequested();
                    ILayerNode created = n.Kind == NodeKind.Layer
                        ? new Layer(n.Id, n.Name, LoadSurface(zip, n.Pixels!, manifest.Size, factory, options, warnings, n.Name, transparentOnFailure: true))
                        {
                            Visible = n.Visible,
                            Opacity = n.Opacity,
                            BlendMode = n.BlendMode,
                            Locked = n.Locked,
                        }
                        : new LayerGroup(n.Id, n.Name)
                        {
                            Visible = n.Visible,
                            Opacity = n.Opacity,
                            BlendMode = n.BlendMode,
                            PassThrough = n.PassThrough,
                        };

                    if (n.MaskPixels is { } maskRef)
                    {
                        ILayerSurface maskSurface = LoadSurface(zip, maskRef, manifest.Size, factory, options, warnings, n.Name + " (mask)", transparentOnFailure: false);
                        created.Mask = new LayerMask(maskSurface) { Enabled = n.MaskEnabled };
                    }

                    t.Insert(parent, parent.Children.Count, created);
                    progress?.Report(++done / (double)total);
                    if (created is LayerGroup group) Build(t, group, n.Children);
                }
            }
        }
        catch (Exception e) when (e is InvalidDataException or EndOfStreamException or NotSupportedException)
        {
            throw new DocumentFormatException($"The file is damaged or is not a PaintApp document ({e.Message}).");
        }
    }

    /// <summary>Checks structure and every hash without creating any surface. Used after saving to make sure what was written can be read.</summary>
    public static IReadOnlyList<string> Validate(Stream input, LoadOptions? options = null)
    {
        options ??= new LoadOptions();
        var warnings = new List<string>();
        try
        {
            using ZipArchive zip = Open(input);
            ParsedManifest manifest = ReadManifest(zip, options, warnings);
            CheckBudget(manifest, options);

            foreach (BlobRef blob in Blobs(manifest.Nodes)) ReadBlob(zip, blob, ExpectedBytes(blob, manifest.Size));
            return warnings;
        }
        catch (Exception e) when (e is InvalidDataException or EndOfStreamException or NotSupportedException)
        {
            throw new DocumentFormatException($"The file is damaged or is not a PaintApp document ({e.Message}).");
        }
    }

    internal static ZipArchive Open(Stream input)
    {
        if (!input.CanSeek) throw new ArgumentException("The stream must be seekable.", nameof(input));
        try { return new ZipArchive(input, ZipArchiveMode.Read, leaveOpen: true); }
        catch (InvalidDataException) { throw new DocumentFormatException("This is not a PaintApp document (it is not a ZIP archive)."); }
    }

    private static ParsedManifest ReadManifest(ZipArchive zip, LoadOptions options, List<string> warnings)
    {
        ZipArchiveEntry entry = zip.GetEntry(DocumentFormat.ManifestEntry) ?? throw new DocumentFormatException("manifest.json is missing.");
        if (entry.Length > DocumentFormat.MaxManifestBytes) throw new DocumentFormatException("manifest.json is too large.");

        var bytes = new byte[entry.Length];
        using (Stream s = entry.Open())
        {
            s.ReadExactly(bytes);
            if (s.ReadByte() != -1) throw new DocumentFormatException("manifest.json is larger than it declares.");
        }

        if (zip.GetEntry(DocumentFormat.MimeEntry) is null) warnings.Add("The 'mimetype' entry is missing.");
        return ManifestParser.Parse(bytes, options, warnings);
    }

    private static void CheckBudget(ParsedManifest manifest, LoadOptions options)
    {
        long perSurface = (long)manifest.Size.Width * manifest.Size.Height * 4;
        long total = perSurface * Blobs(manifest.Nodes).Count();
        if (total > options.MaxTotalPixelBytes)
            throw new DocumentFormatException($"The document would need {total / (1024 * 1024)} MiB of pixels; the limit is {options.MaxTotalPixelBytes / (1024 * 1024)} MiB.");
    }

    private static IEnumerable<BlobRef> Blobs(IEnumerable<ParsedNode> nodes)
    {
        foreach (ParsedNode n in nodes)
        {
            if (n.Pixels is not null) yield return n.Pixels;
            if (n.MaskPixels is not null) yield return n.MaskPixels;
            foreach (BlobRef b in Blobs(n.Children)) yield return b;
        }
    }

    private static int Count(IEnumerable<ParsedNode> nodes) => nodes.Sum(n => 1 + Count(n.Children));

    private static ILayerSurface LoadSurface(
        ZipArchive zip, BlobRef blob, CanvasSize size, ILayerSurfaceFactory factory,
        LoadOptions options, List<string> warnings, string owner, bool transparentOnFailure)
    {
        ILayerSurface surface = factory.Create(size.Width, size.Height);
        var all = new PixelRect(0, 0, size.Width, size.Height);
        try
        {
            byte[] data = ReadBlob(zip, blob, ExpectedBytes(blob, size));
            if (blob.Tiles is null) surface.WritePixels(all, PixelRows.Convert(data, size.Width, size.Height, options.RowOrder));
            else WriteTiles(surface, SparsePixels.Unpack(blob.Tiles.Cells, data, size.Width, size.Height), options.RowOrder);
        }
        catch (CorruptEntryException e) when (options.RecoverCorrupt)
        {
            warnings.Add($"'{owner}' could not be read ({e.Message}); " + (transparentOnFailure ? "it was replaced by an empty layer." : "it was replaced by a fully revealing mask."));
            if (!transparentOnFailure)
                surface.WritePixels(all, PixelRows.Convert(LayerMask.SolidPixels(size.Width, size.Height, MaskFill.RevealAll), size.Width, size.Height, options.RowOrder));
        }

        return surface;
    }

    /// <summary>The exact length the entry must have: the whole surface for "raw", the sum of the clipped tiles for "tiles".</summary>
    private static int ExpectedBytes(BlobRef blob, CanvasSize size) =>
        blob.Tiles is null
            ? checked(size.Width * size.Height * 4)
            : checked((int)SparsePixels.ExpectedBytes(blob.Tiles.Cells, size.Width, size.Height));

    /// <summary>
    /// A surface starts transparent, so only the stored tiles are written. A top-first surface takes the tiles one by one (a TiledSurface allocates only those);
    /// a bottom-first surface (the GPU) needs the whole image flipped, because the tiles' places flip too.
    /// </summary>
    private static void WriteTiles(ILayerSurface surface, SparsePixels sparse, SurfaceRowOrder order)
    {
        if (order == SurfaceRowOrder.BottomFirst)
        {
            surface.WritePixels(new PixelRect(0, 0, sparse.Width, sparse.Height), PixelRows.FlipVertical(sparse.ToDense(), sparse.Width, sparse.Height));
            return;
        }

        foreach (PixelTile t in sparse.Tiles) surface.WritePixels(SparsePixels.TileRect(t.Tx, t.Ty, sparse.Width, sparse.Height), t.Pixels);
    }

    private static byte[] ReadBlob(ZipArchive zip, BlobRef blob, int expected)
    {
        ZipArchiveEntry entry = zip.GetEntry(blob.Entry) ?? throw new CorruptEntryException($"entry '{blob.Entry}' is missing");
        if (entry.Length != expected) throw new CorruptEntryException($"entry '{blob.Entry}' has {entry.Length} bytes, expected {expected}");

        var data = new byte[expected];
        try
        {
            using Stream s = entry.Open();
            s.ReadExactly(data);
            if (s.ReadByte() != -1) throw new CorruptEntryException($"entry '{blob.Entry}' is larger than it declares");
        }
        catch (Exception e) when (e is InvalidDataException or EndOfStreamException)
        {
            throw new CorruptEntryException($"entry '{blob.Entry}' cannot be decompressed");
        }

        if (!string.Equals(Convert.ToHexStringLower(SHA256.HashData(data)), blob.Sha256, StringComparison.OrdinalIgnoreCase))
            throw new CorruptEntryException($"entry '{blob.Entry}' does not match its SHA-256");
        return data;
    }

    private static DocumentLoadResult Finish(ParsedManifest manifest, LayerTree tree, List<string> warnings)
    {
        BrushPreset? brush = null;
        if (manifest.Brush is { } json)
        {
            try
            {
                PresetLoadResult loaded = PresetJson.FromJson(json);
                brush = loaded.Preset;
                warnings.AddRange(loaded.Warnings.Select(w => "Brush: " + w));
            }
            catch (Exception e) when (e is PresetFormatException or InvalidOperationException or FormatException)
            {
                warnings.Add($"The saved brush could not be read ({e.Message}); the default brush is used.");
            }
        }

        var document = new PaintDocument(manifest.Size, tree) { ActiveNodeId = manifest.ActiveNode, ActiveBrush = brush };
        ArtboardManifest.Restore(document, manifest.Artboards, warnings);
        return new DocumentLoadResult(document, warnings);
    }
}
