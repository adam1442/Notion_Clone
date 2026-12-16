namespace PaintApp.Core.Layers;

/// <summary>
/// Lesson 35: one place that decides which surface the application creates. The window asks <see cref="FromEnvironment"/> once;
/// tests and tools pass a factory explicitly. Names: <c>tiled</c> (default) and <c>cpu</c> (the dense reference array).
/// Setting <c>PAINTAPP_SURFACE=cpu</c> before starting the app is the escape hatch if the tiled surface ever misbehaves on a machine.
/// </summary>
public static class SurfaceFactories
{
    public const string EnvironmentVariable = "PAINTAPP_SURFACE";

    public const string Tiled = "tiled";

    public const string Cpu = "cpu";

    /// <summary>Returns false (and a <c>null</c> factory) for an unknown name. A missing or blank name means <see cref="Tiled"/>.</summary>
    public static bool TryFromName(string? name, out ILayerSurfaceFactory? factory)
    {
        switch (name?.Trim().ToLowerInvariant())
        {
            case null or "" or Tiled:
                factory = new TiledSurfaceFactory();
                return true;
            case Cpu or "dense":
                factory = new CpuLayerSurfaceFactory();
                return true;
            default:
                factory = null;
                return false;
        }
    }

    public static ILayerSurfaceFactory FromName(string? name) =>
        TryFromName(name, out ILayerSurfaceFactory? factory) ? factory! : throw new ArgumentException($"Unknown surface kind '{name}'. Use 'tiled' or 'cpu'.", nameof(name));

    /// <summary>A typo in the variable must not stop the program from starting, so an unknown value falls back to <see cref="Tiled"/>.</summary>
    public static ILayerSurfaceFactory FromEnvironment() =>
        TryFromName(Environment.GetEnvironmentVariable(EnvironmentVariable), out ILayerSurfaceFactory? factory) ? factory! : new TiledSurfaceFactory();

    public static string NameOf(ILayerSurfaceFactory factory) => factory switch
    {
        TiledSurfaceFactory => Tiled,
        CpuLayerSurfaceFactory => Cpu,
        _ => factory.GetType().Name,
    };

    public static string NameOf(ILayerSurface surface) => surface switch
    {
        TiledSurface => Tiled,
        CpuLayerSurface => Cpu,
        _ => surface.GetType().Name,
    };
}
