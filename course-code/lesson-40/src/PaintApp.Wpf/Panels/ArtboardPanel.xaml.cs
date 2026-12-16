using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Artboards;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;

namespace PaintApp.Wpf.Panels;

/// <summary>
/// Artboard list and properties (lesson 22). Compiled on Linux, never run. Like the other panels it does not own the document:
/// the main window sets <see cref="Document"/> and <see cref="Editor"/> (and sets them again when a file is opened), and every
/// button calls ONE editor method, so undo, redo and the dirty flag work without this class knowing about them.
/// </summary>
public partial class ArtboardPanel : UserControl
{
    private PaintDocument? _document;

    public ArtboardPanel()
    {
        InitializeComponent();
        ColorSync.Link(BackgroundPicker, BackgroundBox);
    }

    public ArtboardEditor? Editor { get; set; }

    /// <summary>Lesson 37: the panel only asks; the main window decides (it also owns the vector shapes and the mirror axis that a canvas change must respect).</summary>
    public event Action? AddFreeRequested;

    public event Action? FitCanvasRequested;

    public string Notice
    {
        set => Message.Text = value;
    }

    /// <summary>Size a new free board gets: the selected board's size, else 512 × 512.</summary>
    public (int Width, int Height) SuggestedSize => Selected is { } b ? (b.Bounds.Width, b.Bounds.Height) : (512, 512);

    private void OnAddFree(object sender, RoutedEventArgs e) => AddFreeRequested?.Invoke();

    private void OnFitCanvas(object sender, RoutedEventArgs e) => FitCanvasRequested?.Invoke();

    public PaintDocument? Document
    {
        get => _document;
        set
        {
            if (_document is not null) _document.Artboards.Changed -= Refresh;
            _document = value;
            if (_document is not null) _document.Artboards.Changed += Refresh;
            Refresh();
        }
    }

    private Artboard? Selected => BoardList.SelectedItem as Artboard;

    private void Refresh()
    {
        Artboard? keep = Selected;
        BoardList.ItemsSource = null;
        BoardList.ItemsSource = _document?.Artboards.Active.Reverse().ToList();   // top of the drawing order first, like the Layers panel
        if (keep is not null && BoardList.Items.Contains(keep)) BoardList.SelectedItem = keep;
    }

    private void OnSelected(object sender, SelectionChangedEventArgs e)
    {
        if (Selected is not { } b) return;
        NameBox.Text = b.Name;
        XBox.Text = b.Bounds.X.ToString(CultureInfo.InvariantCulture);
        YBox.Text = b.Bounds.Y.ToString(CultureInfo.InvariantCulture);
        WBox.Text = b.Bounds.Width.ToString(CultureInfo.InvariantCulture);
        HBox.Text = b.Bounds.Height.ToString(CultureInfo.InvariantCulture);
        BackgroundBox.Text = b.Background.IsTransparent ? "" : b.Background.ToHex();
        LockedBox.IsChecked = b.Locked;
    }

    private void OnAdd(object sender, RoutedEventArgs e)
    {
        if (Editor is null || _document is null) return;
        int w = Math.Min(512, _document.Size.Width);
        int h = Math.Min(512, _document.Size.Height);
        Message.Text = Editor.Add(new PixelRect(0, 0, w, h)) is null ? "The rectangle is outside the canvas." : "";
    }

    private void OnDelete(object sender, RoutedEventArgs e)
    {
        if (Editor is null || Selected is not { } b) return;
        Message.Text = Editor.Remove(b) ? "" : "The document must keep at least one layer outside this artboard.";
    }

    private void OnArrange(object sender, RoutedEventArgs e)
    {
        if (Editor is null || _document is null) return;
        Message.Text = Editor.Arrange(gap: 32, wrapWidth: _document.Size.Width - 64) ? "" : "Cannot arrange: a board is locked or the result does not fit the canvas.";
    }

    private void OnApply(object sender, RoutedEventArgs e)
    {
        if (Editor is null || Selected is not { } b) return;
        if (!TryInt(XBox, out int x) || !TryInt(YBox, out int y) || !TryInt(WBox, out int w) || !TryInt(HBox, out int h))
        {
            Message.Text = "X, Y, width and height must be whole numbers.";
            return;
        }

        ArtboardBackground background = ArtboardBackground.Transparent;
        string text = BackgroundBox.Text.Trim();
        if (text.Length > 0 && !ArtboardBackground.TryParseHex(text, out background))
        {
            Message.Text = "Background must look like #RRGGBBAA.";
            return;
        }

        // Each call is its own undo step; a form that applies several fields at once is a good exercise (a composite command).
        Editor.Rename(b, NameBox.Text);
        Editor.SetLocked(b, LockedBox.IsChecked == true);
        Editor.SetBackground(b, background);
        bool moved = Editor.Resize(b, new PixelRect(x, y, w, h));
        Message.Text = moved || b.Bounds == new PixelRect(x, y, w, h) || b.Locked ? "" : "The new rectangle was refused.";
    }

    private static bool TryInt(TextBox box, out int value) =>
        int.TryParse(box.Text, NumberStyles.Integer, CultureInfo.InvariantCulture, out value);
}
