/**
 * Demo WPF project (`src/WpfDemo`) used by the XAML project intelligence: toolkit view model, models, converter, merged dictionaries,
 * a UserControl with a DataTemplate, a file-scoped and a block-scoped namespace, Persian strings and member names.
 * Also the fixture set of `#/dev/xaml-project`.
 */
const NS = {
  p: 'http://schemas.microsoft.com/winfx/2006/xaml/presentation',
  x: 'http://schemas.microsoft.com/winfx/2006/xaml',
  d: 'http://schemas.microsoft.com/expression/blend/2008',
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
};

export const WPF_SAMPLE_FILES: Record<string, string> = {
  'src/WpfDemo/WpfDemo.csproj': `<Project Sdk="Microsoft.NET.Sdk">

  <PropertyGroup>
    <OutputType>WinExe</OutputType>
    <TargetFramework>net8.0-windows</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <UseWPF>true</UseWPF>
  </PropertyGroup>

  <ItemGroup>
    <PackageReference Include="CommunityToolkit.Mvvm" Version="8.2.2" />
  </ItemGroup>

</Project>
`,
  'src/WpfDemo/App.xaml': `<Application x:Class="WpfDemo.App"
             xmlns="${NS.p}"
             xmlns:x="${NS.x}"
             StartupUri="MainWindow.xaml">
    <Application.Resources>
        <ResourceDictionary>
            <ResourceDictionary.MergedDictionaries>
                <ResourceDictionary Source="Resources/Colors.xaml" />
                <ResourceDictionary Source="/Resources/Styles.xaml" />
            </ResourceDictionary.MergedDictionaries>
        </ResourceDictionary>
    </Application.Resources>
</Application>
`,
  'src/WpfDemo/App.xaml.cs': `using System.Windows;

namespace WpfDemo;

public partial class App : Application
{
}
`,
  'src/WpfDemo/MainWindow.xaml': `<Window x:Class="WpfDemo.MainWindow"
        xmlns="${NS.p}"
        xmlns:x="${NS.x}"
        xmlns:d="${NS.d}"
        xmlns:mc="${NS.mc}"
        xmlns:vm="clr-namespace:WpfDemo.ViewModels"
        xmlns:conv="clr-namespace:WpfDemo.Converters"
        mc:Ignorable="d"
        d:DataContext="{d:DesignInstance Type=vm:MainViewModel, IsDesignTimeCreatable=True}"
        Title="{Binding Title}" Height="480" Width="760" FlowDirection="RightToLeft">
    <Window.Resources>
        <conv:BoolToVisibilityConverter x:Key="BoolToVis" />
    </Window.Resources>
    <DockPanel Margin="{StaticResource PagePadding}" Background="{StaticResource WindowBackgroundBrush}">
        <StackPanel DockPanel.Dock="Top" Orientation="Horizontal">
            <Button x:Name="SaveButton" Content="ذخیره" Command="{Binding SaveCommand}" Click="SaveButton_Click" />
            <Button Content="بارگذاری" Command="{Binding LoadCommand}" />
            <TextBlock Text="{Binding نام}" Style="{StaticResource TitleText}" />
            <ProgressBar Width="80" IsIndeterminate="True" Visibility="{Binding IsBusy, Converter={StaticResource BoolToVis}}" />
        </StackPanel>
        <ListView ItemsSource="{Binding Customers}" SelectedItem="{Binding SelectedCustomer}">
            <ListView.ItemTemplate>
                <DataTemplate>
                    <StackPanel Orientation="Horizontal">
                        <TextBlock Text="{Binding Name}" FontWeight="Bold" />
                        <TextBlock Text="{Binding Address.City}" Margin="8,0,0,0" />
                    </StackPanel>
                </DataTemplate>
            </ListView.ItemTemplate>
        </ListView>
    </DockPanel>
</Window>
`,
  'src/WpfDemo/MainWindow.xaml.cs': `using System.Windows;
using WpfDemo.ViewModels;

namespace WpfDemo;

public partial class MainWindow : Window
{
    public MainWindow()
    {
        InitializeComponent();
        DataContext = new MainViewModel();
    }

    private void SaveButton_Click(object sender, RoutedEventArgs e)
    {
        MessageBox.Show("ذخیره شد");
    }
}
`,
  'src/WpfDemo/ViewModels/MainViewModel.cs': `using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using WpfDemo.Models;

namespace WpfDemo.ViewModels;

/// <summary>مدل نمای پنجره اصلی (Main window view model).</summary>
public partial class MainViewModel : ObservableObject
{
    /// <summary>Window title.</summary>
    [ObservableProperty] private string _title = "مدیریت مشتریان";
    [ObservableProperty] private bool _isBusy;
    [ObservableProperty] private Customer? _selectedCustomer;
    [ObservableProperty] private string _نام = "کاربر";

    public ObservableCollection<Customer> Customers { get; } = new()
    {
        new Customer { Name = "علی رضایی", Age = 34, IsActive = true, Address = new Address { City = "تهران", Street = "ولیعصر" } },
        new Customer { Name = "Sara Ahmadi", Age = 29, IsActive = false, Address = new Address { City = "Shiraz", Street = "Zand" } },
    };

    [RelayCommand]
    private void Save()
    {
    }

    [RelayCommand]
    private async Task LoadAsync()
    {
        IsBusy = true;
        await Task.Delay(300);
        IsBusy = false;
    }

    [RelayCommand(CanExecute = nameof(CanDelete))]
    private void Delete(Customer? customer) => Customers.Remove(customer!);

    private bool CanDelete(Customer? customer) => customer is not null;
}
`,
  'src/WpfDemo/Models/Customer.cs': `namespace WpfDemo.Models;

public class Address
{
    public string City { get; set; } = "";
    public string Street { get; set; } = "";
}

/// <summary>A customer.</summary>
public class Customer
{
    /// <summary>Full name.</summary>
    public string Name { get; set; } = "";
    public int Age { get; set; }
    public bool IsActive { get; set; }
    public Address? Address { get; set; }
    public string نامخانوادگی { get; set; } = "";
}
`,
  'src/WpfDemo/Converters/BoolToVisibilityConverter.cs': `using System.Globalization;
using System.Windows;
using System.Windows.Data;

namespace WpfDemo.Converters;

public class BoolToVisibilityConverter : IValueConverter
{
    public object Convert(object value, Type targetType, object parameter, CultureInfo culture) => value is true ? Visibility.Visible : Visibility.Collapsed;

    public object ConvertBack(object value, Type targetType, object parameter, CultureInfo culture) => value is Visibility.Visible;
}
`,
  'src/WpfDemo/Resources/Colors.xaml': `<ResourceDictionary xmlns="${NS.p}"
                    xmlns:x="${NS.x}">
    <Color x:Key="AccentColor">#FF3574F0</Color>
    <SolidColorBrush x:Key="AccentBrush" Color="{StaticResource AccentColor}" />
    <SolidColorBrush x:Key="WindowBackgroundBrush" Color="#FF2B2D30" />
    <SolidColorBrush x:Key="DangerBrush" Color="#FFD9534F" />
</ResourceDictionary>
`,
  'src/WpfDemo/Resources/Styles.xaml': `<ResourceDictionary xmlns="${NS.p}"
                    xmlns:x="${NS.x}"
                    xmlns:sys="clr-namespace:System;assembly=mscorlib">
    <ResourceDictionary.MergedDictionaries>
        <ResourceDictionary Source="Colors.xaml" />
    </ResourceDictionary.MergedDictionaries>

    <sys:Double x:Key="BaseFontSize">14</sys:Double>
    <Thickness x:Key="PagePadding">12</Thickness>

    <Style x:Key="TitleText" TargetType="TextBlock">
        <Setter Property="FontSize" Value="{StaticResource BaseFontSize}" />
        <Setter Property="Foreground" Value="{StaticResource AccentBrush}" />
    </Style>
</ResourceDictionary>
`,
  'src/WpfDemo/Views/CustomerView.xaml': `<UserControl x:Class="WpfDemo.Views.CustomerView"
             xmlns="${NS.p}"
             xmlns:x="${NS.x}"
             xmlns:d="${NS.d}"
             xmlns:mc="${NS.mc}"
             xmlns:models="clr-namespace:WpfDemo.Models"
             mc:Ignorable="d"
             d:DataContext="{d:DesignInstance Type=models:Customer}"
             d:DesignHeight="200" d:DesignWidth="320">
    <UserControl.Resources>
        <DataTemplate x:Key="AddressTemplate" DataType="{x:Type models:Address}">
            <TextBlock Text="{Binding Street}" />
        </DataTemplate>
    </UserControl.Resources>
    <StackPanel>
        <TextBlock Text="{Binding Name}" Style="{StaticResource TitleText}" />
        <TextBlock Text="{Binding Age}" />
        <ContentControl Content="{Binding Address}" ContentTemplate="{StaticResource AddressTemplate}" />
        <Button x:Name="CloseButton" Content="بستن" Click="CloseButton_Click" />
    </StackPanel>
</UserControl>
`,
  'src/WpfDemo/Views/CustomerView.xaml.cs': `using System.Windows;
using System.Windows.Controls;

namespace WpfDemo.Views
{
    public partial class CustomerView : UserControl
    {
        public CustomerView()
        {
            InitializeComponent();
        }

        private void CloseButton_Click(object sender, RoutedEventArgs e)
        {
        }
    }
}
`,
};
