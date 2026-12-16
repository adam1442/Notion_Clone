using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Geometry;
using PaintApp.Core.Transforms;

namespace PaintApp.Wpf.Panels;

/// <summary>
/// Numeric "free transform" panel (lesson 21b). Compiled on Linux, never run. It knows no document: it turns the controls into an
/// <see cref="Affine2"/> (scale, then rotate, then move, around <see cref="Pivot"/>) and raises events; the host owns the
/// <see cref="LayerTransform"/> session, calls Render for the preview and Commit on Apply.
/// </summary>
public partial class TransformPanel : UserControl
{
    public TransformPanel()
    {
        InitializeComponent();
        ModeBox.ItemsSource = Enum.GetValues<ResampleMode>();
        ModeBox.SelectedItem = ResampleMode.Bilinear;
    }

    /// <summary>Canvas point that scaling and rotation keep fixed (usually the center of the lifted rectangle).</summary>
    public (double X, double Y) Pivot { get; set; }

    public event Action<Affine2, ResampleMode>? Preview;

    public event Action<Affine2, ResampleMode>? Applied;

    public event Action? Cancelled;

    public ResampleMode Mode => ModeBox.SelectedItem is ResampleMode mode ? mode : ResampleMode.Bilinear;

    public Affine2 CurrentMatrix
    {
        get
        {
            double scale = ScaleSlider.Value / 100.0;
            double flip = FlipXBox.IsChecked == true ? -1 : 1;
            return Affine2.Compose(Pivot.X, Pivot.Y, scale * flip, scale, RotateSlider.Value, MoveXSlider.Value, MoveYSlider.Value);
        }
    }

    public void Reset()
    {
        MoveXSlider.Value = MoveYSlider.Value = RotateSlider.Value = 0;
        ScaleSlider.Value = 100;
        FlipXBox.IsChecked = false;
    }

    private void OnChanged(object sender, RoutedEventArgs e)
    {
        if (!IsLoaded) return;   // sliders raise ValueChanged while InitializeComponent runs
        Preview?.Invoke(CurrentMatrix, Mode);
    }

    private void OnApply(object sender, RoutedEventArgs e) => Applied?.Invoke(CurrentMatrix, Mode);

    private void OnCancel(object sender, RoutedEventArgs e)
    {
        Reset();
        Cancelled?.Invoke();
    }
}
