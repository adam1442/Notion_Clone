using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace PaintApp.Core.Documents;

/// <summary>Writes a <see cref="DocumentSnapshot"/> to any stream as a <c>.paintdoc</c> ZIP. Pure: no file names, no UI, no GL. Same snapshot ⇒ same bytes.</summary>
public static class DocumentWriter
{
    private static readonly JsonSerializerOptions Pretty = new() { WriteIndented = true };

    public static void Write(
        DocumentSnapshot snapshot,
        Stream output,
        SaveOptions? options = null,
        IProgress<double>? progress = null,
        CancellationToken cancel = default)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        ArgumentNullException.ThrowIfNull(output);
        options ??= new SaveOptions();

        var blobs = new List<(string Entry, byte[] Data)>();
        JsonObject manifest = BuildManifest(snapshot, blobs);

        using var zip = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true);
        WriteEntry(zip, DocumentFormat.MimeEntry, Encoding.ASCII.GetBytes(DocumentFormat.MimeType), CompressionLevel.NoCompression);
        WriteEntry(zip, DocumentFormat.ManifestEntry, Encoding.UTF8.GetBytes(manifest.ToJsonString(Pretty)), CompressionLevel.Optimal);

        for (int i = 0; i < blobs.Count; i++)
        {
            cancel.ThrowIfCancellationRequested();
            WriteEntry(zip, blobs[i].Entry, blobs[i].Data, options.Compression);
            progress?.Report((i + 1) / (double)blobs.Count);
        }
    }

    private static void WriteEntry(ZipArchive zip, string name, byte[] data, CompressionLevel level)
    {
        ZipArchiveEntry entry = zip.CreateEntry(name, level);
        entry.LastWriteTime = DocumentFormat.FixedTime;
        using Stream stream = entry.Open();
        stream.Write(data);
    }

    private static JsonObject BuildManifest(DocumentSnapshot snapshot, List<(string Entry, byte[] Data)> blobs)
    {
        int layerNo = 0;
        int maskNo = 0;

        JsonObject Blob(string folder, ref int counter, byte[] data)
        {
            string entry = $"{folder}/{++counter:D4}.rgba";
            blobs.Add((entry, data));
            return new JsonObject { ["entry"] = entry, ["sha256"] = Convert.ToHexStringLower(SHA256.HashData(data)) };
        }

        JsonArray Nodes(IReadOnlyList<NodeSnapshot> nodes, ref int layers, ref int masks)
        {
            var array = new JsonArray();
            foreach (NodeSnapshot n in nodes)
            {
                var obj = new JsonObject
                {
                    ["type"] = n.Kind == NodeKind.Layer ? "layer" : "group",
                    ["id"] = n.Id.ToString(),
                    ["name"] = n.Name,
                    ["visible"] = n.Visible,
                    ["opacity"] = n.Opacity,
                    ["blendMode"] = n.BlendMode.ToString(),   // the NAME, never the number (see BlendMode.cs)
                };

                if (n.Kind == NodeKind.Layer)
                {
                    obj["locked"] = n.Locked;
                    obj["pixels"] = Blob("layers", ref layers, n.Pixels ?? throw new InvalidOperationException("A layer snapshot has no pixels."));
                }
                else
                {
                    obj["passThrough"] = n.PassThrough;
                }

                if (n.Mask is { } mask)
                {
                    JsonObject m = Blob("masks", ref masks, mask.Pixels);
                    m["enabled"] = mask.Enabled;
                    obj["mask"] = m;
                }

                if (n.Kind == NodeKind.Group) obj["children"] = Nodes(n.Children, ref layers, ref masks);
                array.Add(obj);
            }

            return array;
        }

        var root = new JsonObject
        {
            ["format"] = DocumentFormat.FormatName,
            ["version"] = DocumentFormat.Version,
            ["canvas"] = new JsonObject { ["width"] = snapshot.Size.Width, ["height"] = snapshot.Size.Height },
            ["pixels"] = new JsonObject { ["format"] = DocumentFormat.PixelFormat, ["rowOrder"] = DocumentFormat.RowOrder },
            ["activeNode"] = snapshot.ActiveNodeId?.ToString(),
            ["brush"] = snapshot.BrushJson is null ? null : JsonNode.Parse(snapshot.BrushJson),
        };
        root["nodes"] = Nodes(snapshot.Nodes, ref layerNo, ref maskNo);
        root["artboards"] = ArtboardManifest.Write(snapshot.Artboards);
        return root;
    }
}
