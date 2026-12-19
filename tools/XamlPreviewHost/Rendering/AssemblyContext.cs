using System.Diagnostics;
using System.Reflection;
using XamlPreviewHost.Protocol;
using XamlPreviewHost.Util;

namespace XamlPreviewHost.Rendering;

/// <summary>
/// PHASE 2 (experimental): loads the project's built assemblies so xmlns:local="clr-namespace:..." types and third-party
/// controls resolve. Loading assemblies executes project code (static constructors, design-time view models), therefore:
///  * it is refused unless the request says trusted:true AND loadAssemblies:true
///  * only files under projectDir (or the explicitly given assemblyDirs) are accepted - never anything else
///  * assemblies are loaded from a SHADOW COPY in the temp dir, so the project's bin\ folder is never locked and
///    "dotnet build" keeps working while the host runs
///  * a loaded assembly can never be unloaded: if its file changes the host asks the editor to restart it.
/// </summary>
internal sealed class AssemblyContext
{
    private const int MaxFiles = 400;
    private const long MaxBytes = 300L * 1024 * 1024;
    private const string ShadowPrefix = "kk-xp-asm-";

    private readonly Dictionary<string, string> shadowByName = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, (long Ticks, long Length)> loaded = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, string> copiedDirs = new(StringComparer.OrdinalIgnoreCase);
    private string? shadowRoot;
    private bool hooked;
    private int copiedFiles;
    private long copiedBytes;

    public bool RestartNeeded { get; private set; }
    public int LoadedCount => loaded.Count;

    public void Ensure(Request req, TypeResolver tr, List<string> warnings)
    {
        var roots = new List<string>();
        AddRoot(roots, req.ProjectDir);
        if (req.AssemblyDirs != null)
            foreach (var d in req.AssemblyDirs) AddRoot(roots, d);
        if (roots.Count == 0)
        {
            warnings.Add("Assemblies not loaded: no projectDir / assemblyDirs given.");
            return;
        }
        if (req.AssemblyPaths == null || req.AssemblyPaths.Count == 0) return;

        int count = 0;
        foreach (var p in req.AssemblyPaths)
        {
            if (++count > 64)
            {
                warnings.Add("Only the first 64 assembly paths are used.");
                break;
            }
            string full;
            try { full = Path.GetFullPath(p); }
            catch
            {
                warnings.Add("Invalid assembly path '" + p + "'.");
                continue;
            }
            if (!IsUnder(full, roots))
            {
                warnings.Add("Refused to load '" + full + "': it is outside the project directories.");
                continue;
            }
            if (!File.Exists(full))
            {
                warnings.Add("Assembly not found: " + full);
                continue;
            }

            var fi = new FileInfo(full);
            if (loaded.TryGetValue(full, out var prev))
            {
                if (prev.Ticks != fi.LastWriteTimeUtc.Ticks || prev.Length != fi.Length)
                {
                    RestartNeeded = true;
                    warnings.Add(Path.GetFileName(full) + " changed after it was loaded; the preview host must be restarted to see the new build.");
                }
                continue;
            }

            try
            {
                Hook();
                string shadowFile = ShadowCopy(fi);
                var asm = Assembly.LoadFrom(shadowFile);
                tr.AddAssembly(asm);
                loaded[full] = (fi.LastWriteTimeUtc.Ticks, fi.Length);
            }
            catch (Exception e)
            {
                warnings.Add("Could not load " + Path.GetFileName(full) + ": " + e.Message);
            }
        }
    }

    private static void AddRoot(List<string> roots, string? dir)
    {
        if (string.IsNullOrWhiteSpace(dir)) return;
        try
        {
            string full = Path.GetFullPath(dir);
            if (!full.EndsWith(Path.DirectorySeparatorChar)) full += Path.DirectorySeparatorChar;
            roots.Add(full);
        }
        catch { /* ignore bad entries */ }
    }

    private static bool IsUnder(string full, List<string> roots)
    {
        foreach (var r in roots)
            if (full.StartsWith(r, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    private void Hook()
    {
        if (hooked) return;
        hooked = true;
        AppDomain.CurrentDomain.AssemblyResolve += OnResolve;
    }

    private Assembly? OnResolve(object? sender, ResolveEventArgs e)
    {
        string? name = new AssemblyName(e.Name).Name;
        if (name != null && shadowByName.TryGetValue(name, out var path))
        {
            try { return Assembly.LoadFrom(path); }
            catch { /* fall through */ }
        }
        return null; // only shadow copies of allowed directories are ever resolved
    }

    private string ShadowCopy(FileInfo main)
    {
        if (shadowRoot == null)
        {
            string tempBase = Path.GetTempPath();
            Sweep(tempBase);
            shadowRoot = Path.Combine(tempBase, ShadowPrefix + Environment.ProcessId);
            Directory.CreateDirectory(shadowRoot);
        }

        string srcDir = main.DirectoryName ?? ".";
        if (!copiedDirs.TryGetValue(srcDir, out var dst))
        {
            dst = Path.Combine(shadowRoot, "d" + copiedDirs.Count);
            Directory.CreateDirectory(dst);
            copiedDirs[srcDir] = dst;
            foreach (var f in Directory.EnumerateFiles(srcDir, "*.dll"))
            {
                var fi = new FileInfo(f);
                if (copiedFiles >= MaxFiles || copiedBytes + fi.Length > MaxBytes) break;
                string target = Path.Combine(dst, fi.Name);
                try
                {
                    File.Copy(f, target, true);
                    copiedFiles++;
                    copiedBytes += fi.Length;
                    string simple = Path.GetFileNameWithoutExtension(fi.Name);
                    if (!shadowByName.ContainsKey(simple)) shadowByName[simple] = target;
                }
                catch (Exception e)
                {
                    Log.Write("shadow copy failed for " + f + ": " + e.Message);
                }
            }
        }

        string mainTarget = Path.Combine(dst, main.Name);
        if (!File.Exists(mainTarget)) File.Copy(main.FullName, mainTarget, true);
        string mainSimple = Path.GetFileNameWithoutExtension(main.Name);
        shadowByName[mainSimple] = mainTarget;
        return mainTarget;
    }

    /// <summary>Deletes shadow folders left behind by host processes that no longer exist (loaded DLLs are locked until exit).</summary>
    private static void Sweep(string tempBase)
    {
        try
        {
            foreach (var dir in Directory.EnumerateDirectories(tempBase, ShadowPrefix + "*"))
            {
                string tail = Path.GetFileName(dir).Substring(ShadowPrefix.Length);
                if (!int.TryParse(tail, out int pid) || pid == Environment.ProcessId) continue;
                bool alive;
                try
                {
                    using var p = Process.GetProcessById(pid);
                    alive = !p.HasExited;
                }
                catch { alive = false; }
                if (alive) continue;
                try { Directory.Delete(dir, true); } catch { /* still locked: next time */ }
            }
        }
        catch { /* best effort */ }
    }

    /// <summary>Instantiates a design-time DataContext type. Only public, non-abstract types with a public parameterless constructor.</summary>
    public object? CreateDesignInstance(Type t, List<string> warnings)
    {
        if (t.IsAbstract || t.IsInterface || t.ContainsGenericParameters)
        {
            warnings.Add("Design DataContext '" + t.Name + "' is abstract/generic and was not created.");
            return null;
        }
        var ctor = t.GetConstructor(Type.EmptyTypes);
        if (ctor == null)
        {
            warnings.Add("Design DataContext '" + t.Name + "' has no public parameterless constructor.");
            return null;
        }
        try
        {
            return ctor.Invoke(null);
        }
        catch (Exception e)
        {
            var inner = e is TargetInvocationException tie && tie.InnerException != null ? tie.InnerException : e;
            warnings.Add("Design DataContext '" + t.Name + "' threw " + inner.GetType().Name + ": " + inner.Message);
            return null;
        }
    }
}
