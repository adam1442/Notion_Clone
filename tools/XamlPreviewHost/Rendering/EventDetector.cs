using System.Reflection;
using System.Windows;

namespace XamlPreviewHost.Rendering;

/// <summary>
/// Decides whether an XAML attribute is an event hookup (Click="OnClick", Mouse.MouseEnter="...") by reflecting on the
/// element type. Falls back to a list of well-known event names when the type cannot be resolved.
/// Event handlers must be removed: there is no code-behind, so the parser could not bind them.
/// </summary>
internal static class EventDetector
{
    private static readonly HashSet<string> Known = new(StringComparer.Ordinal)
    {
        "Click", "DoubleClick", "Loaded", "Unloaded", "Initialized", "Closing", "Closed", "ContentRendered", "Activated",
        "Deactivated", "StateChanged", "LocationChanged", "SourceInitialized", "MouseDown", "MouseUp", "MouseMove",
        "MouseEnter", "MouseLeave", "MouseWheel", "MouseDoubleClick", "MouseLeftButtonDown", "MouseLeftButtonUp",
        "MouseRightButtonDown", "MouseRightButtonUp", "PreviewMouseDown", "PreviewMouseUp", "PreviewMouseMove",
        "PreviewMouseWheel", "PreviewMouseLeftButtonDown", "PreviewMouseLeftButtonUp", "PreviewMouseRightButtonDown",
        "PreviewMouseRightButtonUp", "KeyDown", "KeyUp", "PreviewKeyDown", "PreviewKeyUp", "TextInput",
        "PreviewTextInput", "TextChanged", "SelectionChanged", "SelectedItemChanged", "Checked", "Unchecked",
        "Indeterminate", "GotFocus", "LostFocus", "GotKeyboardFocus", "LostKeyboardFocus", "PreviewGotKeyboardFocus",
        "PreviewLostKeyboardFocus", "SizeChanged", "ValueChanged", "DragEnter", "DragLeave", "DragOver", "Drop",
        "PreviewDragEnter", "PreviewDragOver", "PreviewDrop", "ContextMenuOpening", "ContextMenuClosing",
        "ToolTipOpening", "ToolTipClosing", "Opened", "DropDownOpened", "DropDownClosed", "Expanded", "Collapsed",
        "Navigated", "Navigating", "LoadCompleted", "TargetUpdated", "SourceUpdated", "ScrollChanged", "Scroll",
        "CellEditEnding", "RowEditEnding", "AutoGeneratingColumn", "Sorting", "Executed", "CanExecute",
        "PreviewExecuted", "PreviewCanExecute", "ManipulationStarting", "TouchDown", "TouchUp", "TouchMove",
        "IsEnabledChanged", "IsVisibleChanged", "DataContextChanged", "LayoutUpdated", "RequestNavigate",
    };

    private static readonly Dictionary<(Type, string), bool> Cache = new();

    /// <param name="elementType">Resolved type of the element carrying the attribute (may be null).</param>
    /// <param name="ownerType">For "Owner.Event" attributes the resolved owner type (may be null).</param>
    /// <param name="name">Attribute local name, e.g. "Click" or "Mouse.MouseEnter".</param>
    public static bool IsEvent(Type? elementType, Type? ownerType, string name)
    {
        int dot = name.IndexOf('.');
        if (dot >= 0)
        {
            string ev = name.Substring(dot + 1);
            return ownerType == null ? Known.Contains(ev) : HasEvent(ownerType, ev);
        }
        return elementType == null ? Known.Contains(name) : HasEvent(elementType, name);
    }

    private static bool HasEvent(Type t, string ev)
    {
        if (Cache.TryGetValue((t, ev), out var cached)) return cached;
        bool result = false;
        try
        {
            const BindingFlags all = BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static | BindingFlags.FlattenHierarchy;
            bool clrEvent = t.GetEvent(ev, all) != null;
            bool property = t.GetProperty(ev, all) != null;
            bool routedField = t.GetField(ev + "Event", all)?.FieldType == typeof(RoutedEvent);
            bool addHandler = t.GetMethod("Add" + ev + "Handler", BindingFlags.Public | BindingFlags.Static) != null;
            result = (clrEvent && !property) || routedField || addHandler;
        }
        catch
        {
            result = Known.Contains(ev);
        }
        Cache[(t, ev)] = result;
        return result;
    }
}
