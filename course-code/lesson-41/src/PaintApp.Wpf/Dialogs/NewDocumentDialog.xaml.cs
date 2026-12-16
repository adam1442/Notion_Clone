using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using PaintApp.Core.App;
using PaintApp.Core.Artboards;

namespace PaintApp.Wpf.Dialogs;

/// <summary>Collects a <see cref="NewDocumentSpec"/>. All validation lives in Core (<c>NewDocumentSpec.Validate</c>, tested); this window only shows its message.</summary>
public partial class NewDocumentDialog : Window
{
    private bool _loading;

    public NewDocumentDialog()
    {
        InitializeComponent();
        _loading = true;
        PresetBox.ItemsSource = DocumentPresets.All;
        PresetBox.SelectedItem = DocumentPresets.All[0];
        BackgroundPicker.SelectedColor = Colors.White;
        _loading = false;
        ApplyPreset();
    }

    public NewDocumentSpec? Result { get; private set; }

    private void ApplyPreset()
    {
        if (PresetBox.SelectedItem is not DocumentPreset p) return;
        _loading = true;
        WidthBox.Text = p.Width.ToString(CultureInfo.InvariantCulture);
        HeightBox.Text = p.Height.ToString(CultureInfo.InvariantCulture);
        DpiBox.Text = p.Dpi.ToString(CultureInfo.InvariantCulture);
        NameBox.Text = p.Name;
        _loading = false;
        Validate();
    }

    private void OnPresetChanged(object sender, SelectionChangedEventArgs e)
    {
        if (!_loading) ApplyPreset();
    }

    private void OnRotate(object sender, RoutedEventArgs e)
    {
        (WidthBox.Text, HeightBox.Text) = (HeightBox.Text, WidthBox.Text);
    }

    private void OnSizeEdited(object sender, TextChangedEventArgs e)
    {
        if (!_loading) Validate();
    }

    private NewDocumentSpec? Read()
    {
        if (!int.TryParse(WidthBox.Text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int w)) return null;
        if (!int.TryParse(HeightBox.Text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int h)) return null;
        if (!int.TryParse(DpiBox.Text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int dpi)) return null;
        Color c = BackgroundPicker.SelectedColor;
        return new NewDocumentSpec(NameBox.Text.Trim(), w, h, dpi, new ArtboardBackground(c.R, c.G, c.B, c.A), ArtboardBox.IsChecked == true);
    }

    private void Validate()
    {
        NewDocumentSpec? spec = Read();
        string? problem = spec is null ? "Enter whole numbers for width, height and dpi." : spec.Validate();
        Problem.Text = problem ?? "";
        Info.Text = spec is null || problem is not null ? "" : $"{spec.Pixels / 1_000_000d:0.0} megapixels · {spec.LayerBytes / 1048576d:0} MB per full-size layer";
        OkButton.IsEnabled = problem is null;
    }

    private void OnOk(object sender, RoutedEventArgs e)
    {
        Result = Read();
        if (Result?.Validate() is null) DialogResult = true;
    }
}
