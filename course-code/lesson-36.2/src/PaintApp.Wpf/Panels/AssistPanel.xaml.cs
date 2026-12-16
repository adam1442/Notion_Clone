using System.Windows.Controls;
using PaintApp.Core.Brushes.Assist;

namespace PaintApp.Wpf.Panels;

public partial class AssistPanel : UserControl
{
    public AssistPanel()
    {
        InitializeComponent();
        SymmetryBox.ItemsSource = Enum.GetValues<SymmetryKind>();
    }

    /// <summary>Called by the main window with <c>MainWindow.Assist</c>; these settings are per document/tool, not per brush.</summary>
    public void Bind(StrokeAssist assist) => DataContext = assist;
}
