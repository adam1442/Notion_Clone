using System.Windows;
using System.Windows.Controls;

namespace PaintApp.Wpf;

/// <summary>
/// Lessons 38-40: Help ▸ GPU lab… (one window at a time). The menu item is added FROM CODE to the existing "Help" menu: MainWindow.xaml is rewritten by later lessons
/// (the course overlays whole files), so a new lesson must not depend on editing it.
/// </summary>
public partial class MainWindow
{
    private GpuLabWindow? _gpuLab;

    private void WireGpuLab()
    {
        MenuItem? help = FindMenuItem(this, "_Help");
        if (help is null) return;
        var item = new MenuItem { Header = "_GPU lab…" };
        item.Click += OnGpuLab;
        help.Items.Add(item);
    }

    private static MenuItem? FindMenuItem(DependencyObject root, string header)
    {
        foreach (object child in LogicalTreeHelper.GetChildren(root))
        {
            if (child is MenuItem { Header: string text } found && text == header) return found;
            if (child is DependencyObject next && FindMenuItem(next, header) is { } inner) return inner;
        }

        return null;
    }

    private void OnGpuLab(object sender, RoutedEventArgs e)
    {
        if (_gpuLab is { IsLoaded: true })
        {
            _gpuLab.Activate();
            return;
        }

        _gpuLab = new GpuLabWindow { Owner = this };
        _gpuLab.Closed += (_, _) => _gpuLab = null;
        _gpuLab.Show();
    }
}
