using System.Windows;

namespace LearnOpenGL.DebuggingLesson;

internal static class Program
{
    [STAThread]
    private static void Main() => new Application().Run(new MainWindow());
}
