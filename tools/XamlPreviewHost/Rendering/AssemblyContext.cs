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

    /// <summary>Direct references of loaded assemblies that cannot be resolved (stays true until restart).</summary>
    private readonly HashSet<string> missingReferences = new(StringComparer.OrdinalIgnoreCase);
    /// <summary>Other failed resolutions of the current request (transitive dependencies, assembly= in XAML).</summary>
    private readonly HashSet<string> missing = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<string> searched = new();

    /// <summary>Outcome for one request: did any of ITS assemblies load, else why not.</summary>
    public readonly record struct LoadResult(bool Loaded, string? Error);

    public bool RestartNeeded { get; private set; }
    public int LoadedCount => loaded.Count;

    public LoadResult Ensure(Request req, TypeResolver tr, List<string> warnings)
    {
        missing.Clear();
        var roots = new List<string>();
        AddRoot(roots, req.ProjectDir);
        if (req.AssemblyDirs != null)
            foreach (var d in req.AssemblyDirs) AddRoot(roots, d);
        if (roots.Count == 0)
        {
            warnings.Add("Assemblies not loaded: no projectDir / assemblyDirs given.");
            return new(false, "no projectDir / assemblyDirs given");
        }
        if (req.AssemblyPaths == null || req.AssemblyPaths.Count == 0) return new(false, null);
        bool ok = false;
        string? error = null;
        var added = new List<Assembly>();
        void Fail(string message)
        {
            error ??= message;
            warnings.Add(message);
        }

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
                Fail("Invalid assembly path '" + p + "'.");
                continue;
            }
            if (!IsUnder(full, roots))
            {
                Fail("Refused to load '" + full + "': it is outside the project directories.");
                continue;
            }
            if (!File.Exists(full))
            {
                Fail("Assembly not found: " + full);
                continue;
            }

            // the .NET apphost "App.exe" is native: load the "App.dll" next to it (same folder, so still allowed)
            string? managed = AssemblyProbe.ManagedPath(full, out var why);
            if (managed == null)
            {
                Fail("Could not load " + Path.GetFileName(full) + ": " + why + ".");
                continue;
            }
            if (managed != full) Log.Write(full + " is not a .NET assembly; loading " + Path.GetFileName(managed) + " instead.");
            full = managed;

            var fi = new FileInfo(full);
            if (loaded.TryGetValue(full, out var prev))
            {
                ok = true;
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
                added.Add(asm);
                ok = true;
            }
            catch (Exception e)
            {
                Fail("Could not load " + Path.GetFileName(full) + ": " + e.Message);
            }
        }

        // Extra allowed directories (e.g. the output of an app that references this library) supply dependencies the
        // library's own folder lacks. They come after the main folders, so the project's own files win.
        if (shadowRoot != null && req.AssemblyDirs != null)
        {
            foreach (var d in req.AssemblyDirs.Take(8))
            {
                try
                {
                    string dir = Path.GetFullPath(d);
                    if (Directory.Exists(dir)) CopyDirectory(dir);
                }
                catch (Exception e) { Log.Write("assembly directory skipped: " + d + ": " + e.Message); }
            }
        }
        foreach (var asm in added) ProbeReferences(asm);
        return new(ok, error);
    }

    /// <summary>Resolves every direct reference now, so a missing dependency is named even if its use fails obscurely.</summary>
    private void ProbeReferences(Assembly asm)
    {
        foreach (var name in asm.GetReferencedAssemblies())
        {
            try { Assembly.Load(name); }
            catch (Exception e)
            {
                Log.Write("reference of " + asm.GetName().Name + " not loadable: " + name.Name + ": " + e.Message);
                if (name.Name != null) missingReferences.Add(name.Name);
            }
        }
    }

    public void ReportMissing(List<string> warnings)
    {
        foreach (var name in missing.Union(missingReferences, StringComparer.OrdinalIgnoreCase).OrderBy(n => n, StringComparer.OrdinalIgnoreCase).Take(8))
            warnings.Add("Missing assembly '" + name + "': not found in " + string.Join(", ", searched.Take(4)) +
                         ". Build the project, or a project that references it, so the dependency is copied to an output folder.");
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
            try
            {
                var asm = Assembly.LoadFrom(path);
                missing.Remove(name);
                missingReferences.Remove(name);
                return asm;
            }
            catch (Exception ex) { Log.Write("resolve " + name + " failed: " + ex.Message); }
        }
        else if (name != null && !AssemblyProbe.IsOptionalProbe(name)) missing.Add(name);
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

        string dst = CopyDirectory(main.DirectoryName ?? ".");

        string mainTarget = Path.Combine(dst, main.Name);
        if (!File.Exists(mainTarget)) File.Copy(main.FullName, mainTarget, true);
        string mainSimple = Path.GetFileNameWithoutExtension(main.Name);
        shadowByName[mainSimple] = mainTarget;
        return mainTarget;
    }

    private string CopyDirectory(string srcDir)
    {
        srcDir = Path.TrimEndingDirectorySeparator(srcDir);
        if (!copiedDirs.TryGetValue(srcDir, out var dst))
        {
            dst = Path.Combine(shadowRoot!, "d" + copiedDirs.Count);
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
        if (!searched.Contains(srcDir)) searched.Add(srcDir);
        return dst;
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
