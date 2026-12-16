using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using PaintApp.Core.Artboards;
using PaintApp.Core.Export;

namespace PaintApp.Wpf.Dialogs;

/// <param name="Jpeg">false = PNG.</param>
/// <param name="All">One file per artboard into a chosen folder.</param>
public sealed record ExportChoice(ExportOptions Options, bool Jpeg, bool All);

public partial class ExportDialog : Window
{
    public ExportDialog(string artboardName)
    {
        InitializeComponent();
        Target.Text = $"Export “{artboardName}”";
        ScaleBox.ItemsSource = new[] { "0.5", "1", "2", "3", "4" };
        ScaleBox.SelectedIndex = 1;
        MattePicker.SelectedColor = Colors.White;
    }

    public ExportChoice? Result { get; private set; }

    private void OnFormatChanged(object sender, SelectionChangedEventArgs e)
    {
        if (MatteCheck is null) return;
        bool jpeg = FormatBox.SelectedIndex == 1;
        MatteCheck.IsChecked = jpeg;     // JPEG has no alpha: it must be flattened
        MatteCheck.IsEnabled = !jpeg;
    }

    private void OnOk(object sender, RoutedEventArgs e)
    {
        if (!float.TryParse(ScaleBox.Text, NumberStyles.Float, CultureInfo.InvariantCulture, out float scale) ||
            !int.TryParse(DpiBox.Text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int dpi))
        {
            Problem.Text = "Scale and dpi must be numbers (use a dot as the decimal separator).";
            return;
        }

        Color m = MattePicker.SelectedColor;
        var options = new ExportOptions(
            Scale: scale,
            Scope: ScopeBox.SelectedIndex == 0 ? ExportScope.ArtboardOnly : ExportScope.AsOnCanvas,
            Matte: MatteCheck.IsChecked == true ? new ArtboardBackground(m.R, m.G, m.B, 255) : null,
            Dpi: dpi,
            SkipHidden: HiddenBox.IsChecked != true);
        try
        {
            options.Validate();
        }
        catch (ArgumentOutOfRangeException ex)
        {
            Problem.Text = ex.Message;
            return;
        }

        Result = new ExportChoice(options, FormatBox.SelectedIndex == 1, AllBox.IsChecked == true);
        DialogResult = true;
    }
}
