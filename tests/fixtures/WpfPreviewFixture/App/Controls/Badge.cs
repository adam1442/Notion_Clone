using System.Windows;
using System.Windows.Controls;

namespace Fixture.App.Controls;

/// <summary>Has no visuals of its own: its size comes only from Themes/Generic.xaml.</summary>
public class Badge : Control
{
    static Badge() => DefaultStyleKeyProperty.OverrideMetadata(typeof(Badge), new FrameworkPropertyMetadata(typeof(Badge)));
}
