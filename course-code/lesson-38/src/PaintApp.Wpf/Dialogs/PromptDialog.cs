using System.Windows;
using System.Windows.Controls;

namespace PaintApp.Wpf.Dialogs;

/// <summary>One text box and OK / Cancel, built in code (no XAML needed). Returns null when cancelled.</summary>
public static class PromptDialog
{
    public static string? Ask(Window? owner, string title, string label, string initial)
    {
        var box = new TextBox { Text = initial, Margin = new Thickness(0, 4, 0, 12), MinWidth = 260 };
        var ok = new Button { Content = "OK", IsDefault = true, Width = 80, Margin = new Thickness(0, 0, 8, 0) };
        var cancel = new Button { Content = "Cancel", IsCancel = true, Width = 80 };
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Children = { ok, cancel } };
        var panel = new StackPanel { Margin = new Thickness(16), Children = { new TextBlock { Text = label }, box, buttons } };
        var window = new Window
        {
            Title = title,
            Content = panel,
            Owner = owner,
            SizeToContent = SizeToContent.WidthAndHeight,
            ResizeMode = ResizeMode.NoResize,
            WindowStartupLocation = owner is null ? WindowStartupLocation.CenterScreen : WindowStartupLocation.CenterOwner,
            Background = (System.Windows.Media.Brush)Application.Current.FindResource("WindowBrush"),
        };
        ok.Click += (_, _) => window.DialogResult = true;
        box.SelectAll();
        box.Focus();
        return window.ShowDialog() == true ? box.Text : null;
    }
}
