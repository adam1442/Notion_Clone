using System.Windows;
using System.Windows.Controls;

namespace Fixture.App.Controls;

/// <summary>Has no visuals of its own: its size comes only from Themes/Generic.xaml.</summary>
public class Badge : Control
{
    static Badge()
    {
        // Project code that uses the Console must not break the preview host's stdio protocol (see previewHost.e2e.ts).
        System.Console.WriteLine("fixture: Badge loaded");
        _ = System.Console.ReadLine();
        DefaultStyleKeyProperty.OverrideMetadata(typeof(Badge), new FrameworkPropertyMetadata(typeof(Badge)));
    }
}
