using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using PaintApp.Core.Transforms;

namespace PaintApp.Wpf.Panels;

/// <summary>
/// The numbers of a running Free Transform (lesson 32b). Compiled on Linux, never run. It knows no document and no matrix: the window
/// calls <see cref="Show"/> after every change and the panel raises an event when the user types a new value. All parsing is
/// <see cref="TransformFields"/> (tested); this class only moves text between boxes and events.
/// </summary>
public partial class FreeTransformPanel : UserControl
{
    private bool _showing;
    private string _snapshot = "";

    public FreeTransformPanel()
    {
        InitializeComponent();
        _showing = true;
        ModeBox.ItemsSource = Enum.GetValues<ResampleMode>();
        ModeBox.SelectedItem = ResampleMode.Bilinear;
        KindBox.ItemsSource = Enum.GetValues<TransformKind>();
        KindBox.SelectedItem = TransformKind.Free;
        ResetShapeButton.IsEnabled = false;
        _showing = false;
    }

    public event Action<AffineParts>? PartsEdited;

    public event Action<double, double>? PivotEdited;

    public event Action<bool>? FlipRequested;

    public event Action<ResampleMode>? ModeChanged;

    /// <summary>Lesson 41: the user picked another kind. The window may refuse (see <c>TransformSession.SetKind</c>) and answer with <see cref="ShowKind"/>.</summary>
    public event Action<TransformKind>? KindChanged;

    public event Action? ResetShapeRequested;

    public event Action? CommitRequested;

    public event Action? CancelRequested;

    /// <summary>Raised when the user typed something that is not usable; the window answers with <see cref="Show"/> to restore the boxes.</summary>
    public event Action? Rejected;

    /// <summary>Shows the kind the session really has, without raising <see cref="KindChanged"/>; the numeric boxes only make sense in Free.</summary>
    public void ShowKind(TransformKind kind)
    {
        _showing = true;
        try
        {
            KindBox.SelectedItem = kind;
            bool free = kind == TransformKind.Free;
            NumbersGrid.IsEnabled = free;
            FlipRow.IsEnabled = free;
            ResetShapeButton.IsEnabled = !free;
        }
        finally { _showing = false; }
    }

    private void OnKindChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_showing || !IsLoaded || KindBox.SelectedItem is not TransformKind kind) return;
        KindChanged?.Invoke(kind);
    }

    private void OnResetShape(object sender, RoutedEventArgs e) => ResetShapeRequested?.Invoke();

    public ResampleMode Mode => ModeBox.SelectedItem is ResampleMode mode ? mode : ResampleMode.Bilinear;

    /// <summary>Fills the boxes. <paramref name="parts"/> is null while the box is collapsed (nothing can be shown).</summary>
    public void Show(AffineParts? parts, (double X, double Y) pivot)
    {
        _showing = true;
        try
        {
            WidthBox.Text = parts is { } p ? TransformFields.Percent(p.ScaleX) : "";
            HeightBox.Text = parts is { } q ? TransformFields.Percent(q.ScaleY) : "";
            AngleBox.Text = parts is { } r ? TransformFields.Degrees(r.RotationDegrees) : "";
            SkewBox.Text = parts is { } s ? TransformFields.Degrees(TransformFields.SkewDegrees(s)) : "";
            PivotXBox.Text = TransformFields.Degrees(pivot.X);
            PivotYBox.Text = TransformFields.Degrees(pivot.Y);
            _snapshot = Snapshot();
        }
        finally { _showing = false; }
    }

    private string Snapshot() => $"{WidthBox.Text}|{HeightBox.Text}|{AngleBox.Text}|{SkewBox.Text}|{PivotXBox.Text}|{PivotYBox.Text}";

    private void OnFieldKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key is not (Key.Enter or Key.Return)) return;
        e.Handled = true;                      // Enter in a box confirms the box, not the whole transform
        CommitFields();
    }

    private void OnFieldLostFocus(object sender, RoutedEventArgs e) => CommitFields();

    private void CommitFields()
    {
        if (_showing || Snapshot() == _snapshot) return;
        string before = _snapshot;
        string[] old = before.Split('|');

        bool pivotChanged = old[4] != PivotXBox.Text || old[5] != PivotYBox.Text;
        bool partsChanged = old[0] != WidthBox.Text || old[1] != HeightBox.Text || old[2] != AngleBox.Text || old[3] != SkewBox.Text;

        if (partsChanged)
        {
            if (!TransformFields.TryParse(WidthBox.Text, HeightBox.Text, AngleBox.Text, SkewBox.Text, out AffineParts parts)) { Rejected?.Invoke(); return; }
            _snapshot = Snapshot();
            PartsEdited?.Invoke(parts);
        }

        if (pivotChanged)
        {
            if (!TransformFields.TryNumber(PivotXBox.Text, out double x) || !TransformFields.TryNumber(PivotYBox.Text, out double y)) { Rejected?.Invoke(); return; }
            _snapshot = Snapshot();
            PivotEdited?.Invoke(x, y);
        }
    }

    private void OnFlipH(object sender, RoutedEventArgs e) => FlipRequested?.Invoke(true);

    private void OnFlipV(object sender, RoutedEventArgs e) => FlipRequested?.Invoke(false);

    private void OnModeChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_showing || !IsLoaded) return;
        ModeChanged?.Invoke(Mode);
    }

    private void OnApply(object sender, RoutedEventArgs e) => CommitRequested?.Invoke();

    private void OnCancel(object sender, RoutedEventArgs e) => CancelRequested?.Invoke();
}
