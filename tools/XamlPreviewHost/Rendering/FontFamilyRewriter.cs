namespace XamlPreviewHost.Rendering;

/// <summary>
/// Rewrites project-font references of a <c>FontFamily</c> value to absolute <c>file:///dir/#Family</c> URIs, which XamlReader can load
/// without an Application/pack context. Handles (each part of a comma separated fallback list separately):
///   /Fonts/#X   ./Fonts/#X   Fonts/#X   ../Fonts/#X   pack://application:,,,/Fonts/#X   pack://application:,,,/Asm;component/Fonts/#X
/// Everything else (plain family names, {Binding}, file:///…, #X without folder) is left untouched. Recoverable problems — folder missing,
/// folder without a matching family, folder without any font file — are reported as warnings; the value is never turned into an error.
/// WPF-free: unit-tested on Linux.
/// </summary>
internal static class FontFamilyRewriter
{
    public delegate IReadOnlyList<string> FamiliesInDirectory(string directory);

    public static string Rewrite(string value, PathResolver paths, bool allowExternalPack, FamiliesInDirectory families, List<string> warnings,
        Func<string, string?>? userFontDir = null, string? externalReason = null)
    {
        void Warn(string m)
        {
            if (!warnings.Contains(m)) warnings.Add(m);
        }
        if (value.Length == 0 || value.TrimStart().StartsWith('{')) return value;
        // "pack://application:,,,/x" contains commas of its own: hide them while splitting the fallback list
        var parts = value.Replace(":,,,", ":\u0001\u0001\u0001").Split(',');
        for (int k = 0; k < parts.Length; k++) parts[k] = parts[k].Replace(":\u0001\u0001\u0001", ":,,,");
        bool changed = false;
        for (int i = 0; i < parts.Length; i++)
        {
            string p = parts[i].Trim();
            if (paths.IsBlocked(p))
            {
                Warn("FontFamily '" + p + "' skipped: network access is disabled.");
                parts[i] = "Segoe UI"; // WPF would otherwise open the share itself
                changed = true;
                continue;
            }
            int h = p.IndexOf('#');
            if (h < 0)
            {
                // plain family name that WPF cannot see but is installed for the current user only → load it from its file
                if (userFontDir != null && p.Length > 0 && p.IndexOfAny(new[] { '/', '\\', ':', '{' }) < 0 && userFontDir(p) is { } ud)
                {
                    if (!ud.EndsWith(Path.DirectorySeparatorChar)) ud += Path.DirectorySeparatorChar;
                    parts[i] = PathResolver.ToFileUri(ud) + "#" + p;
                    changed = true;
                    Warn("Font '" + p + "' is installed for the current user only and WPF's font list does not include it; the preview loads it from its file.");
                }
                continue;
            }
            if (h == 0) continue;
            string pathPart = p.Substring(0, h);
            string family = p.Substring(h + 1).Trim();
            if (family.Length == 0) continue;
            if (pathPart.StartsWith("file:", StringComparison.OrdinalIgnoreCase)) continue;

            var r = paths.Resolve(pathPart, directory: true);
            if (r.Kind == ResolveKind.Network)
            {
                Warn("FontFamily '" + p + "' skipped: network access is disabled.");
                continue;
            }
            if (r.Kind == ResolveKind.ExternalAssembly && (allowExternalPack || FrameworkAssemblies.Contains(r.Assembly))) continue; // kept as pack URI
            if (r.Kind != ResolveKind.Found || r.Path == null)
            {
                Warn("Font folder '" + pathPart + "' of FontFamily '" + p + "' was not found in the project" +
                             (r.Kind == ResolveKind.ExternalAssembly ? " (it points into another assembly, '" + r.Assembly + "': " + (externalReason ?? "project assemblies are not loaded") + ")" : "") +
                             "; WPF will use its fallback font.");
                continue;
            }

            string dir = r.Path;
            if (!dir.EndsWith(Path.DirectorySeparatorChar)) dir += Path.DirectorySeparatorChar;
            var names = families(dir);
            if (names.Count == 0)
                Warn("Font folder '" + pathPart + "' contains no .ttf/.otf/.ttc files, so FontFamily '" + p + "' cannot be loaded.");
            else if (!names.Any(n => string.Equals(n, family, StringComparison.OrdinalIgnoreCase)))
                Warn("Font folder '" + pathPart + "' has no family named '" + family + "' (found: " + string.Join(", ", names.Take(6)) +
                             (names.Count > 6 ? ", …" : "") + "); WPF will use its fallback font.");

            parts[i] = PathResolver.ToFileUri(dir) + "#" + family;
            changed = true;
        }
        return changed ? string.Join(", ", parts.Select(x => x.Trim())) : value;
    }

    /// <summary>Family names of all font files directly inside <paramref name="directory"/> (WPF does not recurse). Sorted, distinct.</summary>
    public static IReadOnlyList<string> ScanDirectory(string directory)
    {
        var set = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        try
        {
            foreach (var f in Directory.EnumerateFiles(directory))
            {
                if (!FontNameReader.IsFontFile(f)) continue;
                foreach (var face in FontNameReader.ReadFile(f))
                    foreach (var n in face.Families) set.Add(n);
            }
        }
        catch
        {
            // unreadable folder: treated like an empty one
        }
        return set.ToList();
    }
}
