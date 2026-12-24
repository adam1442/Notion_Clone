using System.Windows;
using System.Windows.Controls;

namespace Fixture.App.Controls;

/// <summary>A Button whose style (in a merged dictionary) binds a property that only exists in code.</summary>
public class Chip : Button
{
    public static readonly DependencyProperty CaptionProperty = DependencyProperty.Register(nameof(Caption), typeof(string), typeof(Chip));

    static Chip() => DefaultStyleKeyProperty.OverrideMetadata(typeof(Chip), new FrameworkPropertyMetadata(typeof(Chip)));

    public string? Caption { get => (string?)GetValue(CaptionProperty); set => SetValue(CaptionProperty, value); }
}
