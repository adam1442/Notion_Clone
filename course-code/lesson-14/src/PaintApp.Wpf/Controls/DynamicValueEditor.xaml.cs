using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Controls;

/// <summary>DataContext = a DynamicValue. Header and MinimumLabel are plain text (e.g. "Size Jitter" / "Minimum Diameter").</summary>
public partial class DynamicValueEditor : UserControl
{
    public static readonly DependencyProperty HeaderProperty =
        DependencyProperty.Register(nameof(Header), typeof(string), typeof(DynamicValueEditor), new PropertyMetadata(""));

    public static readonly DependencyProperty MinimumLabelProperty =
        DependencyProperty.Register(nameof(MinimumLabel), typeof(string), typeof(DynamicValueEditor), new PropertyMetadata("Minimum"));

    public static readonly DependencyProperty ShowMinimumProperty =
        DependencyProperty.Register(nameof(ShowMinimum), typeof(bool), typeof(DynamicValueEditor), new PropertyMetadata(true));

    public DynamicValueEditor()
    {
        InitializeComponent();
        SourceBox.ItemsSource = Enum.GetValues<ControlSource>();
        CurveBox.ItemsSource = Enum.GetValues<CurvePreset>();
    }

    public string Header { get => (string)GetValue(HeaderProperty); set => SetValue(HeaderProperty, value); }

    public string MinimumLabel { get => (string)GetValue(MinimumLabelProperty); set => SetValue(MinimumLabelProperty, value); }

    public bool ShowMinimum { get => (bool)GetValue(ShowMinimumProperty); set => SetValue(ShowMinimumProperty, value); }
}
