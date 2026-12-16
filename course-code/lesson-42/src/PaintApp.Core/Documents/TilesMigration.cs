using System.Text.Json.Nodes;

namespace PaintApp.Core.Documents;

/// <summary>
/// Version 2 → 3 (lesson 36c). A version-2 file has only whole-surface entries, which is exactly the "raw" encoding of version 3,
/// but it does not SAY so. The upgrade writes <c>"encoding": "raw"</c> into every pixel reference that has none, so the parser has one rule for every file.
/// It never touches a reference that already has an encoding (the migration is safe to run twice), and it never invents tiles.
/// </summary>
public sealed class TilesMigration : IDocumentMigration
{
    public int FromVersion => 2;

    public void Apply(JsonObject manifest)
    {
        ArgumentNullException.ThrowIfNull(manifest);
        if (manifest["nodes"] is JsonArray nodes) Visit(nodes, 1);
    }

    private static void Visit(JsonArray nodes, int depth)
    {
        if (depth > DocumentFormat.MaxDepth) return;   // too deep: the parser will reject the file with a clear message
        foreach (JsonNode? item in nodes)
        {
            if (item is not JsonObject node) continue;
            Mark(node["pixels"] as JsonObject);
            Mark((node["mask"] as JsonObject));
            if (node["children"] is JsonArray kids) Visit(kids, depth + 1);
        }
    }

    private static void Mark(JsonObject? reference)
    {
        if (reference is not null && !reference.ContainsKey("encoding")) reference["encoding"] = "raw";
    }
}
