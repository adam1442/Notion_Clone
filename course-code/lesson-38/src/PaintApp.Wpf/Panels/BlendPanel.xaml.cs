using System.Windows.Controls;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Compositing;

namespace PaintApp.Wpf.Panels;

public partial class BlendPanel : UserControl
{
    public BlendPanel()
    {
        InitializeComponent();
        ModeBox.ItemsSource = Enum.GetValues<BlendMode>();   // fill BEFORE Bind so the first DataContext can select an item
        ParameterPanel.Bind<StrokeBlend>(this);
    }
}
