using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Wpf.Panels;

public partial class TipShapePanel : UserControl
{
    public TipShapePanel()
    {
        InitializeComponent();
        KindBox.ItemsSource = Enum.GetValues<TipKind>();
        ParameterPanel.Bind<TipShape>(this);
    }

    private void OnLoadImage(object sender, RoutedEventArgs e)
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = "Images|*.png;*.jpg;*.jpeg;*.bmp" };
        if (dialog.ShowDialog() != true || DataContext is not TipShape tip) return;

        tip.Image = TipMaskLoader.Load(dialog.FileName, 128);
        KindBox.SelectedItem = TipKind.Image; // updates tip.Kind through the binding
    }
}
