using System.Windows;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Wpf;

/// <summary>Implemented by the window that owns the live brush; panels use it to find their parameter object.</summary>
public interface IBrushHost
{
    BrushSettings Brush { get; }
}

public static class ParameterPanel
{
    /// <summary>When the panel is loaded, sets its DataContext to the brush's parameter group of type T.</summary>
    public static void Bind<T>(FrameworkElement panel) where T : class, IBrushParameter, new() =>
        panel.Loaded += (_, _) =>
        {
            if (Window.GetWindow(panel) is IBrushHost host)
                panel.DataContext = host.Brush.Get<T>();
        };
}
