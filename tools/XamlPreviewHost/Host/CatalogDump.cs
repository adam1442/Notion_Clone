using System.Collections;
using System.ComponentModel;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using XamlPreviewHost.Util;

namespace XamlPreviewHost.Host;

/// <summary>
/// <c>XamlPreviewHost.exe --dump-catalog &lt;out.json&gt; [--assembly &lt;dll&gt;]...</c>
/// Reflects the installed WPF assemblies (and optional project / third-party assemblies) into the editor's XAML catalog
/// format (docs/XAML_CATALOG.md): every element, property, attached property, event, enum and markup extension that
/// really exists, so completion/validation never lags behind the framework. No window, no Application, no protocol.
/// WPF types use the catalog namespace id "presentation"; other assemblies use their <c>XmlnsDefinition</c> URI or
/// <c>clr-namespace:Ns;assembly=Name</c>. Exit codes: 0 ok, 1 failure, 2 usage.
/// </summary>
internal static class CatalogDump
{
    private const string Presentation = "presentation";
    private const BindingFlags Declared = BindingFlags.Public | BindingFlags.DeclaredOnly;

    public static int Run(string[] args)
    {
        string? outPath = null;
        var extra = new List<string>();
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i].Equals("--dump-catalog", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) outPath = args[++i];
            else if (args[i].Equals("--assembly", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) extra.Add(args[++i]);
        }
        if (string.IsNullOrWhiteSpace(outPath)) return 2;
        try
        {
            var wpf = new List<Assembly> { typeof(Window).Assembly, typeof(UIElement).Assembly, typeof(DependencyObject).Assembly };
            var user = new List<Assembly>();
            var passed = extra.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            var context = new CatalogLoadContext(passed);
            foreach (var p in passed.Skip(60)) Log.Write("catalog: skipped assembly " + p + ": over the limit of 60");
            foreach (var p in passed.Take(60))
            {
                try
                {
                    var asm = context.LoadFile(p);
                    if (!wpf.Contains(asm) && !user.Contains(asm)) user.Add(asm);
                }
                catch (Exception e)
                {
                    Log.Write("catalog: skipped assembly " + p + ": " + e.Message);
                }
            }
            string dir = System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(outPath!)) ?? ".";
            Directory.CreateDirectory(dir);
            File.WriteAllText(outPath!, Build(wpf, user), new UTF8Encoding(false));
            return 0;
        }
        catch (Exception e)
        {
            Log.Write("catalog dump failed: " + e);
            return 1;
        }
    }

    private static string Build(List<Assembly> wpf, List<Assembly> user)
    {
        var enums = new SortedDictionary<string, string[]>(StringComparer.Ordinal);
        var prefixes = new SortedDictionary<string, string>(StringComparer.Ordinal);
        var all = new List<(Type T, string Ns)>();
        foreach (var asm in wpf)
        {
            foreach (var t in Safe(asm))
            {
                if (!(t.Namespace ?? "").StartsWith("System.Windows", StringComparison.Ordinal) || IsInternalNs(t.Namespace!)) continue;
                if (t.IsEnum && t.IsPublic) enums[t.Name] = Enum.GetNames(t);
                else if (Relevant(t)) all.Add((t, Presentation));
            }
        }
        foreach (var asm in user)
        {
            var map = XmlnsMap(asm, prefixes);
            foreach (var t in Safe(asm))
            {
                try
                {
                    if (t.IsEnum && t.IsPublic && !enums.ContainsKey(t.Name)) enums[t.Name] = Enum.GetNames(t);
                    else if (Relevant(t)) all.Add((t, NsOf(t, asm, map)));
                }
                catch (Exception e)
                {
                    Log.Write("catalog: skipped type " + t.FullName + ": " + e.Message);
                }
            }
        }
        var included = new HashSet<Type>(all.Select(x => x.T));
        using var ms = new MemoryStream();
        using (var w = new Utf8JsonWriter(ms))
        {
            w.WriteStartObject();
            w.WriteString("name", "Reflection: WPF " + typeof(Window).Assembly.GetName().Version + " on " + System.Runtime.InteropServices.RuntimeInformation.FrameworkDescription);
            w.WritePropertyName("types");
            w.WriteStartArray();
            foreach (var (t, ns) in all)
            {
                // each type goes through its own buffer: a missing dependency must not leave half an object behind
                try
                {
                    using var one = new MemoryStream();
                    using (var tw = new Utf8JsonWriter(one)) WriteType(tw, t, ns, included, enums);
                    w.WriteRawValue(one.ToArray());
                }
                catch (Exception e)
                {
                    Log.Write("catalog: skipped type " + t.FullName + ": " + e.Message);
                }
            }
            w.WriteEndArray();
            w.WriteStartObject("xmlns");
            foreach (var kv in prefixes) w.WriteString(kv.Key, kv.Value);
            w.WriteEndObject();
            w.WriteStartObject("enums");
            foreach (var kv in enums)
            {
                w.WriteStartArray(kv.Key);
                foreach (var n in kv.Value) w.WriteStringValue(n);
                w.WriteEndArray();
            }
            w.WriteEndObject();
            w.WriteEndObject();
        }
        return Encoding.UTF8.GetString(ms.ToArray());
    }

    private static bool IsInternalNs(string ns) =>
        ns.Contains(".Internal", StringComparison.Ordinal) || ns.Contains(".Automation", StringComparison.Ordinal) || ns.Contains(".Interop", StringComparison.Ordinal)
        || ns.Contains(".Threading", StringComparison.Ordinal) || ns.Contains(".Forms", StringComparison.Ordinal) || ns.Contains(".Baml", StringComparison.Ordinal);

    private static bool Relevant(Type t)
    {
        if (!t.IsClass || !t.IsPublic || t.IsNested || t.IsGenericType) return false;
        if (t.IsAbstract && t.IsSealed) return false; // static class
        if (typeof(DependencyObject).IsAssignableFrom(t) || typeof(MarkupExtension).IsAssignableFrom(t) || typeof(FrameworkTemplate).IsAssignableFrom(t)) return true;
        if (typeof(SetterBase).IsAssignableFrom(t) || typeof(TriggerBase).IsAssignableFrom(t) || typeof(TriggerAction).IsAssignableFrom(t)) return true;
        if (t == typeof(Style) || t == typeof(ResourceDictionary)) return true;
        try
        {
            return t.GetCustomAttribute<ContentPropertyAttribute>(true) != null;
        }
        catch (Exception e)
        {
            Log.Write("catalog: skipped type " + t.FullName + ": " + e.Message);
            return false;
        }
    }

    private static IEnumerable<Type> Safe(Assembly asm)
    {
        try
        {
            return asm.GetTypes();
        }
        catch (ReflectionTypeLoadException e)
        {
            foreach (var why in e.LoaderExceptions.Select(x => x?.Message).Distinct())
                Log.Write("catalog: skipped types of " + asm.GetName().Name + ": " + why);
            return e.Types.Where(x => x != null).Select(x => x!).ToList();
        }
        catch (Exception e)
        {
            Log.Write("catalog: skipped assembly " + asm.GetName().Name + ": " + e.Message);
            return Array.Empty<Type>();
        }
    }

    private static Dictionary<string, string> XmlnsMap(Assembly asm, SortedDictionary<string, string> prefixes)
    {
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        try
        {
            foreach (var a in asm.GetCustomAttributes<XmlnsDefinitionAttribute>()) map[a.ClrNamespace] = a.XmlNamespace;
            foreach (var a in asm.GetCustomAttributes<XmlnsPrefixAttribute>()) prefixes[a.Prefix] = a.XmlNamespace;
        }
        catch (Exception e)
        {
            Log.Write("catalog: xmlns attributes of " + asm.GetName().Name + " unreadable: " + e.Message);
        }
        return map;
    }

    private static string NsOf(Type t, Assembly asm, Dictionary<string, string> map)
    {
        string clr = t.Namespace ?? "";
        return map.TryGetValue(clr, out var uri) ? uri : "clr-namespace:" + clr + ";assembly=" + asm.GetName().Name;
    }

    private static string NameOf(Type t)
    {
        bool ext = typeof(MarkupExtension).IsAssignableFrom(t);
        return ext && t.Name.Length > 9 && t.Name.EndsWith("Extension", StringComparison.Ordinal) ? t.Name.Substring(0, t.Name.Length - 9) : t.Name;
    }

    private static string KindOf(Type t)
    {
        if (typeof(MarkupExtension).IsAssignableFrom(t)) return "ext";
        if (typeof(System.Windows.Shapes.Shape).IsAssignableFrom(t)) return "shape";
        if (typeof(Panel).IsAssignableFrom(t)) return "panel";
        if (typeof(Brush).IsAssignableFrom(t)) return "brush";
        if (typeof(Transform).IsAssignableFrom(t)) return "transform";
        if (typeof(Timeline).IsAssignableFrom(t)) return "animation";
        if (typeof(FrameworkTemplate).IsAssignableFrom(t)) return "template";
        if (t == typeof(Style) || typeof(ResourceDictionary).IsAssignableFrom(t)) return "resource";
        if (typeof(Control).IsAssignableFrom(t)) return "control";
        if (typeof(FrameworkElement).IsAssignableFrom(t) || typeof(FrameworkContentElement).IsAssignableFrom(t)) return "element";
        return "other";
    }

    private static void WriteType(Utf8JsonWriter w, Type t, string ns, HashSet<Type> included, SortedDictionary<string, string[]> enums)
    {
        w.WriteStartObject();
        w.WriteString("name", NameOf(t));
        w.WriteString("ns", ns);
        for (var b = t.BaseType; b != null; b = b.BaseType)
        {
            if (!included.Contains(b)) continue;
            w.WriteString("base", NameOf(b));
            break;
        }
        w.WriteString("kind", KindOf(t));
        if (t.IsAbstract) w.WriteBoolean("isAbstract", true);
        if (typeof(MarkupExtension).IsAssignableFrom(t)) w.WriteBoolean("isMarkupExtension", true);
        string? cp = null;
        try
        {
            cp = t.GetCustomAttribute<ContentPropertyAttribute>(true)?.Name;
        }
        catch
        {
            // attribute type could not be loaded: no content property
        }
        if (!string.IsNullOrEmpty(cp))
        {
            w.WriteString("contentProperty", cp);
            w.WriteString("contentKind", ContentKind(t, cp));
        }

        var props = CollectProps(t, enums);
        if (props.Count > 0)
        {
            w.WriteStartObject("props");
            foreach (var kv in props)
            {
                w.WriteStartObject(kv.Key);
                w.WriteString("type", kv.Value.Type);
                if (kv.Value.Attached) w.WriteBoolean("attached", true);
                if (kv.Value.Enum != null) w.WriteString("enum", kv.Value.Enum);
                if (kv.Value.Target != null) w.WriteString("target", kv.Value.Target);
                if (kv.Value.IsDP) w.WriteBoolean("isDP", true);
                if (kv.Value.ReadOnlyDP) w.WriteBoolean("readOnlyDP", true);
                if (kv.Value.Obsolete) w.WriteBoolean("obsolete", true);
                if (kv.Value.Children != null || kv.Value.Types != null || kv.Value.WhenAttribute != null)
                {
                    // W2: mirrors [AttachedPropertyBrowsableForChildren / ForType / WhenAttributePresent] on the getter (schema: AttachedFor)
                    w.WriteStartObject("attachedFor");
                    if (kv.Value.Children != null)
                    {
                        w.WriteStartArray("children");
                        foreach (var c in kv.Value.Children) w.WriteStringValue(c);
                        w.WriteEndArray();
                        if (kv.Value.Descendants) w.WriteBoolean("descendants", true);
                    }
                    if (kv.Value.Types != null)
                    {
                        w.WriteStartArray("types");
                        foreach (var c in kv.Value.Types) w.WriteStringValue(c);
                        w.WriteEndArray();
                    }
                    if (kv.Value.WhenAttribute != null) w.WriteString("whenAttribute", kv.Value.WhenAttribute);
                    w.WriteEndObject();
                }
                w.WriteEndObject();
            }
            w.WriteEndObject();
        }

        var events = new SortedDictionary<string, string>(StringComparer.Ordinal);
        try
        {
            foreach (var e in t.GetEvents(Declared | BindingFlags.Instance)) events[e.Name] = ArgsOf(e.EventHandlerType);
        }
        catch (Exception ex)
        {
            Log.Write("catalog: events of " + t.FullName + ": " + ex.Message);
        }
        if (events.Count > 0)
        {
            w.WriteStartObject("events");
            foreach (var kv in events)
            {
                w.WriteStartObject(kv.Key);
                w.WriteString("args", kv.Value);
                w.WriteEndObject();
            }
            w.WriteEndObject();
        }
        w.WriteEndObject();
    }

    private static string ContentKind(Type t, string prop)
    {
        try
        {
            var p = t.GetProperty(prop);
            if (p == null) return "single";
            if (p.PropertyType == typeof(string)) return "text";
            return IsCollection(p.PropertyType) ? "multiple" : "single";
        }
        catch
        {
            return "single";
        }
    }

    private static string ArgsOf(Type? handler)
    {
        var ps = handler?.GetMethod("Invoke")?.GetParameters();
        if (ps == null || ps.Length < 2) return "EventArgs";
        return Strip(ps[1].ParameterType);
    }

    private static string Strip(Type t)
    {
        int i = t.Name.IndexOf('`');
        return i < 0 ? t.Name : t.Name.Substring(0, i);
    }

    private static bool IsCollection(Type pt) =>
        pt != typeof(string) && !pt.IsValueType && (typeof(IList).IsAssignableFrom(pt) || typeof(IDictionary).IsAssignableFrom(pt));

    private static bool Hidden(PropertyInfo p)
    {
        if (p.Name is "Dispatcher" or "DependencyObjectType" or "IsSealed") return true;
        try
        {
            var eb = p.GetCustomAttribute<EditorBrowsableAttribute>();
            return eb != null && eb.State == EditorBrowsableState.Never;
        }
        catch
        {
            return false;
        }
    }

    private sealed record PropInfoDto(string Type, bool Attached, string? Enum)
    {
        public string? Target { get; init; }
        public bool IsDP { get; init; }
        public bool ReadOnlyDP { get; init; }
        public bool Obsolete { get; init; }
        public string[]? Children { get; init; }
        public bool Descendants { get; init; }
        public string[]? Types { get; init; }
        public string? WhenAttribute { get; init; }
    }

    private static bool IsObsolete(MemberInfo m)
    {
        try { return m.GetCustomAttributesData().Any(a => a.AttributeType == typeof(ObsoleteAttribute)); }
        catch { return false; }
    }

    private static bool HiddenMethod(MethodInfo m)
    {
        try
        {
            return m.GetCustomAttributesData().Any(a => a.AttributeType == typeof(EditorBrowsableAttribute)
                && a.ConstructorArguments.Count == 1 && Convert.ToInt32(a.ConstructorArguments[0].Value) == (int)EditorBrowsableState.Never);
        }
        catch { return false; }
    }

    /// <summary>Applicability of an attached property, read from the attributes of its GETTER (CustomAttributeData: nothing is instantiated).</summary>
    private static PropInfoDto AttachedInfo(Type owner, string n, Type vt, MethodInfo? getter, SortedDictionary<string, string[]> enums)
    {
        string[]? children = null, types = null;
        string? when = null, target = null;
        bool descendants = false;
        try
        {
            if (getter != null)
            {
                target = Strip(getter.GetParameters()[0].ParameterType);
                foreach (var a in getter.GetCustomAttributesData())
                {
                    string an = a.AttributeType.Name;
                    if (an == "AttachedPropertyBrowsableForChildrenAttribute")
                    {
                        children = new[] { owner.Name };
                        descendants = a.NamedArguments.Any(x => x.MemberName == "IncludeDescendants" && x.TypedValue.Value is true);
                    }
                    else if (an == "AttachedPropertyBrowsableForTypeAttribute" && a.ConstructorArguments.Count == 1 && a.ConstructorArguments[0].Value is Type tt)
                        types = (types ?? Array.Empty<string>()).Append(Strip(tt)).ToArray();
                    else if (an == "AttachedPropertyBrowsableWhenAttributePresentAttribute" && a.ConstructorArguments.Count == 1 && a.ConstructorArguments[0].Value is Type at)
                        when = Strip(at);
                }
            }
        }
        catch (Exception ex)
        {
            Log.Write("catalog: attached applicability of " + owner.FullName + "." + n + ": " + ex.Message);
        }
        return new PropInfoDto(TypeName(vt, enums), true, vt.IsEnum ? vt.Name : null)
        {
            Target = target, IsDP = true, Children = children, Descendants = descendants, Types = types, WhenAttribute = when,
            Obsolete = getter != null && IsObsolete(getter),
        };
    }

    private static SortedDictionary<string, PropInfoDto> CollectProps(Type t, SortedDictionary<string, string[]> enums)
    {
        var props = new SortedDictionary<string, PropInfoDto>(StringComparer.Ordinal);
        try
        {
            foreach (var p in t.GetProperties(Declared | BindingFlags.Instance))
            {
                if (p.GetIndexParameters().Length > 0 || Hidden(p)) continue;
                var pt = p.PropertyType;
                bool settable = p.SetMethod != null && p.SetMethod.IsPublic;
                var dpField = t.GetField(p.Name + "Property", Declared | BindingFlags.Static);
                bool isDp = dpField != null && dpField.FieldType == typeof(DependencyProperty);
                bool roDp = false;
                if (isDp && !settable)
                {
                    try { roDp = ((DependencyProperty?)dpField!.GetValue(null))?.ReadOnly == true; } catch { roDp = false; }
                }
                // W2: read-only dependency properties (IsMouseOver, IsPressed, HasItems …) are kept: triggers need them
                if (!settable && !IsCollection(pt) && !roDp) continue;
                props[p.Name] = new PropInfoDto(TypeName(pt, enums), false, pt.IsEnum ? pt.Name : null) { IsDP = isDp, ReadOnlyDP = roDp, Obsolete = IsObsolete(p) };
            }
            var methods = t.GetMethods(Declared | BindingFlags.Static);
            foreach (var f in t.GetFields(Declared | BindingFlags.Static))
            {
                if (f.FieldType != typeof(DependencyProperty) || f.Name.Length <= 8 || !f.Name.EndsWith("Property", StringComparison.Ordinal)) continue;
                string n = f.Name.Substring(0, f.Name.Length - 8);
                if (props.ContainsKey(n)) continue;
                var getter = methods.FirstOrDefault(m => m.Name == "Get" + n && m.GetParameters().Length == 1);
                Type? vt = getter?.ReturnType
                    ?? methods.FirstOrDefault(m => m.Name == "Set" + n && m.GetParameters().Length == 2)?.GetParameters()[1].ParameterType;
                if (vt == null) continue;
                if (getter != null && HiddenMethod(getter)) continue; // [EditorBrowsable(Never)] getter
                props[n] = AttachedInfo(t, n, vt, getter, enums);
            }
        }
        catch (Exception ex)
        {
            Log.Write("catalog: properties of " + t.FullName + ": " + ex.Message);
        }
        return props;
    }

    private static string TypeName(Type pt, SortedDictionary<string, string[]> enums)
    {
        var u = Nullable.GetUnderlyingType(pt);
        if (u != null) return TypeName(u, enums) + "?";
        if (pt.IsEnum)
        {
            if (pt.IsPublic && !enums.ContainsKey(pt.Name)) enums[pt.Name] = Enum.GetNames(pt);
            return pt.Name;
        }
        if (pt == typeof(bool)) return "bool";
        if (pt == typeof(double)) return "double";
        if (pt == typeof(int)) return "int";
        if (pt == typeof(string)) return "string";
        if (pt == typeof(object)) return "object";
        if (!pt.IsValueType)
        {
            var el = ElementOf(pt);
            if (el != null) return TypeName(el, enums) + "[]";
        }
        return Strip(pt);
    }

    private static Type? ElementOf(Type pt)
    {
        if (pt == typeof(string)) return null;
        if (pt.IsArray) return pt.GetElementType();
        foreach (var i in pt.GetInterfaces().Append(pt))
            if (i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IEnumerable<>)) return i.GetGenericArguments()[0];
        return typeof(IList).IsAssignableFrom(pt) ? typeof(object) : null;
    }
}
