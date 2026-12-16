using System.Windows.Controls;
using PaintApp.Core.Brushes;

namespace PaintApp.Wpf.Panels;

public partial class FinishPanel : UserControl
{
    public FinishPanel() => InitializeComponent();

    /// <summary>Call again whenever the brush object changes (for example after <see cref="BrushSelector.Select"/>).</summary>
    public void Bind(BrushSettings brush, BrushSelector selector) => DataContext = new FinishViewModel(brush, selector);
}
