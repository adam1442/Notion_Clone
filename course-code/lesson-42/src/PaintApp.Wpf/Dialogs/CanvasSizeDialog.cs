using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using PaintApp.Core.Canvas;
using PaintApp.Core.Geometry;

namespace PaintApp.Wpf.Dialogs;

/// <summary>Width, height and the nine anchor squares, built in code (lesson 37). Returns null when cancelled. Compiled on Linux, never run.</summary>
public static class CanvasSizeDialog
{
    public static (CanvasSize Size, CanvasAnchor Anchor)? Ask(Window? owner, CanvasSize current)
    {
        var width = new TextBox { Text = current.Width.ToString(CultureInfo.InvariantCulture), Width = 90 };
        var height = new TextBox { Text = current.Height.ToString(CultureInfo.InvariantCulture), Width = 90, Margin = new Thickness(12, 0, 0, 0) };
        var fields = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 4, 0, 10), Children = { width, new TextBlock { Text = "×", Margin = new Thickness(6, 0, 0, 0) }, height } };

        var grid = new UniformGrid { Columns = 3, Rows = 3, Width = 90, Height = 90, HorizontalAlignment = HorizontalAlignment.Left };
        var anchors = new RadioButton[9];
        for (int i = 0; i < 9; i++)
        {
            anchors[i] = new RadioButton { GroupName = "anchor", IsChecked = i == (int)CanvasAnchor.Center, ToolTip = ((CanvasAnchor)i).ToString(), Margin = new Thickness(6) };
            grid.Children.Add(anchors[i]);
        }

        var message = new TextBlock { Foreground = System.Windows.Media.Brushes.IndianRed, Margin = new Thickness(0, 8, 0, 0), TextWrapping = TextWrapping.Wrap, MaxWidth = 260 };
        var ok = new Button { Content = "OK", IsDefault = true, Width = 80, Margin = new Thickness(0, 0, 8, 0) };
        var cancel = new Button { Content = "Cancel", IsCancel = true, Width = 80 };
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 12, 0, 0), Children = { ok, cancel } };
        var panel = new StackPanel
        {
            Margin = new Thickness(16),
            Children =
            {
                new TextBlock { Text = $"Current: {current.Width} × {current.Height} px" },
                new TextBlock { Text = "New size (width × height, px):", Margin = new Thickness(0, 8, 0, 0) },
                fields,
                new TextBlock { Text = "Anchor (where the existing picture stays):" },
                grid,
                message,
                buttons,
            },
        };

        var window = new Window
        {
            Title = "Canvas size",
            Content = panel,
            Owner = owner,
            SizeToContent = SizeToContent.WidthAndHeight,
            ResizeMode = ResizeMode.NoResize,
            WindowStartupLocation = owner is null ? WindowStartupLocation.CenterScreen : WindowStartupLocation.CenterOwner,
            Background = (System.Windows.Media.Brush)Application.Current.FindResource("WindowBrush"),
        };

        (CanvasSize, CanvasAnchor)? result = null;
        ok.Click += (_, _) =>
        {
            if (!int.TryParse(width.Text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int w)
                || !int.TryParse(height.Text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int h)
                || !CanvasPlanner.IsAllowed(new CanvasSize(w, h)))
            {
                message.Text = $"Width and height must be whole numbers from 1 to {CanvasPlanner.MaxSide}.";
                return;
            }

            int index = Array.FindIndex(anchors, a => a.IsChecked == true);
            result = (new CanvasSize(w, h), (CanvasAnchor)Math.Max(index, 0));
            window.DialogResult = true;
        };

        width.SelectAll();
        width.Focus();
        return window.ShowDialog() == true ? result : null;
    }
}
