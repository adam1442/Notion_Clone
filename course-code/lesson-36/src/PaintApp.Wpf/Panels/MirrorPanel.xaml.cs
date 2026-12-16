using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Brushes.Assist;

namespace PaintApp.Wpf.Panels;

/// <summary>The Mirror tab (lesson 32c). Compiled on Linux, never run. It raises events; <c>MainWindow.Mirror.cs</c> owns the state.</summary>
public partial class MirrorPanel : UserControl
{
    public MirrorPanel()
    {
        InitializeComponent();
        foreach (MirrorPreset preset in Enum.GetValues<MirrorPreset>())
        {
            var button = new Button { Content = Label(preset), Margin = new Thickness(0, 0, 6, 6), Padding = new Thickness(8, 2, 8, 2), Tag = preset };
            button.Click += (_, _) => PresetChosen?.Invoke(preset);
            PresetButtons.Children.Add(button);
        }
    }

    public event Action<MirrorPreset>? PresetChosen;

    public event Action<bool>? GuidesChanged;

    public event Action<bool>? EditAxisChanged;

    public event Action? CenterRequested;

    public bool ShowGuides => GuidesBox.IsChecked == true;

    /// <summary>Binds smoothing, symmetry kind, axis, angle and count to the assist object the stroke runner reads.</summary>
    public void Bind(StrokeAssist assist) => Details.Bind(assist);

    public void SetEditAxis(bool on) => EditBox.IsChecked = on;

    private static string Label(MirrorPreset preset) => preset switch
    {
        MirrorPreset.Off => "Off",
        MirrorPreset.Vertical => "Left | Right",
        MirrorPreset.Horizontal => "Top / Bottom",
        MirrorPreset.Quad => "4-way",
        MirrorPreset.Diagonal => "Diagonal",
        MirrorPreset.Radial6 => "Radial ×6",
        MirrorPreset.Mandala8 => "Mandala ×8",
        _ => preset.ToString(),
    };

    private void OnGuides(object sender, RoutedEventArgs e)
    {
        if (IsLoaded) GuidesChanged?.Invoke(ShowGuides);
    }

    private void OnEdit(object sender, RoutedEventArgs e)
    {
        if (IsLoaded) EditAxisChanged?.Invoke(EditBox.IsChecked == true);
    }

    private void OnCenter(object sender, RoutedEventArgs e) => CenterRequested?.Invoke();
}
