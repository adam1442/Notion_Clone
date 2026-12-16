using System.Windows;

namespace PaintApp.Wpf;

/// <summary>Lesson 36: View ▸ Infinite canvas… opens the infinite sheet. It paints with a clone of the main window's CURRENT tool brush each time a stroke starts.</summary>
public partial class MainWindow
{
    private InfiniteWindow? _infinite;

    private void OnInfiniteCanvas(object sender, RoutedEventArgs e)
    {
        if (_infinite is { IsLoaded: true })
        {
            _infinite.Activate();
            return;
        }

        _infinite = new InfiniteWindow(() => BrushForTool().Clone()) { Owner = this };
        _infinite.Closed += (_, _) => _infinite = null;
        _infinite.Show();
    }
}
