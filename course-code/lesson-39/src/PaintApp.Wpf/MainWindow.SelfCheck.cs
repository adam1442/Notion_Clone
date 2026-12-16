using System.Diagnostics;
using System.Text;
using System.Windows;
using PaintApp.Core.Diagnostics;

namespace PaintApp.Wpf;

/// <summary>Lesson 35b: Help menu. Plain message boxes on purpose: no new XAML to get wrong, and the full text is also written to a file you can send back.</summary>
public partial class MainWindow
{
    private async void OnSelfCheck(object sender, RoutedEventArgs e)
    {
        SettleWorker();                                              // a stroke still on the worker must not race the dialog
        SelfCheckReport report = await Task.Run(() => SelfCheck.Run(_surfaces));   // the checks use their own surfaces, never the open document
        string path = WriteTemp("paintapp-selfcheck.txt", report.ToText() + Environment.NewLine + ManualChecklist.ToMarkdown());
        MessageBox.Show(this, report.ToText() + Environment.NewLine + "Full report and manual checklist:" + Environment.NewLine + path,
            "Self-check", MessageBoxButton.OK, report.AllPassed ? MessageBoxImage.Information : MessageBoxImage.Warning);
    }

    private void OnSurfaceInfo(object sender, RoutedEventArgs e)
    {
        SettleWorker();
        MessageBox.Show(this, SurfaceInfo.Describe(_surfaces, ActiveLayer()?.Surface), "Surface info", MessageBoxButton.OK, MessageBoxImage.Information);
    }

    private void OnWindowsChecklist(object sender, RoutedEventArgs e)
    {
        string path = WriteTemp("paintapp-checklist.md", ManualChecklist.ToMarkdown());
        try { Process.Start(new ProcessStartInfo(path) { UseShellExecute = true }); }
        catch (Exception ex) { MessageBox.Show(this, "Could not open the file automatically (" + ex.Message + "). It is here:" + Environment.NewLine + path, "Windows checklist"); }
    }

    private static string WriteTemp(string name, string text)
    {
        string path = System.IO.Path.Combine(System.IO.Path.GetTempPath(), name);
        System.IO.File.WriteAllText(path, text, new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));
        return path;
    }
}
