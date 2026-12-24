namespace XamlPreviewHost.Rendering;

/// <summary>Why project types are (not) available to one render. WPF-free: linked into XamlPreviewHost.Tests.</summary>
internal enum AssemblyStatus
{
    /// <summary>The client did not ask for assemblies and gave no reason.</summary>
    NotRequested,
    Off,
    Untrusted,
    NotBuilt,
    Failed,
    Loaded,
}

internal static class AssemblyHints
{
    /// <summary>Status of a request that does not load assemblies (<c>assemblyState</c> of the protocol).</summary>
    public static AssemblyStatus FromState(string? state) => state switch
    {
        "off" => AssemblyStatus.Off,
        "untrusted" => AssemblyStatus.Untrusted,
        "notBuilt" => AssemblyStatus.NotBuilt,
        _ => AssemblyStatus.NotRequested,
    };

    /// <summary>The clause that completes a warning about something that could not be resolved.</summary>
    public static string Reason(AssemblyStatus status, string? error = null) => status switch
    {
        AssemblyStatus.Off => "\"Load project assemblies\" is turned off",
        AssemblyStatus.Untrusted => "project assemblies are not loaded because the workspace is not trusted",
        AssemblyStatus.NotBuilt => "the project is not built yet; build it",
        AssemblyStatus.Failed => "the project assembly failed to load: " + (error ?? "unknown error"),
        AssemblyStatus.Loaded => "it was not found in the loaded assemblies; rebuild the project",
        _ => "project assemblies are not loaded",
    };
}
