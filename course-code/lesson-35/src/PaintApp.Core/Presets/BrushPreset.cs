using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Presets;

/// <summary>A named brush in a category. The brush is a private copy; use <see cref="BrushSettings.Clone"/> before editing it.</summary>
public sealed record BrushPreset(string Name, string Category, BrushSettings Brush);

public sealed record PresetLoadResult(BrushPreset Preset, IReadOnlyList<string> Warnings);

/// <summary>The file is not a preset we can read at all (not JSON, wrong format name, or a newer version).</summary>
public sealed class PresetFormatException(string message) : Exception(message);

/// <summary>Finds the class for a group key (<c>"TipShape"</c>, <c>"WetEdges"</c>...). Scans the Core assembly once; other assemblies call <see cref="Register"/>.</summary>
public static class ParameterRegistry
{
    private static readonly Lock Gate = new();
    private static readonly Dictionary<string, Type> Types = Scan();

    private static Dictionary<string, Type> Scan() =>
        typeof(IBrushParameter).Assembly.GetTypes().Where(IsParameter).ToDictionary(t => t.Name, StringComparer.Ordinal);

    private static bool IsParameter(Type t) =>
        t is { IsAbstract: false, IsPublic: true } && typeof(IBrushParameter).IsAssignableFrom(t) && t.GetConstructor(Type.EmptyTypes) is not null;

    public static void Register(Type type)
    {
        if (type.IsAbstract || !typeof(IBrushParameter).IsAssignableFrom(type) || type.GetConstructor(Type.EmptyTypes) is null)
            throw new ArgumentException($"{type} is not a concrete IBrushParameter with a public parameterless constructor");
        lock (Gate) Types[type.Name] = type;
    }

    public static Type? Find(string key)
    {
        lock (Gate) return Types.GetValueOrDefault(key);
    }

    public static IReadOnlyList<Type> All()
    {
        lock (Gate) return [.. Types.Values.OrderBy(t => t.Name, StringComparer.Ordinal)];
    }
}

/// <summary>
/// Preset file format "paintapp.brush-preset" version 1 (our design). Layout:
/// <c>{ format, version, name, category, brush: {...}, parameters: { Key: { Enabled, ... } } }</c>.
/// Rules: writing is deterministic; reading ignores unknown properties, skips unknown groups with a warning, and keeps defaults for missing values;
/// a higher <c>version</c> is refused instead of guessed.
/// </summary>
public static class PresetJson
{
    public const string FormatName = "paintapp.brush-preset";
    public const int Version = 1;

    private static readonly IReadOnlySet<string> SkipBrush = new HashSet<string> { nameof(BrushSettings.Parameters) };

    private static readonly JsonSerializerOptions Pretty = new() { WriteIndented = true };

    public static JsonObject ToJson(BrushPreset preset)
    {
        var parameters = new JsonObject();
        foreach (IBrushParameter group in preset.Brush.Parameters.Items.OrderBy(g => g.Key, StringComparer.Ordinal))
            parameters[group.Key] = PresetCodec.Write(group);

        return new JsonObject
        {
            ["format"] = FormatName,
            ["version"] = Version,
            ["name"] = preset.Name,
            ["category"] = preset.Category,
            ["brush"] = PresetCodec.Write(preset.Brush, SkipBrush),
            ["parameters"] = parameters,
        };
    }

    public static string Write(BrushPreset preset) => ToJson(preset).ToJsonString(Pretty);

    public static PresetLoadResult Read(string json)
    {
        JsonNode? root;
        try { root = JsonNode.Parse(json); }
        catch (JsonException e) { throw new PresetFormatException($"not valid JSON: {e.Message}"); }

        return FromJson(root as JsonObject ?? throw new PresetFormatException("the root must be a JSON object"));
    }

    public static PresetLoadResult FromJson(JsonObject root)
    {
        if (root["format"]?.GetValue<string>() != FormatName) throw new PresetFormatException($"format must be '{FormatName}'");
        int version = root["version"]?.GetValue<int>() ?? 0;
        if (version < 1 || version > Version) throw new PresetFormatException($"unsupported version {version} (this build reads 1..{Version})");

        var warnings = new List<string>();
        string name = root["name"]?.GetValue<string>() ?? throw new PresetFormatException("missing name");
        string category = root["category"]?.GetValue<string>() ?? "General";

        var brush = new BrushSettings();
        if (root["brush"] is JsonObject b) PresetCodec.Read(b, brush, "brush", warnings, SkipBrush);

        if (root["parameters"] is JsonObject groups)
        {
            foreach ((string key, JsonNode? node) in groups)
            {
                Type? type = ParameterRegistry.Find(key);
                if (type is null) { warnings.Add($"parameters.{key}: unknown group, ignored"); continue; }
                if (node is not JsonObject values) { warnings.Add($"parameters.{key}: expected an object"); continue; }

                var group = (IBrushParameter)Activator.CreateInstance(type)!;
                PresetCodec.Read(values, group, $"parameters.{key}", warnings);
                brush.Parameters.Set(group);
            }
        }

        return new PresetLoadResult(new BrushPreset(name, category, brush), warnings);
    }
}
