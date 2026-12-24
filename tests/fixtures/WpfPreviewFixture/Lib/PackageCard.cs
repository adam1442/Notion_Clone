using System.Windows.Controls;
using CommunityToolkit.Mvvm.ComponentModel;

namespace Fixture.Lib;

public sealed class CardModel : ObservableObject
{
    public string Title => "From a NuGet dependency";
}

public sealed class PackageCard : UserControl
{
    public PackageCard() => Content = new TextBlock { Text = new CardModel().Title, Height = 24 };
}
