using System.Windows;
using System.Windows.Controls;
using ProfilerPlayground.Scenarios;

namespace ProfilerPlayground;

public partial class MainWindow : Window
{
    public MainWindow()
    {
        InitializeComponent();
        Scenarios.ItemsSource = ScenarioList.All;
    }

    private async void OnRun(object sender, RoutedEventArgs e)
    {
        var button = (Button)sender;
        var scenario = (Scenario)button.DataContext;
        var fix = ((StackPanel)button.Parent).Children.OfType<CheckBox>().First().IsChecked == true;
        Scenarios.IsEnabled = false;
        Status.Text = $"Running: {scenario.Title}{(fix ? " (fixed)" : "")}…";
        await scenario.Run(fix);
        Status.Text = $"Finished: {scenario.Title}. Stop the recording and read the results.";
        Scenarios.IsEnabled = true;
    }
}
