using System.Windows;

namespace LearnOpenGL.ShadersInterpolation;

internal static class Program
{
    // WPF's replacement for GLFW's main(): create the Application, then run the window's message loop.
    [STAThread]
    private static void Main() => new Application().Run(new MainWindow());
}
