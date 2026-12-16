using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using PaintApp.Core.Brushes;

namespace PaintApp.Core.Presets;

/// <summary>The user's presets: save, replace, categorize, import/export (one JSON text), and a folder layout <c>category/name.brushpreset.json</c>.</summary>
public sealed partial class PresetLibrary
{
    public const string BundleFormat = "paintapp.brush-preset-bundle";
    public const string FileSuffix = ".brushpreset.json";
    public const string DefaultCategory = "General";

    private readonly List<BrushPreset> _items = [];

    public IReadOnlyList<BrushPreset> Presets => _items;

    public IReadOnlyList<string> Categories => [.. _items.Select(p => p.Category).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)];

    public IReadOnlyList<BrushPreset> InCategory(string category) =>
        [.. _items.Where(p => p.Category == category).OrderBy(p => p.Name, StringComparer.Ordinal)];

    /// <summary>Stores a copy of <paramref name="brush"/>; a preset with the same name in the same category is replaced.</summary>
    public BrushPreset Save(string name, string category, BrushSettings brush)
    {
        name = name.Trim();
        if (name.Length == 0) throw new ArgumentException("A preset needs a name", nameof(name));
        category = string.IsNullOrWhiteSpace(category) ? DefaultCategory : category.Trim();

        var preset = new BrushPreset(name, category, brush.Clone());
        Add(preset);
        return preset;
    }

    private void Add(BrushPreset preset)
    {
        int index = _items.FindIndex(p => p.Name == preset.Name && p.Category == preset.Category);
        if (index >= 0) _items[index] = preset;
        else _items.Add(preset);
    }

    public bool Remove(string name, string category) => _items.RemoveAll(p => p.Name == name && p.Category == category) > 0;

    /// <summary>Moves a preset to another category (replacing a same-named one there). False if the source does not exist.</summary>
    public bool Move(string name, string fromCategory, string toCategory)
    {
        int index = _items.FindIndex(p => p.Name == name && p.Category == fromCategory);
        if (index < 0) return false;

        BrushPreset moved = _items[index] with { Category = string.IsNullOrWhiteSpace(toCategory) ? DefaultCategory : toCategory.Trim() };
        _items.RemoveAt(index);
        Add(moved);
        return true;
    }

    // ---- import / export ----

    /// <summary>One preset: the preset file itself. Several: a bundle <c>{ format, version, presets: [...] }</c>.</summary>
    public static string ExportJson(IReadOnlyList<BrushPreset> presets)
    {
        if (presets.Count == 1) return PresetJson.Write(presets[0]);

        var bundle = new JsonObject
        {
            ["format"] = BundleFormat,
            ["version"] = PresetJson.Version,
            ["presets"] = new JsonArray([.. presets.Select(p => (JsonNode?)PresetJson.ToJson(p))]),
        };
        return bundle.ToJsonString(new JsonSerializerOptions { WriteIndented = true });
    }

    /// <summary>Adds the presets of a single file or a bundle (same name+category: replaced). Returns the warnings; throws <see cref="PresetFormatException"/> if nothing is readable.</summary>
    public IReadOnlyList<string> ImportJson(string json)
    {
        JsonNode? root;
        try { root = JsonNode.Parse(json); }
        catch (JsonException e) { throw new PresetFormatException($"not valid JSON: {e.Message}"); }
        if (root is not JsonObject obj) throw new PresetFormatException("the root must be a JSON object");

        var warnings = new List<string>();
        if (obj["format"]?.GetValue<string>() == BundleFormat)
        {
            if ((obj["version"]?.GetValue<int>() ?? 0) is < 1 or > PresetJson.Version) throw new PresetFormatException("unsupported bundle version");
            int n = 0;
            foreach (JsonNode? item in obj["presets"]?.AsArray() ?? [])
            {
                n++;
                try { Merge(PresetJson.FromJson(item!.AsObject()), warnings, $"presets[{n - 1}]"); }
                catch (Exception e) when (e is PresetFormatException or InvalidOperationException) { warnings.Add($"presets[{n - 1}]: skipped ({e.Message})"); }
            }
        }
        else Merge(PresetJson.FromJson(obj), warnings, "preset");

        return warnings;
    }

    private void Merge(PresetLoadResult result, List<string> warnings, string where)
    {
        Add(result.Preset with { Category = string.IsNullOrWhiteSpace(result.Preset.Category) ? DefaultCategory : result.Preset.Category });
        warnings.AddRange(result.Warnings.Select(w => $"{where} '{result.Preset.Name}': {w}"));
    }

    // ---- folder storage ----

    /// <summary>File-name-safe version of a user text: letters (any script), digits, space, '_' and '-' only; never empty, never a path.</summary>
    public static string SafeName(string text)
    {
        string cleaned = Unsafe().Replace(text.Trim(), "_").Trim('.', ' ');
        if (cleaned.Length > 64) cleaned = cleaned[..64];
        return cleaned.Length == 0 ? "_" : cleaned;
    }

    [GeneratedRegex(@"[^\p{L}\p{N} _\-]")]
    private static partial Regex Unsafe();

    /// <summary>Writes every preset to <c>directory/category/name.brushpreset.json</c> and returns the number of files.</summary>
    public int SaveTo(string directory)
    {
        string root = Path.GetFullPath(directory);
        var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (BrushPreset preset in _items.OrderBy(p => p.Category, StringComparer.Ordinal).ThenBy(p => p.Name, StringComparer.Ordinal))
        {
            string folder = Path.Combine(root, SafeName(preset.Category));
            Directory.CreateDirectory(folder);
            string path = Path.Combine(folder, SafeName(preset.Name) + FileSuffix);
            for (int i = 2; !used.Add(path); i++) path = Path.Combine(folder, $"{SafeName(preset.Name)} ({i}){FileSuffix}"); // "a/b" and "a_b" must not overwrite each other
            File.WriteAllText(path, PresetJson.Write(preset));
        }

        return _items.Count;
    }

    /// <summary>Loads every <c>*.brushpreset.json</c> below the directory. A broken file adds a warning and the rest still load.</summary>
    public IReadOnlyList<string> LoadFrom(string directory)
    {
        var warnings = new List<string>();
        if (!Directory.Exists(directory)) return warnings;

        foreach (string file in Directory.EnumerateFiles(directory, "*" + FileSuffix, SearchOption.AllDirectories).Order(StringComparer.Ordinal))
        {
            try { Merge(PresetJson.Read(File.ReadAllText(file)), warnings, Path.GetFileName(file)); }
            catch (Exception e) when (e is PresetFormatException or IOException or UnauthorizedAccessException or InvalidOperationException)
            {
                warnings.Add($"{Path.GetFileName(file)}: skipped ({e.Message})");
            }
        }

        return warnings;
    }
}
