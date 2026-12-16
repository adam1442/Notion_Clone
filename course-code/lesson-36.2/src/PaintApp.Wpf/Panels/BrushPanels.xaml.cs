using System.Windows.Controls;
using PaintApp.Core.Brushes;

namespace PaintApp.Wpf.Panels;

public partial class BrushPanels : UserControl
{
    public BrushPanels() => InitializeComponent();

    /// <summary>The "other" groups (wet edges, build-up, noise, pose) and Protect Texture need the live brush and the selector.</summary>
    public void BindFinish(BrushSettings brush, BrushSelector selector) => Finish.Bind(brush, selector);
}
