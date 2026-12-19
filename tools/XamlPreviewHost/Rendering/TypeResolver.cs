using System.Reflection;
using System.Windows;
using System.Windows.Markup;

namespace XamlPreviewHost.Rendering;

/// <summary>
/// Resolves (xmlns URI, local name) to CLR types without loading XAML: WPF's own xmlns definitions plus, when the
/// editor allowed it, the XmlnsDefinition attributes / namespaces of explicitly loaded project assemblies.
/// "Unknown namespace" is decided here so the preprocessor can replace unresolvable custom elements by placeholders.
/// </summary>
internal sealed class TypeResolver
{
    public const string PresentationNs = "http://schemas.microsoft.com/winfx/2006/xaml/presentation";
    public const string XamlNs = "http://schemas.microsoft.com/winfx/2006/xaml";
    public const string McNs = "http://schemas.openxmlformats.org/markup-compatibility/2006";
    public const string BlendNs = "http://schemas.microsoft.com/expression/blend/2008";

    private static readonly string[] FallbackWpfNamespaces =
    {
        "System.Windows", "System.Windows.Controls", "System.Windows.Controls.Primitives", "System.Windows.Data",
        "System.Windows.Documents", "System.Windows.Documents.DocumentStructures", "System.Windows.Shapes",
        "System.Windows.Media", "System.Windows.Media.Imaging", "System.Windows.Media.Animation",
        "System.Windows.Media.Effects", "System.Windows.Media.Media3D", "System.Windows.Navigation",
        "System.Windows.Input", "System.Windows.Ink", "System.Windows.Markup", "System.Windows.Controls.Ribbon",
    };

    private readonly Dictionary<string, List<(string Ns, Assembly Asm)>> defs = new(StringComparer.Ordinal);
    private readonly List<Assembly> custom = new();
    private readonly Dictionary<string, Type?> cache = new(StringComparer.Ordinal);
    private readonly Dictionary<Assembly, HashSet<string>> nsCache = new();
    private readonly Dictionary<string, bool> knownCache = new(StringComparer.Ordinal);

    public TypeResolver()
    {
        var wpf = new[] { typeof(System.Windows.Controls.Button).Assembly, typeof(UIElement).Assembly, typeof(DependencyObject).Assembly };
        foreach (var a in wpf)
        {
            ReadXmlnsDefinitions(a);
            foreach (var ns in FallbackWpfNamespaces) AddDef(PresentationNs, ns, a);
        }
    }

    public IReadOnlyList<Assembly> CustomAssemblies => custom;

    public void AddAssembly(Assembly asm)
    {
        if (custom.Contains(asm)) return;
        custom.Add(asm);
        ReadXmlnsDefinitions(asm);
        cache.Clear();
        knownCache.Clear();
    }

    private void AddDef(string uri, string ns, Assembly asm)
    {
        if (!defs.TryGetValue(uri, out var list)) defs[uri] = list = new List<(string, Assembly)>();
        list.Add((ns, asm));
    }

    private void ReadXmlnsDefinitions(Assembly asm)
    {
        try
        {
            foreach (var attr in asm.GetCustomAttributes<XmlnsDefinitionAttribute>())
                if (!string.IsNullOrEmpty(attr.XmlNamespace) && !string.IsNullOrEmpty(attr.ClrNamespace))
                    AddDef(attr.XmlNamespace, attr.ClrNamespace, asm);
        }
        catch
        {
            // assembly with unresolved dependencies: namespaces are still found through clr-namespace: URIs
        }
    }

    public static bool ParseClr(string uri, out string ns, out string? assembly)
    {
        ns = "";
        assembly = null;
        const string prefix = "clr-namespace:";
        if (!uri.StartsWith(prefix, StringComparison.Ordinal)) return false;
        foreach (var part in uri.Substring(prefix.Length).Split(';'))
        {
            string p = part.Trim();
            if (p.StartsWith("assembly=", StringComparison.OrdinalIgnoreCase)) assembly = p.Substring(9).Trim();
            else if (ns.Length == 0) ns = p;
        }
        return true;
    }

    public Type? Resolve(string uri, string local)
    {
        string key = uri + "|" + local;
        if (cache.TryGetValue(key, out var hit)) return hit;
        Type? t = null;
        try
        {
            if (defs.TryGetValue(uri, out var list))
            {
                foreach (var (ns, asm) in list)
                {
                    t = asm.GetType(ns + "." + local, false);
                    if (t != null) break;
                }
            }
            else if (ParseClr(uri, out var clrNs, out var asmName))
            {
                foreach (var asm in AssembliesFor(asmName))
                {
                    t = asm.GetType(clrNs + "." + local, false);
                    if (t != null) break;
                }
            }
        }
        catch
        {
            t = null;
        }
        cache[key] = t;
        return t;
    }

    public bool IsKnownNamespace(string? uri)
    {
        if (string.IsNullOrEmpty(uri)) return false;
        if (uri == PresentationNs || uri == XamlNs || uri == McNs || uri == BlendNs) return true;
        if (uri == "http://www.w3.org/XML/1998/namespace") return true;
        if (defs.ContainsKey(uri)) return true;
        if (knownCache.TryGetValue(uri, out var known)) return known;
        bool result = false;
        if (ParseClr(uri, out var ns, out var asmName) && ns.Length > 0)
        {
            foreach (var asm in AssembliesFor(asmName))
            {
                if (NamespacesOf(asm).Contains(ns))
                {
                    result = true;
                    break;
                }
            }
        }
        knownCache[uri] = result;
        return result;
    }

    /// <summary>Name of the loaded custom assembly that contains the CLR namespace (for "local" prefixes without assembly=).</summary>
    public string? FindAssemblyForClrNamespace(string clrNs)
    {
        foreach (var asm in custom)
            if (NamespacesOf(asm).Contains(clrNs)) return asm.GetName().Name;
        return null;
    }

    private IEnumerable<Assembly> AssembliesFor(string? asmName)
    {
        if (asmName == null || asmName.Length == 0)
        {
            foreach (var a in custom) yield return a;
            yield break;
        }

        if (asmName.Equals("mscorlib", StringComparison.OrdinalIgnoreCase)
            || asmName.Equals("System.Runtime", StringComparison.OrdinalIgnoreCase)
            || asmName.Equals("netstandard", StringComparison.OrdinalIgnoreCase)
            || asmName.Equals("System.Private.CoreLib", StringComparison.OrdinalIgnoreCase))
            yield return typeof(object).Assembly;

        foreach (var a in custom)
            if (string.Equals(a.GetName().Name, asmName, StringComparison.OrdinalIgnoreCase)) yield return a;

        Assembly? found = null;
        foreach (var a in AppDomain.CurrentDomain.GetAssemblies())
        {
            if (string.Equals(a.GetName().Name, asmName, StringComparison.OrdinalIgnoreCase))
            {
                found = a;
                break;
            }
        }
        if (found == null)
        {
            try { found = Assembly.Load(new AssemblyName(asmName)); }
            catch { found = null; }
        }
        if (found != null) yield return found;
    }

    private HashSet<string> NamespacesOf(Assembly asm)
    {
        if (nsCache.TryGetValue(asm, out var set)) return set;
        set = new HashSet<string>(StringComparer.Ordinal);
        Type?[] types;
        try { types = asm.GetTypes(); }
        catch (ReflectionTypeLoadException e) { types = e.Types; }
        catch { types = Array.Empty<Type?>(); }
        foreach (var t in types)
            if (t?.Namespace != null) set.Add(t.Namespace);
        nsCache[asm] = set;
        return set;
    }
}
