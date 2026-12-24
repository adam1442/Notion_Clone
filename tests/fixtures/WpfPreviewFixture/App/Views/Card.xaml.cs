using System.Windows;

namespace Fixture.App.Views;

public partial class Card : System.Windows.Controls.UserControl
{
    public static readonly DependencyProperty CaptionProperty = DependencyProperty.Register(nameof(Caption), typeof(string), typeof(Card));

    public Card() => InitializeComponent();

    public string? Caption { get => (string?)GetValue(CaptionProperty); set => SetValue(CaptionProperty, value); }

    private void OnLoaded(object sender, RoutedEventArgs e) { }
}
