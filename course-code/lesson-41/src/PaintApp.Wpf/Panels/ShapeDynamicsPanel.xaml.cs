using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Panels;

public partial class ShapeDynamicsPanel : UserControl
{
    public ShapeDynamicsPanel()
    {
        InitializeComponent();
        ParameterPanel.Bind<ShapeDynamics>(this);
    }
}
