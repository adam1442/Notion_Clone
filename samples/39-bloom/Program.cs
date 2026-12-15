using System.Windows;

namespace LearnOpenGL.BloomLesson;

internal static class Program
{
    [STAThread]
    private static void Main() => new Application().Run(new MainWindow());
}
