using System.Globalization;
using System.IO.Compression;
using System.Text.Json.Nodes;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Documents;

/// <summary>What a <c>.paintdoc</c> contains, read from its manifest only (no pixel is decompressed, no hash is checked: <see cref="DocumentReader.Validate"/> does that).</summary>
public sealed record DocumentFileInfo(
    int FileVersion,
    CanvasSize Size,
    int Surfaces,
    int RawSurfaces,
    int TiledSurfaces,
    int StoredTiles,
    long StoredBytes,
    long DenseBytes,
    long FileBytes)
{
    /// <summary>One line for a status bar or a message box.</summary>
    public string Describe() => string.Create(CultureInfo.InvariantCulture,
        $"file v{FileVersion} · {Size.Width}×{Size.Height} · {Surfaces} surface(s) ({TiledSurfaces} tiled, {RawSurfaces} raw) · {StoredTiles} tiles · pixels {Format(StoredBytes)} stored of {Format(DenseBytes)} dense · file {Format(FileBytes)}");

    private static string Format(long bytes) =>
        bytes < 1024 ? $"{bytes} B" : bytes < 1024 * 1024 ? $"{bytes / 1024d:0.#} KiB" : $"{bytes / (1024d * 1024d):0.#} MiB";
}

/// <summary>Reads the facts of a document file that the user can check by eye (lesson 36c). Same rule as the reader: a bad file gives a <see cref="DocumentFormatException"/>, nothing else.</summary>
public static class DocumentInspector
{
    public static DocumentFileInfo Inspect(string path)
    {
        using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        return Inspect(file);
    }

    public static DocumentFileInfo Inspect(Stream input)
    {
        try
        {
            using ZipArchive zip = DocumentReader.Open(input);
            ZipArchiveEntry entry = zip.GetEntry(DocumentFormat.ManifestEntry) ?? throw new DocumentFormatException("manifest.json is missing.");
            if (entry.Length > DocumentFormat.MaxManifestBytes) throw new DocumentFormatException("manifest.json is too large.");

            var bytes = new byte[entry.Length];
            using (Stream s = entry.Open()) s.ReadExactly(bytes);

            int fileVersion = JsonNode.Parse(bytes) is JsonObject root && root["version"] is JsonValue v && v.TryGetValue(out int version) ? version : 0;
            ParsedManifest manifest = ManifestParser.Parse(bytes, new LoadOptions(), []);

            int raw = 0, tiled = 0, tiles = 0;
            long stored = 0;
            void Walk(IEnumerable<ParsedNode> nodes)
            {
                foreach (ParsedNode n in nodes)
                {
                    foreach (BlobRef? blob in new[] { n.Pixels, n.MaskPixels })
                    {
                        if (blob is null) continue;
                        if (blob.Tiles is null)
                        {
                            raw++;
                            stored += (long)manifest.Size.Width * manifest.Size.Height * 4;
                        }
                        else
                        {
                            tiled++;
                            tiles += blob.Tiles.Cells.Count;
                            stored += SparsePixels.ExpectedBytes(blob.Tiles.Cells, manifest.Size.Width, manifest.Size.Height);
                        }
                    }

                    Walk(n.Children);
                }
            }

            Walk(manifest.Nodes);
            long dense = (long)(raw + tiled) * manifest.Size.Width * manifest.Size.Height * 4;
            return new DocumentFileInfo(fileVersion, manifest.Size, raw + tiled, raw, tiled, tiles, stored, dense, input.Length);
        }
        catch (Exception e) when (e is InvalidDataException or EndOfStreamException or NotSupportedException)
        {
            throw new DocumentFormatException($"The file is damaged or is not a PaintApp document ({e.Message}).");
        }
    }
}
