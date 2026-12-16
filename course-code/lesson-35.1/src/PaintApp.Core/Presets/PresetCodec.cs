using System.Numerics;
using System.Reflection;
using System.Text.Json.Nodes;
using PaintApp.Core.Brushes.Patterns;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Core.Presets;

/// <summary>
/// Reflection codec (our design): writes every persisted public property of an object as JSON and reads it back into an existing object.
/// "Persisted" = a leaf value (number, bool, enum, string, Vector2/3/4, tip image, texture pattern, response curve) that has a setter (even private),
/// or a nested object whose own properties are persisted (filled in place, so classes with <c>private set</c> properties such as DynamicValue work).
/// Get-only leaf properties (Key, Order, SpacingInPixels) are "computed" and not stored. Anything else is reported by <see cref="Skipped"/>;
/// a test requires that list to be empty, so a new parameter with an unsupported property type fails the build instead of silently losing data.
/// </summary>
public static class PresetCodec
{
    public static bool IsLeaf(Type type)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        return type.IsPrimitive || type.IsEnum || type == typeof(string)
            || type == typeof(Vector2) || type == typeof(Vector3) || type == typeof(Vector4)
            || type == typeof(TipMask) || type == typeof(TexturePattern) || type == typeof(ResponseCurve);
    }

    private static bool IsPlain(Type type) => !(type == typeof(TipMask) || type == typeof(TexturePattern) || type == typeof(ResponseCurve)) && IsLeaf(type);

    private static IEnumerable<PropertyInfo> Candidates(Type type, IReadOnlySet<string>? skip) =>
        type.GetProperties(BindingFlags.Instance | BindingFlags.Public)
            .Where(p => p.CanRead && p.GetIndexParameters().Length == 0 && !(skip?.Contains(p.Name) ?? false));

    /// <summary>Properties that are stored, in declaration order.</summary>
    public static IReadOnlyList<PropertyInfo> Persisted(Type type, IReadOnlySet<string>? skip = null) =>
        [.. Candidates(type, skip).Where(p => IsPersisted(p))];

    /// <summary>Properties that are neither stored nor plain computed values: data that would be lost. Must be empty for every parameter group.</summary>
    public static IReadOnlyList<PropertyInfo> Skipped(Type type, IReadOnlySet<string>? skip = null) =>
        [.. Candidates(type, skip).Where(p => !IsPersisted(p) && !(IsLeaf(p.PropertyType) && p.SetMethod is null))];

    private static bool IsPersisted(PropertyInfo p)
    {
        if (IsLeaf(p.PropertyType)) return p.SetMethod is not null;
        if (p.PropertyType.IsValueType && p.SetMethod is null) return false;
        return Persisted(p.PropertyType).Count > 0;
    }

    public static JsonObject Write(object source, IReadOnlySet<string>? skip = null)
    {
        var json = new JsonObject();
        foreach (PropertyInfo p in Persisted(source.GetType(), skip))
        {
            object? value = p.GetValue(source);
            json[p.Name] = value is null ? null : IsLeaf(p.PropertyType) ? Encode(value) : Write(value);
        }

        return json;
    }

    /// <summary>Fills <paramref name="target"/> from the JSON. Missing properties keep their current value; a value that cannot be read adds a warning and is skipped.</summary>
    public static void Read(JsonObject json, object target, string path, List<string> warnings, IReadOnlySet<string>? skip = null)
    {
        // Plain values first, images/curves next, nested objects last: TextureBrush.Preset regenerates Pattern, so Pattern must be applied after it.
        foreach (PropertyInfo p in Persisted(target.GetType(), skip).OrderBy(Phase))
        {
            if (!json.TryGetPropertyValue(p.Name, out JsonNode? node)) continue;
            string where = $"{path}.{p.Name}";
            try
            {
                if (IsLeaf(p.PropertyType))
                {
                    p.SetValue(target, node is null ? null : Decode(p.PropertyType, node));
                }
                else if (node is JsonObject child)
                {
                    object? current = p.GetValue(target) ?? Activator.CreateInstance(p.PropertyType);
                    Read(child, current!, where, warnings);
                    if (p.PropertyType.IsValueType) p.SetValue(target, current);
                }
                else warnings.Add($"{where}: expected an object");
            }
            catch (Exception e) when (e is FormatException or InvalidCastException or ArgumentException or InvalidOperationException or OverflowException)
            {
                warnings.Add($"{where}: {e.Message}");
            }
        }
    }

    private static int Phase(PropertyInfo p) => IsPlain(p.PropertyType) ? 0 : IsLeaf(p.PropertyType) ? 1 : 2;

    private static JsonNode Encode(object value)
    {
        switch (value)
        {
            case Enum e: return JsonValue.Create(e.ToString())!;
            case Vector2 v: return new JsonArray(v.X, v.Y);
            case Vector3 v: return new JsonArray(v.X, v.Y, v.Z);
            case Vector4 v: return new JsonArray(v.X, v.Y, v.Z, v.W);
            case TipMask m: return Image(m.Width, m.Height, m.ToArray());
            case TexturePattern t: return Image(t.Width, t.Height, t.ToArray());
            case ResponseCurve c: return new JsonArray([.. c.Points.Select(pt => (JsonNode?)new JsonArray(pt.X, pt.Y))]);
            case bool b: return JsonValue.Create(b);
            case int i: return JsonValue.Create(i);
            case uint u: return JsonValue.Create(u);
            case long l: return JsonValue.Create(l);
            case float f: return JsonValue.Create(f);
            case double d: return JsonValue.Create(d);
            case string s: return JsonValue.Create(s);
            default: throw new NotSupportedException($"No JSON encoding for {value.GetType()}");
        }
    }

    private static JsonObject Image(int width, int height, byte[] data) =>
        new() { ["width"] = width, ["height"] = height, ["data"] = Convert.ToBase64String(data) };

    private static object Decode(Type type, JsonNode node)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        if (type.IsEnum)
        {
            string name = node.GetValue<string>();
            if (!Enum.TryParse(type, name, ignoreCase: false, out object? e) || !Enum.IsDefined(type, e!))
                throw new FormatException($"unknown value '{name}' of {type.Name}");
            return e!;
        }

        if (type == typeof(Vector2)) return new Vector2(Item(node, 0), Item(node, 1));
        if (type == typeof(Vector3)) return new Vector3(Item(node, 0), Item(node, 1), Item(node, 2));
        if (type == typeof(Vector4)) return new Vector4(Item(node, 0), Item(node, 1), Item(node, 2), Item(node, 3));
        if (type == typeof(TipMask)) { (int w, int h, byte[] d) = ReadImage(node); return new TipMask(w, h, d); }
        if (type == typeof(TexturePattern)) { (int w, int h, byte[] d) = ReadImage(node); return new TexturePattern(w, h, d); }
        if (type == typeof(ResponseCurve))
            return ResponseCurve.FromPoints(node.AsArray().Select(p => new Vector2(Item(p!, 0), Item(p!, 1))));

        return Convert.ChangeType(node.GetValue<object>() is System.Text.Json.JsonElement el ? FromElement(el, type) : node.GetValue<object>(),
            type, System.Globalization.CultureInfo.InvariantCulture);
    }

    private static object FromElement(System.Text.Json.JsonElement el, Type type) => el.ValueKind switch
    {
        System.Text.Json.JsonValueKind.True => true,
        System.Text.Json.JsonValueKind.False => false,
        System.Text.Json.JsonValueKind.String => el.GetString()!,
        System.Text.Json.JsonValueKind.Number => type == typeof(float) ? el.GetSingle() : type == typeof(double) ? el.GetDouble() : el.GetInt64(),
        _ => throw new FormatException($"unexpected {el.ValueKind}"),
    };

    private static float Item(JsonNode array, int index) => array.AsArray()[index]!.GetValue<float>();

    private static (int Width, int Height, byte[] Data) ReadImage(JsonNode node)
    {
        JsonObject o = node.AsObject();
        int w = o["width"]!.GetValue<int>(), h = o["height"]!.GetValue<int>();
        byte[] data = Convert.FromBase64String(o["data"]!.GetValue<string>());
        if (w <= 0 || h <= 0 || data.Length != w * h) throw new FormatException($"image {w}x{h} does not match {data.Length} bytes");
        return (w, h, data);
    }
}
