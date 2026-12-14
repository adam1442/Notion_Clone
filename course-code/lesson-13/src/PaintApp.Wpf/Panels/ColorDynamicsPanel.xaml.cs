using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Panels;

public partial class ColorDynamicsPanel : UserControl
{
    public ColorDynamicsPanel()
    {
        InitializeComponent();
        ParameterPanel.Bind<ColorDynamics>(this);
    }
}
