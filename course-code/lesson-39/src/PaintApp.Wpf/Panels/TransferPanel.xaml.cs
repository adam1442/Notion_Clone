using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Panels;

public partial class TransferPanel : UserControl
{
    public TransferPanel()
    {
        InitializeComponent();
        ParameterPanel.Bind<TransferDynamics>(this);
    }
}
