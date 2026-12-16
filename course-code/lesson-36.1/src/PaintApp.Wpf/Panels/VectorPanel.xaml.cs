using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Geometry;
using PaintApp.Core.Selection;
using PaintApp.Core.Vector;

namespace PaintApp.Wpf.Panels;

/// <summary>
/// Vector shape list and style (lesson 23). Compiled on Linux, never run. Like the other panels it does not own anything:
/// the main window sets <see cref="Editor"/>, <see cref="CanvasSize"/> and <see cref="RasterizeRequested"/>; each button calls ONE editor method,
/// so undo and redo work without this class knowing about them.
/// </summary>
public partial class VectorPanel : UserControl
{
    private VectorSceneEditor? _editor;

    public VectorPanel()
    {
        InitializeComponent();
        ColorSync.Link(FillPicker, FillBox);
        ColorSync.Link(StrokePicker, StrokeBox);
    }

    public CanvasSize CanvasSize { get; set; } = new(1024, 768);

    /// <summary>The host paints the scene into the active layer (<c>VectorRenderer.Commit</c>) and then decides whether to delete the objects.</summary>
    public event Action? RasterizeRequested;

    public VectorSceneEditor? Editor
    {
        get => _editor;
        set
        {
            if (_editor is not null) _editor.Changed -= Refresh;
            _editor = value;
            if (_editor is not null) _editor.Changed += Refresh;
            Refresh();
        }
    }

    private VectorObject? Selected => ShapeList.SelectedItem as VectorObject;

    private void Refresh()
    {
        Guid? keep = Selected?.Id;
        ShapeList.ItemsSource = null;
        ShapeList.ItemsSource = _editor?.Scene.Objects.Reverse().ToList();       // top of the z-order first, like a layer panel
        if (keep is Guid id) ShapeList.SelectedItem = _editor?.Scene.Find(id);
    }

    private void OnSelected(object sender, SelectionChangedEventArgs e)
    {
        if (Selected is not VectorObject o) return;
        FillBox.Text = o.Style.Fill is VectorColor f ? Hex(f) : "";
        StrokeBox.Text = o.Style.Stroke is VectorColor s ? Hex(s) : "";
        WidthBox.Text = o.Style.StrokeWidth.ToString(CultureInfo.InvariantCulture);
        MiterBox.Text = o.Style.MiterLimit.ToString(CultureInfo.InvariantCulture);
        DashBox.Text = o.Style.Dash is null ? "" : string.Join(' ', o.Style.Dash.Select(v => v.ToString(CultureInfo.InvariantCulture)));
        CapBox.SelectedIndex = (int)o.Style.Cap;
        JoinBox.SelectedIndex = (int)o.Style.Join;
        EvenOddBox.IsChecked = o.Style.FillRule == FillRule.EvenOdd;
    }

    private void OnAdd(object sender, RoutedEventArgs e)
    {
        if (_editor is null || !TryReadStyle(out VectorStyle? style) || style is null) return;
        float cx = CanvasSize.Width / 2f, cy = CanvasSize.Height / 2f, r = MathF.Min(CanvasSize.Width, CanvasSize.Height) / 4f;
        string name = ((ComboBoxItem)KindBox.SelectedItem).Content?.ToString() ?? "Shape";
        VectorPath path = KindBox.SelectedIndex switch
        {
            0 => ShapeFactory.Rectangle(cx - r, cy - r * 0.7f, r * 2, r * 1.4f),
            1 => ShapeFactory.RoundedRectangle(cx - r, cy - r * 0.7f, r * 2, r * 1.4f, r * 0.3f, r * 0.3f),
            2 => ShapeFactory.Ellipse(cx, cy, r, r * 0.7f),
            3 => ShapeFactory.RegularPolygon(cx, cy, r, 6),
            4 => ShapeFactory.Star(cx, cy, r, r * 0.45f, 5),
            _ => ShapeFactory.Line(cx - r, cy, cx + r, cy),
        };
        _editor.Add(VectorObject.Create(name, path, style));
        Message.Text = "";
    }

    private void OnApply(object sender, RoutedEventArgs e)
    {
        if (_editor is null || Selected is not VectorObject o || !TryReadStyle(out VectorStyle? style) || style is null) return;
        _editor.Update(o.Id, x => x with { Style = style }, "Change shape style");
    }

    private void OnDelete(object sender, RoutedEventArgs e)
    {
        if (_editor is not null && Selected is VectorObject o) _editor.Remove(o.Id);
    }

    private void OnRasterize(object sender, RoutedEventArgs e) => RasterizeRequested?.Invoke();

    private bool TryReadStyle(out VectorStyle? style)
    {
        style = null;
        if (!TryColor(FillBox.Text, out VectorColor? fill) || !TryColor(StrokeBox.Text, out VectorColor? stroke))
        {
            Message.Text = "Colors must look like #RRGGBB or #RRGGBBAA.";
            return false;
        }
        if (!float.TryParse(WidthBox.Text, NumberStyles.Float, CultureInfo.InvariantCulture, out float width) || width < 0f ||
            !float.TryParse(MiterBox.Text, NumberStyles.Float, CultureInfo.InvariantCulture, out float miter) || miter < 1f)
        {
            Message.Text = "Width must be 0 or more and the miter limit 1 or more.";
            return false;
        }

        float[]? dash = null;
        if (!string.IsNullOrWhiteSpace(DashBox.Text))
        {
            var parts = DashBox.Text.Split([' ', ',', ';'], StringSplitOptions.RemoveEmptyEntries);
            dash = new float[parts.Length];
            for (int i = 0; i < parts.Length; i++)
            {
                if (!float.TryParse(parts[i], NumberStyles.Float, CultureInfo.InvariantCulture, out dash[i]) || dash[i] < 0f)
                {
                    Message.Text = "Dash lengths must be numbers of 0 or more.";
                    return false;
                }
            }
        }

        style = new VectorStyle
        {
            Fill = fill,
            Stroke = stroke,
            StrokeWidth = width,
            Cap = (LineCap)Math.Max(CapBox.SelectedIndex, 0),
            Join = (LineJoin)Math.Max(JoinBox.SelectedIndex, 0),
            MiterLimit = miter,
            Dash = dash,
            FillRule = EvenOddBox.IsChecked == true ? FillRule.EvenOdd : FillRule.NonZero,
        };
        Message.Text = "";
        return true;
    }

    private static string Hex(VectorColor c) => $"#{c.R:X2}{c.G:X2}{c.B:X2}{c.A:X2}";

    /// <summary>Empty text = "none" (ok = true, color = null).</summary>
    private static bool TryColor(string text, out VectorColor? color)
    {
        color = null;
        text = text.Trim();
        if (text.Length == 0) return true;
        if (text[0] == '#') text = text[1..];
        if (text.Length is not (6 or 8) || !uint.TryParse(text, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out uint v)) return false;
        if (text.Length == 6) v = (v << 8) | 0xFF;
        color = new VectorColor((byte)(v >> 24), (byte)(v >> 16), (byte)(v >> 8), (byte)v);
        return true;
    }
}
