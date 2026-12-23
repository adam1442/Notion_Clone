using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows;

namespace XamlPreviewHost.Rendering;

/// <summary>What the host actually runs on (not what the project targets).</summary>
internal static class RuntimeFacts
{
    public static int WpfMajor { get; } = typeof(Window).Assembly.GetName().Version?.Major ?? 8;

    public static string Framework => RuntimeInformation.FrameworkDescription;

    /// <summary>The real WPF major, or <paramref name="emulate"/> when it is lower (a newer host can behave like an older one in tests).</summary>
    public static int EffectiveWpfMajor(int? emulate) => emulate is > 0 && emulate < WpfMajor ? emulate.Value : WpfMajor;

    public static string ProcessArch => RuntimeInformation.ProcessArchitecture.ToString();
}
