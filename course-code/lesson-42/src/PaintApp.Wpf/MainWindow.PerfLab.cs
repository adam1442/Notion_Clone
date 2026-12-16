using System.Windows;

namespace PaintApp.Wpf;

/// <summary>Lesson 42: Help ▸ Performance lab… (one window at a time; a second click brings the open one forward).</summary>
public partial class MainWindow
{
    private PerfLabWindow? _perfLab;

    private void OnPerfLab(object sender, RoutedEventArgs e)
    {
        if (_perfLab is { IsLoaded: true })
        {
            _perfLab.Activate();
            return;
        }

        _perfLab = new PerfLabWindow { Owner = this };
        _perfLab.Closed += (_, _) => _perfLab = null;
        _perfLab.Show();
    }
}
