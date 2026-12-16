using System.Text.Json.Nodes;
using PaintApp.Core.Artboards;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Documents;

/// <summary>A frozen artboard for saving. The board is identified by the id of its group, so the group's name, pixels and mask are saved once, by the tree.</summary>
public sealed record ArtboardSnapshot(Guid GroupId, PixelRect Bounds, ArtboardBackground Background, bool Locked);

internal sealed record ArtboardRecord(Guid GroupId, PixelRect Bounds, ArtboardBackground Background, bool Locked);

/// <summary>
/// The "artboards" part of manifest.json (file version 2). Same rules as the rest of the reader: unknown fields are ignored,
/// a missing required field or a wrong type is an ERROR, a value that makes no sense in this document is repaired with a WARNING.
/// <code>
/// "artboards": [ { "group": "&lt;guid of a top-level group&gt;", "x": 0, "y": 0, "width": 512, "height": 512,
///                  "background": "#FFFFFFFF" | null, "locked": false } ]
/// </code>
/// </summary>
internal static class ArtboardManifest
{
    public static JsonArray Write(IEnumerable<ArtboardSnapshot> boards)
    {
        var array = new JsonArray();
        foreach (ArtboardSnapshot b in boards)
        {
            array.Add(new JsonObject
            {
                ["group"] = b.GroupId.ToString(),
                ["x"] = b.Bounds.X,
                ["y"] = b.Bounds.Y,
                ["width"] = b.Bounds.Width,
                ["height"] = b.Bounds.Height,
                ["background"] = b.Background.IsTransparent ? null : b.Background.ToHex(),
                ["locked"] = b.Locked,
            });
        }

        return array;
    }

    /// <summary>Structure only (cheap, no pixels loaded yet); whether the group exists is checked later by <see cref="Restore"/>.</summary>
    public static List<ArtboardRecord> Parse(JsonObject root, List<string> warnings)
    {
        var result = new List<ArtboardRecord>();
        JsonNode? node = root["artboards"];
        if (node is null) return result;
        if (node is not JsonArray array) throw new DocumentFormatException("manifest.json: 'artboards' must be an array.");
        if (array.Count > DocumentFormat.MaxNodes) throw new DocumentFormatException($"The file has more than {DocumentFormat.MaxNodes} artboards.");

        foreach (JsonNode? item in array)
        {
            if (item is not JsonObject obj) throw new DocumentFormatException("An artboard must be an object.");

            if (!Guid.TryParse(Text(obj, "group"), out Guid group)) throw new DocumentFormatException("An artboard has no valid 'group' id.");
            var bounds = new PixelRect(Int(obj, "x"), Int(obj, "y"), Int(obj, "width"), Int(obj, "height"));

            ArtboardBackground background = ArtboardBackground.Transparent;
            if (obj["background"] is JsonValue v && v.TryGetValue(out string? hex) && hex is not null)
            {
                if (!ArtboardBackground.TryParseHex(hex, out background))
                    warnings.Add($"Artboard background '{hex}' is not #RRGGBBAA; transparent is used.");
            }

            bool locked = obj["locked"] is JsonValue l && l.TryGetValue(out bool b) && b;
            result.Add(new ArtboardRecord(group, bounds, background, locked));
        }

        return result;
    }

    /// <summary>Connects the records to the loaded tree. Anything unusable is skipped or repaired with a warning; the document always opens.</summary>
    public static void Restore(PaintDocument document, IReadOnlyList<ArtboardRecord> records, List<string> warnings)
    {
        var canvas = new PixelRect(0, 0, document.Size.Width, document.Size.Height);
        foreach (ArtboardRecord record in records)
        {
            LayerGroup? group = document.Tree.Root.Children.OfType<LayerGroup>().FirstOrDefault(g => g.Id == record.GroupId);
            if (group is null)
            {
                warnings.Add($"An artboard points to group {record.GroupId}, which is not a top-level group; the artboard was dropped.");
                continue;
            }

            if (document.Artboards.Find(record.GroupId) is not null)
            {
                warnings.Add($"Group '{group.Name}' is listed as an artboard twice; the second entry was dropped.");
                continue;
            }

            PixelRect rect = record.Bounds.Intersect(canvas);
            if (rect.IsEmpty)
            {
                warnings.Add($"Artboard '{group.Name}' lies outside the canvas; it was dropped.");
                continue;
            }

            if (rect != record.Bounds) warnings.Add($"Artboard '{group.Name}' was cut to the canvas.");
            if (group.PassThrough)
            {
                group.PassThrough = false;
                warnings.Add($"Artboard '{group.Name}' was a Pass Through group; artboards are isolated, so it was changed.");
            }

            document.Artboards.Add(new Artboard(group, rect, record.Background) { Locked = record.Locked });
        }
    }

    private static string? Text(JsonObject obj, string key) =>
        obj[key] is JsonValue v && v.TryGetValue(out string? s) ? s : null;

    private static int Int(JsonObject obj, string key) =>
        obj[key] is JsonValue v && v.TryGetValue(out int i) ? i : throw new DocumentFormatException($"An artboard needs an integer '{key}'.");
}

/// <summary>Built-in upgrades. Version 1 → 2: version 2 only ADDS the optional "artboards" array, so the upgrade adds an empty one.</summary>
internal sealed class AddArtboardsMigration : IDocumentMigration
{
    public int FromVersion => 1;

    public void Apply(JsonObject manifest) => manifest["artboards"] ??= new JsonArray();
}
