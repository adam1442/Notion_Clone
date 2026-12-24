using System.Reflection;
using System.Runtime.Loader;
using XamlPreviewHost.Util;

namespace XamlPreviewHost.Host;

/// <summary>
/// Load context of <c>--dump-catalog</c>: framework assemblies come from the runtime, everything else from the folders of
/// the passed DLLs. Files are read into memory, so the project's build output is never locked.
/// </summary>
internal sealed class CatalogLoadContext : AssemblyLoadContext
{
    private readonly string[] folders;
    private readonly Dictionary<string, Assembly?> cache = new(StringComparer.OrdinalIgnoreCase);

    public CatalogLoadContext(IEnumerable<string> assemblyPaths) : base("catalog")
    {
        folders = assemblyPaths.Select(p => System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(p))!)
            .Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    }

    /// <summary>Loads a passed DLL (or returns the copy already loaded under the same name).</summary>
    public Assembly LoadFile(string path)
    {
        var name = AssemblyName.GetAssemblyName(path);
        return TryFramework(name) ?? Cached(name.Name!, path);
    }

    protected override Assembly? Load(AssemblyName name)
    {
        if (name.Name == null || TryFramework(name) != null) return null; // null = the default context provides it
        if (cache.TryGetValue(name.Name, out var hit)) return hit;
        foreach (var folder in folders)
        {
            string file = System.IO.Path.Combine(folder, name.Name + ".dll");
            if (!File.Exists(file)) continue;
            try { return Cached(name.Name, file); }
            catch (Exception e) { Log.Write("catalog: skipped dependency " + file + ": " + e.Message); }
        }
        Log.Write("catalog: skipped dependency " + name.Name + ": not found in the passed folders");
        cache[name.Name] = null;
        return null;
    }

    private static Assembly? TryFramework(AssemblyName name)
    {
        try { return Default.LoadFromAssemblyName(name); }
        catch { return null; }
    }

    private Assembly Cached(string simpleName, string file)
    {
        if (cache.TryGetValue(simpleName, out var hit) && hit != null) return hit;
        using var image = new MemoryStream(File.ReadAllBytes(file));
        var asm = LoadFromStream(image);
        cache[simpleName] = asm;
        return asm;
    }
}
