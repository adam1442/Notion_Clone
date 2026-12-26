using System.Security.Cryptography;
using System.Text;

namespace XamlPreviewHost.Util;

/// <summary>
/// WPF keeps a picture file open for as long as the loaded tree is alive (and caches the decoded picture by URI). The
/// preview therefore hands WPF a copy: the user's file is never locked, and a changed file gets a new URI, so an old
/// picture cannot come out of the cache.
/// </summary>
internal static class ImageShadow
{
    private const long MaxBytes = 64L * 1024 * 1024;
    private static readonly string Base = Path.Combine(Path.GetTempPath(), "kk-xaml-images");
    private static readonly string Root = Path.Combine(Base, Environment.ProcessId.ToString());
    private static bool swept;

    public static bool IsImage(string path) =>
        Path.GetExtension(path).ToLowerInvariant() is ".png" or ".jpg" or ".jpeg" or ".bmp" or ".gif" or ".ico" or ".tif" or ".tiff" or ".wdp" or ".jxr";

    /// <summary>The copy to load instead of <paramref name="path"/>; the path itself when no copy can be made.</summary>
    public static string Get(string path)
    {
        try
        {
            var file = new FileInfo(path);
            if (!IsImage(path) || !file.Exists || file.Length > MaxBytes) return path;
            Sweep();
            string key = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(file.FullName + "|" + file.LastWriteTimeUtc.Ticks + "|" + file.Length)))[..16];
            string copy = Path.Combine(Root, key, file.Name);
            if (!File.Exists(copy))
            {
                Directory.CreateDirectory(Path.Combine(Root, key));
                File.Copy(file.FullName, copy + ".part", true);
                File.SetAttributes(copy + ".part", FileAttributes.Normal);
                File.Move(copy + ".part", copy, true);
            }
            return copy;
        }
        catch (Exception e)
        {
            Log.Write("picture copy failed: " + e.Message);
            return path;
        }
    }

    public static void DeleteAll() => TryDelete(Root);

    /// <summary>Folders of hosts that were killed (the editor restarts the host that way) and are at least a day old.</summary>
    private static void Sweep()
    {
        if (swept) return;
        swept = true;
        try
        {
            if (!Directory.Exists(Base)) return;
            foreach (var dir in Directory.GetDirectories(Base))
                if (dir != Root && DateTime.UtcNow - Directory.GetLastWriteTimeUtc(dir) > TimeSpan.FromDays(1)) TryDelete(dir);
        }
        catch { /* best effort */ }
    }

    private static void TryDelete(string dir)
    {
        try { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
        catch { /* still open: swept later */ }
    }
}
