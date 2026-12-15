using System.Windows;

namespace LearnOpenGL.BreakoutBallLesson;

internal static class Program
{
    [STAThread]
    private static void Main() => new Application().Run(new MainWindow());
}
