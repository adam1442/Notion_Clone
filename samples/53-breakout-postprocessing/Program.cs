using System.Windows;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

internal static class Program
{
    [STAThread]
    private static void Main() => new Application().Run(new MainWindow());
}
