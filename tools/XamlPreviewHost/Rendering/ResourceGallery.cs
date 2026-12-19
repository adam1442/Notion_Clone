using System.Collections;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

namespace XamlPreviewHost.Rendering;

/// <summary>What a ResourceDictionary document (or App.xaml) "looks like": one row per entry, swatches for brushes/colors.</summary>
internal static class ResourceGallery
{
    private const int MaxRows = 150;
    private const int MaxDepth = 3;

    public static FrameworkElement Build(ResourceDictionary rd, Brush foreground)
    {
        var rows = new List<(string Key, object? Value)>();
        Collect(rd, rows, 0);
        bool more = rows.Count > MaxRows;
        if (more) rows.RemoveRange(MaxRows, rows.Count - MaxRows);

        var panel = new StackPanel { Margin = new Thickness(12), FlowDirection = FlowDirection.LeftToRight };
        panel.Children.Add(new TextBlock
        {
            Text = "ResourceDictionary — " + rows.Count + (more ? "+" : "") + " entries",
            FontWeight = FontWeights.SemiBold,
            FontSize = 14,
            Margin = new Thickness(0, 0, 0, 8),
            Foreground = foreground,
        });

        foreach (var (key, value) in rows)
        {
            var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 2, 0, 2) };
            Brush? swatch = value switch
            {
                Brush b => b,
                Color c => new SolidColorBrush(c),
                _ => null,
            };
            row.Children.Add(new Border
            {
                Width = 30,
                Height = 18,
                Margin = new Thickness(0, 0, 10, 0),
                Background = swatch,
                BorderBrush = Brushes.Gray,
                BorderThickness = new Thickness(swatch == null ? 0 : 1),
                CornerRadius = new CornerRadius(2),
            });
            row.Children.Add(new TextBlock
            {
                Text = key + "   ·   " + Describe(value),
                FontSize = 12,
                Foreground = foreground,
                VerticalAlignment = VerticalAlignment.Center,
            });
            panel.Children.Add(row);
        }
        return panel;
    }

    private static void Collect(ResourceDictionary rd, List<(string, object?)> rows, int depth)
    {
        if (depth < MaxDepth)
            foreach (var m in rd.MergedDictionaries)
                Collect(m, rows, depth + 1);

        foreach (object key in rd.Keys)
        {
            if (rows.Count > MaxRows) return;
            object? value;
            try { value = rd[key]; }
            catch (Exception e) { value = e; }
            rows.Add((key is Type t ? "{x:Type " + t.Name + "}" : key.ToString() ?? "?", value));
        }
    }

    private static string Describe(object? v) => v switch
    {
        null => "null",
        SolidColorBrush sb => "SolidColorBrush " + sb.Color,
        Color c => "Color " + c,
        Style st => "Style" + (st.TargetType != null ? " (" + st.TargetType.Name + ")" : ""),
        string s => "string \"" + (s.Length > 40 ? s.Substring(0, 40) + "…" : s) + "\"",
        IEnumerable and not string => v.GetType().Name,
        Exception e => "error: " + e.GetType().Name,
        _ => v.GetType().Name,
    };
}
