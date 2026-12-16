using System.Text.Json;
using System.Text.Json.Nodes;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Documents;

internal sealed record BlobRef(string Entry, string Sha256);

internal sealed class ParsedNode
{
    public NodeKind Kind { get; init; }
    public Guid Id { get; init; }
    public string Name { get; init; } = "";
    public bool Visible { get; init; }
    public float Opacity { get; init; }
    public BlendMode BlendMode { get; init; }
    public bool Locked { get; init; }
    public bool PassThrough { get; init; }
    public BlobRef? Pixels { get; init; }
    public BlobRef? MaskPixels { get; init; }
    public bool MaskEnabled { get; init; }
    public List<ParsedNode> Children { get; } = [];
}

internal sealed record ParsedManifest(CanvasSize Size, List<ParsedNode> Nodes, Guid? ActiveNode, JsonObject? Brush, List<ArtboardRecord> Artboards);

/// <summary>
/// Turns the JSON text into a validated plain object tree. Nothing is allocated for pixels here, so a hostile file is rejected cheaply.
/// Rules: unknown fields are IGNORED (a newer minor version may add them), missing required fields and wrong types are ERRORS,
/// out-of-range values are clamped with a WARNING.
/// </summary>
internal static class ManifestParser
{
    private static readonly IDocumentMigration[] BuiltInMigrations = [new AddArtboardsMigration()];

    public static ParsedManifest Parse(byte[] utf8, LoadOptions options, List<string> warnings)
    {
        JsonNode? node;
        try { node = JsonNode.Parse(utf8); }
        catch (JsonException e) { throw new DocumentFormatException($"manifest.json is not valid JSON: {e.Message}"); }
        if (node is not JsonObject root) throw new DocumentFormatException("manifest.json: the root must be an object.");

        if (Req<string>(root, "format") != DocumentFormat.FormatName)
            throw new DocumentFormatException($"This is not a PaintApp document (format must be '{DocumentFormat.FormatName}').");

        int version = Req<int>(root, "version");
        if (version > DocumentFormat.Version)
            throw new DocumentFormatException($"This file was saved by a newer version of the app (file version {version}, this build reads up to {DocumentFormat.Version}). Update the app to open it.");
        if (version < 0) throw new DocumentFormatException($"Invalid file version {version}.");

        while (version < DocumentFormat.Version)
        {
            IDocumentMigration migration = options.Migrations?.FirstOrDefault(m => m.FromVersion == version)
                ?? BuiltInMigrations.FirstOrDefault(m => m.FromVersion == version)
                ?? throw new DocumentFormatException($"No migration from file version {version} is available.");
            migration.Apply(root);
            version++;
            root["version"] = version;
        }

        JsonObject canvas = ReqObj(root, "canvas");
        int width = Req<int>(canvas, "width");
        int height = Req<int>(canvas, "height");
        if (width < 1 || height < 1 || width > DocumentFormat.MaxSide || height > DocumentFormat.MaxSide)
            throw new DocumentFormatException($"The canvas size {width}×{height} is outside 1..{DocumentFormat.MaxSide}.");

        JsonObject pixels = ReqObj(root, "pixels");
        if (Req<string>(pixels, "format") != DocumentFormat.PixelFormat || Req<string>(pixels, "rowOrder") != DocumentFormat.RowOrder)
            throw new DocumentFormatException("The pixel format of this file is not supported.");

        var ids = new HashSet<Guid>();
        int count = 0;
        List<ParsedNode> nodes = ParseNodes(ReqArray(root, "nodes"), 1, ids, ref count, warnings);

        Guid? active = null;
        if (root["activeNode"] is JsonValue a && a.TryGetValue(out string? activeText) && Guid.TryParse(activeText, out Guid activeId))
        {
            if (ids.Contains(activeId)) active = activeId;
            else warnings.Add("The active layer of the file does not exist; none is active.");
        }

        List<ArtboardRecord> artboards = ArtboardManifest.Parse(root, warnings);
        return new ParsedManifest(new CanvasSize(width, height), nodes, active, root["brush"] as JsonObject, artboards);
    }

    private static List<ParsedNode> ParseNodes(JsonArray array, int depth, HashSet<Guid> ids, ref int count, List<string> warnings)
    {
        if (depth > DocumentFormat.MaxDepth) throw new DocumentFormatException($"The layer tree is deeper than {DocumentFormat.MaxDepth} levels.");

        var result = new List<ParsedNode>(array.Count);
        foreach (JsonNode? item in array)
        {
            if (item is not JsonObject obj) throw new DocumentFormatException("A node must be an object.");
            if (++count > DocumentFormat.MaxNodes) throw new DocumentFormatException($"The file has more than {DocumentFormat.MaxNodes} layers and groups.");

            string type = Req<string>(obj, "type");
            NodeKind kind = type switch
            {
                "layer" => NodeKind.Layer,
                "group" => NodeKind.Group,
                _ => throw new DocumentFormatException($"Unknown node type '{type}'."),
            };

            if (!Guid.TryParse(Req<string>(obj, "id"), out Guid id)) throw new DocumentFormatException("A node has an invalid id.");
            if (!ids.Add(id)) throw new DocumentFormatException($"The id {id} appears twice.");

            double opacity = Opt(obj, "opacity", 1.0);
            if (!double.IsFinite(opacity)) throw new DocumentFormatException("An opacity is not a number.");
            if (opacity is < 0.0 or > 1.0) warnings.Add($"Opacity {opacity} of '{Opt(obj, "name", "")}' is outside 0..1 and was clamped.");

            string blendName = Opt(obj, "blendMode", "Normal");
            BlendMode blend = BlendMode.Normal;
            if (Enum.TryParse(blendName, ignoreCase: false, out BlendMode parsed) && Enum.GetName(parsed) == blendName) blend = parsed;
            else warnings.Add($"Unknown blend mode '{blendName}' on '{Opt(obj, "name", "")}'; Normal is used.");

            BlobRef? maskRef = null;
            bool maskEnabled = true;
            if (obj["mask"] is JsonObject maskObj)
            {
                maskRef = ReadBlob(maskObj);
                maskEnabled = Opt(maskObj, "enabled", true);
            }

            var parsedNode = new ParsedNode
            {
                Kind = kind,
                Id = id,
                Name = Opt(obj, "name", ""),
                Visible = Opt(obj, "visible", true),
                Opacity = (float)Math.Clamp(opacity, 0.0, 1.0),
                BlendMode = blend,
                Locked = Opt(obj, "locked", false),
                PassThrough = Opt(obj, "passThrough", true),
                Pixels = kind == NodeKind.Layer ? ReadBlob(ReqObj(obj, "pixels")) : null,
                MaskPixels = maskRef,
                MaskEnabled = maskEnabled,
            };

            if (kind == NodeKind.Group && obj["children"] is JsonArray kids)
                parsedNode.Children.AddRange(ParseNodes(kids, depth + 1, ids, ref count, warnings));

            result.Add(parsedNode);
        }

        return result;
    }

    private static BlobRef ReadBlob(JsonObject obj) => new(Req<string>(obj, "entry"), Req<string>(obj, "sha256"));

    internal static T Req<T>(JsonObject obj, string key)
    {
        if (!obj.TryGetPropertyValue(key, out JsonNode? node) || node is null) throw new DocumentFormatException($"Missing field '{key}'.");
        try { return node.GetValue<T>(); }
        catch (Exception e) when (e is InvalidOperationException or FormatException)
        {
            throw new DocumentFormatException($"The field '{key}' has the wrong type.");
        }
    }

    private static T Opt<T>(JsonObject obj, string key, T fallback)
    {
        if (!obj.TryGetPropertyValue(key, out JsonNode? node) || node is null) return fallback;
        try { return node.GetValue<T>(); }
        catch (Exception e) when (e is InvalidOperationException or FormatException)
        {
            throw new DocumentFormatException($"The field '{key}' has the wrong type.");
        }
    }

    private static JsonObject ReqObj(JsonObject obj, string key) =>
        obj[key] as JsonObject ?? throw new DocumentFormatException($"Missing or invalid object '{key}'.");

    private static JsonArray ReqArray(JsonObject obj, string key) =>
        obj[key] as JsonArray ?? throw new DocumentFormatException($"Missing or invalid array '{key}'.");
}
