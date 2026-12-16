using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Panels;

public partial class ScatteringPanel : UserControl
{
    public ScatteringPanel()
    {
        InitializeComponent();
        ParameterPanel.Bind<Scattering>(this);
    }
}
