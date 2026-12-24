using System.Reflection;

namespace XamlPreviewHost.Rendering;

/// <summary>WPF-free checks on candidate assembly files (linked into XamlPreviewHost.Tests).</summary>
internal static class AssemblyProbe
{
    private static readonly string[] ProbeSuffixes = { ".resources", ".XmlSerializers", ".Aero", ".Aero2", ".AeroLite", ".Luna", ".Royale", ".Classic" };

    /// <summary>
    /// The .NET assembly to load for <paramref name="path"/>. A native file (the .NET apphost "App.exe") is replaced by
    /// its sibling "App.dll". Returns null with <paramref name="error"/> when neither is a .NET assembly.
    /// </summary>
    public static string? ManagedPath(string path, out string? error)
    {
        error = null;
        if (IsManaged(path, out var why)) return path;
        string sibling = Path.ChangeExtension(path, ".dll");
        if (!string.Equals(sibling, path, StringComparison.OrdinalIgnoreCase) && File.Exists(sibling) && IsManaged(sibling, out _)) return sibling;
        error = why;
        return null;
    }

    public static bool IsManaged(string path, out string? error)
    {
        error = null;
        try
        {
            AssemblyName.GetAssemblyName(path);
            return true;
        }
        catch (BadImageFormatException)
        {
            error = "not a .NET assembly (native executable or library)";
            return false;
        }
        catch (Exception e)
        {
            error = e.Message;
            return false;
        }
    }

    /// <summary>Names the runtime / WPF probe for optionally; their absence is normal and must not be reported.</summary>
    public static bool IsOptionalProbe(string name) =>
        ProbeSuffixes.Any(s => name.EndsWith(s, StringComparison.OrdinalIgnoreCase));
}
