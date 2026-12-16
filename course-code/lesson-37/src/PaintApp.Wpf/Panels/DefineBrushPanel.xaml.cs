using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Documents;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;

namespace PaintApp.Wpf.Panels;

/// <summary>
/// "Define brush from selection" (lesson 21). Compiled on Linux, never run. The panel does not know the document: the main window
/// gives it three small delegates, so the same panel works with any document model.
/// </summary>
public partial class DefineBrushPanel : UserControl
{
    public DefineBrushPanel()
    {
        InitializeComponent();
        SourceBox.ItemsSource = Enum.GetValues<TipSource>();
        SourceBox.SelectedItem = TipSource.LayerLuminance;
    }

    /// <summary>Current selection (null = none) and active layer. The GPU surface reads bottom-first, hence <see cref="RowOrder"/>.</summary>
    public Func<SelectionMask?>? GetSelection { get; set; }

    public Func<ILayerSurface?>? GetActiveSurface { get; set; }

    public SurfaceRowOrder RowOrder { get; set; } = SurfaceRowOrder.BottomFirst;

    /// <summary>Raised with the finished tip; the host calls <see cref="BrushFromSelection.Apply"/> on the current brush (and may save a preset).</summary>
    public event Action<TipMask>? TipCreated;

    private void OnCreate(object sender, RoutedEventArgs e)
    {
        ILayerSurface? layer = GetActiveSurface?.Invoke();
        if (layer is null)
        {
            Message.Text = "There is no active layer.";
            return;
        }
        if (!int.TryParse(MaxSizeBox.Text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int maxSize))
        {
            Message.Text = "The largest side must be a whole number.";
            return;
        }

        var options = new TipFromSelectionOptions((TipSource)SourceBox.SelectedItem, maxSize, TrimBox.IsChecked == true, InvertBox.IsChecked == true);
        TipFromSelectionResult result = BrushFromSelection.Create(GetSelection?.Invoke(), layer, RowOrder, options);
        Message.Text = result.Error ?? $"Tip created: {result.Tip!.Width} x {result.Tip.Height} px.";
        if (result.Tip is not null) TipCreated?.Invoke(result.Tip);
    }
}
