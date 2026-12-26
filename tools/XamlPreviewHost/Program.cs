using System.Windows;
using XamlPreviewHost.Host;
using XamlPreviewHost.Util;

namespace XamlPreviewHost;

/// <summary>
/// Entry point. STA thread + WPF Dispatcher (Application.Run) is the render thread; a background reader thread
/// pumps framed JSON from stdin. No window is ever shown. Exits when stdin closes, on "shutdown", or on --selftest end.
///   XamlPreviewHost.exe               stdio protocol (see docs/XAML_PREVIEW_PROTOCOL.md)
///   XamlPreviewHost.exe --selftest    renders a built-in sample to selftest.png (+ selftest.json) and exits
///                                     [--out &lt;dir&gt;]  (also: Grid-shorthand polyfill render + font probe)
///   XamlPreviewHost.exe --diagnostics [--font "Name"]... [--out &lt;dir&gt;]   prints/writes the Preview Diagnostics report
/// </summary>
internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Log.Write("unhandled: " + e.ExceptionObject);
        TaskScheduler.UnobservedTaskException += (_, e) =>
        {
            Log.Write("unobserved task: " + e.Exception);
            e.SetObserved();
        };

        // Reflection catalog for the editor's XAML IntelliSense: no window, no protocol (see Host/CatalogDump.cs).
        if (args.Any(a => string.Equals(a, "--dump-catalog", StringComparison.OrdinalIgnoreCase)))
            return CatalogDump.Run(args);

        bool diag = args.Any(a => string.Equals(a, "--diagnostics", StringComparison.OrdinalIgnoreCase));
        var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
        app.DispatcherUnhandledException += (_, e) =>
        {
            Log.Write("dispatcher: " + e.Exception);
            e.Handled = true;
        };

        if (args.Any(a => string.Equals(a, "--selftest", StringComparison.OrdinalIgnoreCase)))
        {
            SelfTest.Begin(app, args);
            return app.Run();
        }

        if (diag)
        {
            SelfTest.BeginDiagnostics(app, args);
            return app.Run();
        }

        // Raw protocol streams first, then take the Console away from loaded project code.
        Stream input = Console.OpenStandardInput(), output = Console.OpenStandardOutput();
        ConsoleGuard.Apply();
        var server = new HostServer(app, input, output);
        server.Start();
        return app.Run();
    }
}
