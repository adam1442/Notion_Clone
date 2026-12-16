using System.Windows.Controls;
using PaintApp.Core.Brushes.Dual;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Panels;

public partial class DualBrushPanel : UserControl
{
    public DualBrushPanel()
    {
        InitializeComponent();
        ModeBox.ItemsSource = Enum.GetValues<DualMode>();
        ParameterPanel.Bind<DualBrush>(this);
    }
}
