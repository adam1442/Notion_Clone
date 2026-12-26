namespace ProfilerHost.Core.Heap.Wpf;

/// <summary>Every sentence a finding shows. Wording rule: never claim a certain leak.</summary>
internal static class RuleText
{
    private static HeapFinding Make(string id, string title, string severity, string confidence, IReadOnlyList<FindingEvidence> evidence,
        string what, string why, string fix, string code, string? source, string falsePositives) =>
        new(id, title, severity, confidence, true, evidence, what, why, fix, code, source, falsePositives);

    private static string Objects(int count, string type) => count == 1 ? $"1 `{type}` object is" : $"{count} `{type}` objects are";

    public static HeapFinding EventHandler(string type, string full, int count, int closed, string confidence, string severity, FindingEvidence evidence) => Make(
        "wpf.event-handler", $"Suspected event handler leak: {type}", severity, confidence, [evidence],
        $"{Objects(count, type)} kept in memory by an event subscription on something that lives longer.",
        "An event holds a reference to every subscriber. Until you unsubscribe, the subscriber and everything it references stay in memory.",
        "Unsubscribe with -= when the object is done (Closed, Unloaded or Dispose), or use a weak event.",
        "public MainWindow()\n{\n    InitializeComponent();\n    ThemeService.Changed += OnThemeChanged;\n}\n\nprotected override void OnClosed(EventArgs e)\n{\n    ThemeService.Changed -= OnThemeChanged; // without this the window stays in memory\n    base.OnClosed(e);\n}",
        full, "The subscriber is meant to live as long as the application (a main window, a singleton service).");

    public static HeapFinding Timer(string type, string full, int count, string confidence, FindingEvidence evidence) => Make(
        "wpf.timer", $"Suspected timer leak: {type}", "warning", confidence, [evidence],
        $"{Objects(count, type)} kept alive by a timer.",
        "A running timer is held by the runtime, and the timer holds its callback and the object behind it.",
        "Stop or dispose the timer when the window or view model is closed.",
        "private readonly DispatcherTimer _timer = new() { Interval = TimeSpan.FromSeconds(1) };\n\nprotected override void OnClosed(EventArgs e)\n{\n    _timer.Stop();\n    _timer.Tick -= OnTick;\n    base.OnClosed(e);\n}",
        full, "The timer belongs to an object that is still in use.");

    public static HeapFinding StaticReference(string type, string full, int count, bool database, string confidence, string severity, FindingEvidence evidence) => Make(
        "wpf.static-reference", $"Suspected leak: {type} held by a static field", severity, confidence, [evidence],
        $"{Objects(count, type)} referenced from a static field.",
        database
            ? "A DbContext keeps every entity it has loaded. A static one grows for as long as the app runs and is not thread-safe."
            : "Static fields live until the app closes, so what they reference is never released.",
        database ? "Create a DbContext per unit of work and dispose it." : "Set the field to null (or remove the item from the static list) when you no longer need it.",
        database
            ? "using var db = new AppDbContext(); // short-lived\nvar orders = db.Orders.ToList();"
            : "static readonly List<EditorWindow> Open = new();\n\nwindow.Closed += (_, _) => Open.Remove(window);",
        full, "An intentional singleton or cache.");

    public static HeapFinding WindowsNotReleased(string type, string full, int count, bool closed, string confidence, FindingEvidence evidence) => Make(
        "wpf.windows-not-released", $"Suspected: {type} is not released", "high", confidence, [evidence],
        closed ? $"{Objects(count, type)} still in memory although the window was closed." : $"There are {count} more `{type}` objects than in the earlier snapshot.",
        "Each one keeps its whole visual tree and data, so memory grows every time the user opens it.",
        "Follow the retention path: it shows what still references the object. Remove that reference when the window closes.",
        "window.Closed += (_, _) =>\n{\n    service.Changed -= window.OnChanged;\n    openWindows.Remove(window);\n};",
        full, "Hidden (not closed) windows, cached pages or views, or a snapshot taken right after closing.");

    public static HeapFinding ValueChanged(string type, string full, int count, FindingEvidence evidence) => Make(
        "wpf.add-value-changed", $"Suspected AddValueChanged leak: {type}", "warning", "medium", [evidence],
        $"{Objects(count, type)} kept alive by a PropertyDescriptor value-changed handler.",
        "PropertyDescriptor.AddValueChanged stores the handler in a static table that is never cleaned automatically.",
        "Call RemoveValueChanged when done, or use a binding instead.",
        "var descriptor = DependencyPropertyDescriptor.FromProperty(TextBox.TextProperty, typeof(TextBox));\nLoaded += (_, _) => descriptor.AddValueChanged(box, OnTextChanged);\nUnloaded += (_, _) => descriptor.RemoveValueChanged(box, OnTextChanged);",
        full, "The handler is removed later, when the control is unloaded.");

    public static HeapFinding CollectionView(string type, string full, int count, FindingEvidence evidence) => Make(
        "wpf.collection-view", $"Suspected: {type} kept by a collection view", "info", "low", [evidence],
        $"{Objects(count, type)} held through a collection view that is reachable from a static field.",
        "WPF creates and caches a view for each bound list; a long-lived list keeps its view and items.",
        "Clear the list, or create a CollectionViewSource owned by the window instead of a static one.",
        "var view = new CollectionViewSource { Source = items }.View; // dies with its owner",
        full, "The list is meant to live as long as the application.");

    public static HeapFinding LargeCollection(string type, string full, long items, string what, FindingEvidence evidence) => Make(
        "wpf.large-collection", $"Suspected: large {type} held by a static field", "warning", "low", [evidence],
        $"A {type} with {items} {what} is kept by a static field or a singleton.",
        "It is never released, and if items are only added it grows until the app runs out of memory.",
        "Remove items you no longer need, limit the size of the cache, or load pages of data.",
        "while (history.Count > 500) history.RemoveAt(0);",
        full, "A cache or catalogue with a fixed size that the app really needs.");

    public static HeapFinding Images(string type, string full, int count, FindingEvidence evidence) => Make(
        "wpf.large-images", $"Suspected: many images in memory ({type})", "info", "low", [evidence],
        $"{count} `{type}` objects are alive.",
        "Image pixels are native memory: this snapshot does not include them, and they are usually far larger than the objects shown.",
        "Decode images at the size you show them and release the ones that are not visible.",
        "var image = new BitmapImage();\nimage.BeginInit();\nimage.UriSource = uri;\nimage.DecodePixelWidth = 120;\nimage.CacheOption = BitmapCacheOption.OnLoad;\nimage.EndInit();\nimage.Freeze();",
        full, "Many small icons.");

    public static HeapFinding DuplicateStrings(string wasted, IReadOnlyList<FindingEvidence> evidence) => Make(
        "dotnet.duplicate-strings", "Many identical strings", "info", "medium", evidence,
        $"About {wasted} are used by extra copies of strings with the same text.",
        "Each copy takes its own memory.",
        "Reuse one instance for values that repeat (statuses, category names), for example with a small dictionary or string.Intern.",
        "name = string.Intern(name); // only for a limited set of repeated values",
        null, "Short-lived copies, or long strings compared only by their first 65 536 characters.");

    public static HeapFinding Finalizers(int count, IReadOnlyList<FindingEvidence> evidence) => Make(
        "dotnet.finalizer-backlog", "Suspected finalizer backlog", "warning", "medium", evidence,
        $"{count} objects are waiting for their finalizer.",
        "They cannot be freed until the finalizer thread has run them. A slow or blocked finalizer makes memory grow.",
        "Dispose objects yourself (using) so the finalizer is not needed, and keep finalizers short.",
        "using var stream = File.OpenRead(path);",
        null, "A burst of objects that the finalizer is still working through.");

    public static HeapFinding Disposables(string type, string full, int count, FindingEvidence evidence) => Make(
        "dotnet.disposables", $"Suspected: many {type} objects alive", "warning", "low", [evidence],
        $"{count} `{type}` objects are alive.",
        "They hold connections, file handles or native memory until disposed.",
        type == "HttpClient" ? "Create one HttpClient and reuse it." : "Dispose each one as soon as you are done with it.",
        type == "HttpClient" ? "private static readonly HttpClient Http = new();" : "using var connection = new SqlConnection(text);",
        full, "A pool, or a server that really has this many open at once.");
}
