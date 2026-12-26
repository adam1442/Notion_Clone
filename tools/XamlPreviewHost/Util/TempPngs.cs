namespace XamlPreviewHost.Util;

/// <summary>Pictures handed to the editor through files: only the newest few are kept, none survives the host.</summary>
internal sealed class TempPngs
{
    private const int Keep = 3;
    private readonly object gate = new();
    private readonly List<string> files = new();

    public void Add(string file)
    {
        lock (gate)
        {
            files.Add(file);
            while (files.Count > Keep)
            {
                Delete(files[0]); // still in use by the editor: its start-up cleanup gets it
                files.RemoveAt(0);
            }
        }
    }

    /// <summary>Safe from any thread (shutdown deletes before it answers: the editor kills the process right after).</summary>
    public void DeleteAll()
    {
        lock (gate)
        {
            foreach (var f in files) Delete(f);
            files.Clear();
        }
    }

    private static void Delete(string file)
    {
        try { File.Delete(file); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log.Write("temp png not deleted: " + e.Message); }
    }
}
