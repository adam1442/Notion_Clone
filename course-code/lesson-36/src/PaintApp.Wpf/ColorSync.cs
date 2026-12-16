using System.Globalization;
using System.Windows.Controls;
using System.Windows.Media;
using ColorPicker;

namespace PaintApp.Wpf;

/// <summary>
/// Glue between a PixiEditor.ColorPicker <see cref="PortableColorPicker"/> (the small swatch that opens the full picker) and the hex text box a panel
/// already reads and writes ("#RRGGBBAA"). Every place in the app that needs a color uses the same package; the text box stays as the keyboard path.
/// </summary>
public static class ColorSync
{
    public static string ToHex(Color c) => $"#{c.R:X2}{c.G:X2}{c.B:X2}{c.A:X2}";

    /// <summary>#RRGGBB or #RRGGBBAA (the # is optional).</summary>
    public static bool TryParse(string? text, out Color color)
    {
        color = default;
        string t = (text ?? "").Trim().TrimStart('#');
        if (t.Length is not (6 or 8)) return false;
        if (!uint.TryParse(t, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out uint v)) return false;
        if (t.Length == 6) v = (v << 8) | 0xFF;
        color = Color.FromArgb((byte)v, (byte)(v >> 24), (byte)(v >> 16), (byte)(v >> 8));
        return true;
    }

    public static void Link(PortableColorPicker picker, TextBox box)
    {
        bool busy = false;
        picker.ColorChanged += (_, _) =>
        {
            if (busy) return;
            busy = true;
            box.Text = ToHex(picker.SelectedColor);
            busy = false;
        };
        box.TextChanged += (_, _) =>
        {
            if (busy || !TryParse(box.Text, out Color c)) return;
            busy = true;
            picker.SelectedColor = c;
            busy = false;
        };
    }
}
