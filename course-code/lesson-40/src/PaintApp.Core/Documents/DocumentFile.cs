using PaintApp.Core.Layers;

namespace PaintApp.Core.Documents;

/// <summary>
/// Save and open on a real disk. The rule that protects the user: the file at <c>path</c> is replaced only AFTER a complete, verified file exists next to it.
/// A crash, a full disk, a cancel or an exception at any earlier moment leaves the old file untouched (a stray <c>.tmp</c> is removed when possible).
/// </summary>
public static class DocumentFile
{
    public static void Save(
        string path,
        DocumentSnapshot snapshot,
        SaveOptions? options = null,
        IProgress<double>? progress = null,
        CancellationToken cancel = default)
    {
        options ??= new SaveOptions();
        string full = Path.GetFullPath(path);
        string directory = Path.GetDirectoryName(full) ?? throw new ArgumentException("The path has no directory.", nameof(path));
        string temp = Path.Combine(directory, $".{Path.GetFileName(full)}.{Guid.NewGuid():N}.tmp");

        try
        {
            using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                DocumentWriter.Write(snapshot, file, options, progress, cancel);
                file.Flush(flushToDisk: true);   // ask the OS to push its buffers to the device before we rename
            }

            if (options.Verify)
            {
                using var check = new FileStream(temp, FileMode.Open, FileAccess.Read, FileShare.Read);
                DocumentReader.Validate(check);
            }

            cancel.ThrowIfCancellationRequested();
            if (File.Exists(full)) File.Replace(temp, full, options.KeepBackup ? full + ".bak" : null);
            else File.Move(temp, full);
        }
        catch
        {
            TryDelete(temp);
            throw;
        }
    }

    public static DocumentLoadResult Open(
        string path,
        ILayerSurfaceFactory factory,
        LoadOptions? options = null,
        IProgress<double>? progress = null,
        CancellationToken cancel = default)
    {
        using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        return DocumentReader.Read(file, factory, options, progress, cancel);
    }

    private static void TryDelete(string path)
    {
        try { File.Delete(path); }
        catch (IOException) { /* nothing more we can do; the name is unique and starts with a dot */ }
        catch (UnauthorizedAccessException) { }
    }
}
