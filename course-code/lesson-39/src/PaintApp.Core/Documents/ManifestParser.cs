using System.Text.Json;
using System.Text.Json.Nodes;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Documents;

/// <summary>The cells (tile column, tile row) a "tiles" entry holds, in file order. Already checked: inside the canvas grid, no repeats.</summary>
internal sealed record TileCells(IReadOnlyList<(int Tx, int Ty)> Cells);

/// <summary>Where the pixels of one surface are: the entry, its hash, and (for the "tiles" encoding) which tiles it holds. <c>Tiles == null</c> means "raw" (one whole surface).</summary>
internal sealed record BlobRef(string Entry, string Sha256, TileCells? Tiles = null);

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
    private static readonly IDocumentMigration[] BuiltInMigrations = [new AddArtboardsMigration(), new TilesMigration()];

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
        List<ParsedNode> nodes = ParseNodes(ReqArray(root, "nodes"), 1, new CanvasSize(width, height), ids, ref count, warnings);

        Guid? active = null;
        if (root["activeNode"] is JsonValue a && a.TryGetValue(out string? activeText) && Guid.TryParse(activeText, out Guid activeId))
        {
            if (ids.Contains(activeId)) active = activeId;
            else warnings.Add("The active layer of the file does not exist; none is active.");
        }

        List<ArtboardRecord> artboards = ArtboardManifest.Parse(root, warnings);
        return new ParsedManifest(new CanvasSize(width, height), nodes, active, root["brush"] as JsonObject, artboards);
    }

    private static List<ParsedNode> ParseNodes(JsonArray array, int depth, CanvasSize size, HashSet<Guid> ids, ref int count, List<string> warnings)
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
                maskRef = ReadBlob(maskObj, size);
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
                Pixels = kind == NodeKind.Layer ? ReadBlob(ReqObj(obj, "pixels"), size) : null,
                MaskPixels = maskRef,
                MaskEnabled = maskEnabled,
            };

            if (kind == NodeKind.Group && obj["children"] is JsonArray kids)
                parsedNode.Children.AddRange(ParseNodes(kids, depth + 1, size, ids, ref count, warnings));

            result.Add(parsedNode);
        }

        return result;
    }

    /// <summary>
    /// A pixel reference. The "encoding" is REQUIRED (a version-2 file gets it from <see cref="TilesMigration"/>, so there is one rule for every file).
    /// "raw" = one entry with the whole surface.
    /// "tiles" = <c>tileSize</c> (must be 256), <c>tiles</c> = a list of [tx, ty] pairs. Every number is checked against the canvas BEFORE any memory is allocated.
    /// </summary>
    private static BlobRef ReadBlob(JsonObject obj, CanvasSize size)
    {
        string entry = Req<string>(obj, "entry");
        string sha = Req<string>(obj, "sha256");
        string encoding = Req<string>(obj, "encoding");
        if (encoding == "raw") return new BlobRef(entry, sha);
        if (encoding != "tiles") throw new DocumentFormatException($"Unknown pixel encoding '{encoding}'.");

        int tileSize = Req<int>(obj, "tileSize");
        if (tileSize != SparsePixels.TileSize) throw new DocumentFormatException($"The tile size {tileSize} is not supported (this version reads {SparsePixels.TileSize}).");

        JsonArray list = ReqArray(obj, "tiles");
        int columns = SparsePixels.Columns(size.Width);
        int rows = SparsePixels.Rows(size.Height);
        if (list.Count > (long)columns * rows) throw new DocumentFormatException($"'{entry}' lists {list.Count} tiles but the canvas has only {columns * rows}.");

        var seen = new HashSet<(int, int)>();
        var cells = new List<(int Tx, int Ty)>(list.Count);
        foreach (JsonNode? item in list)
        {
            if (item is not JsonArray pair || pair.Count != 2 || !TryInt(pair[0], out int tx) || !TryInt(pair[1], out int ty))
                throw new DocumentFormatException("A tile must be a pair of integers [tx, ty].");
            if (tx < 0 || tx >= columns || ty < 0 || ty >= rows) throw new DocumentFormatException($"Tile ({tx}, {ty}) lies outside the canvas.");
            if (!seen.Add((tx, ty))) throw new DocumentFormatException($"Tile ({tx}, {ty}) is listed twice.");
            cells.Add((tx, ty));
        }

        return new BlobRef(entry, sha, new TileCells(cells));
    }

    private static bool TryInt(JsonNode? node, out int value)
    {
        value = 0;
        return node is JsonValue v && v.TryGetValue(out value);
    }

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
