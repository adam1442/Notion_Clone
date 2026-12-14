using PaintApp.Core.Brushes;

namespace PaintApp.Wpf;

public partial class MainWindow : IBrushHost
{
    public BrushSettings Brush => _brush;
}
