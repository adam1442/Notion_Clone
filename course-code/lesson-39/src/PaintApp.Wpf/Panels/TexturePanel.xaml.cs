using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Patterns;

namespace PaintApp.Wpf.Panels;

public partial class TexturePanel : UserControl
{
    public TexturePanel()
    {
        InitializeComponent();
        PresetBox.ItemsSource = Enum.GetValues<TexturePreset>();
        ModeBox.ItemsSource = Enum.GetValues<TextureMode>();
        ParameterPanel.Bind<TextureBrush>(this);
    }
}
