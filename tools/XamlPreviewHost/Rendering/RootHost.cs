using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;

namespace XamlPreviewHost.Rendering;

internal sealed class RenderFailure : Exception
{
    public RenderFailure(string kind, string message) : base(message) => Kind = kind;
    public string Kind { get; }
}

/// <summary>The element that is measured, arranged and captured, plus what must be released afterwards.</summary>
internal sealed class HostRoot : IDisposable
{
    public Border Outer = null!;
    public string RootType = "";
    /// <summary>Layout size in DIPs from the document itself (null = measure the content).</summary>
    public double? W;
    public double? H;
    public ResourceDictionary? Private;
    public Action? Cleanup;

    public void Dispose()
    {
        try { Cleanup?.Invoke(); } catch { /* best effort */ }
        try { Private?.MergedDictionaries.Clear(); } catch { /* best effort */ }
        try { Outer.Child = null; } catch { /* best effort */ }
    }
}

/// <summary>
/// Hosts whatever XamlReader returned in a sized Border. A Window is never shown: its Content is moved into the host
/// (Window.Resources, DataContext, Background, fonts, FlowDirection, Language and Padding are carried over).
/// </summary>
internal static class RootHost
{
    private const double DefaultWindowWidth = 800;
    private const double DefaultWindowHeight = 450;

    public static HostRoot Create(object root, ResourceDictionary priv, PreprocessResult pre, Brush galleryForeground, List<string> warnings)
    {
        var outer = new Border { Resources = priv };
        var host = new HostRoot { Outer = outer, Private = priv, RootType = root.GetType().Name };

        switch (root)
        {
            case Window w:
            {
                object? content = w.Content;
                w.Content = null;
                outer.Child = new ContentPresenter { Content = content, Resources = w.Resources };
                outer.Background = w.Background ?? SystemColors.WindowBrush;
                CopyInherited(outer, w);
                outer.Padding = w.Padding;
                bool autoW = w.SizeToContent is SizeToContent.Width or SizeToContent.WidthAndHeight;
                bool autoH = w.SizeToContent is SizeToContent.Height or SizeToContent.WidthAndHeight;
                host.W = autoW ? null : Dim(w.Width) ?? pre.DesignWidth ?? DefaultWindowWidth;
                host.H = autoH ? null : Dim(w.Height) ?? pre.DesignHeight ?? DefaultWindowHeight;
                host.Cleanup = () =>
                {
                    try { w.Close(); } catch { /* never shown */ }
                };
                break;
            }
            case Page p:
            {
                object? content = p.Content;
                p.Content = null;
                outer.Child = new ContentPresenter { Content = content, Resources = p.Resources };
                outer.Background = p.Background;
                CopyInherited(outer, p);
                host.W = Dim(p.WindowWidth) ?? Dim(p.Width) ?? pre.DesignWidth;
                host.H = Dim(p.WindowHeight) ?? Dim(p.Height) ?? pre.DesignHeight;
                break;
            }
            case ResourceDictionary rd:
            {
                outer.Child = ResourceGallery.Build(rd, galleryForeground);
                host.W = pre.DesignWidth ?? 480;
                break;
            }
            case DataTemplate dt:
            {
                outer.Child = new ContentPresenter { ContentTemplate = dt, Content = new object() };
                host.W = pre.DesignWidth;
                host.H = pre.DesignHeight;
                warnings.Add("DataTemplate roots are rendered with an empty data object (bindings show nothing).");
                break;
            }
            case FrameworkElement fe:
            {
                outer.Child = fe;
                host.W = double.IsNaN(fe.Width) ? pre.DesignWidth : null;
                host.H = double.IsNaN(fe.Height) ? pre.DesignHeight : null;
                break;
            }
            default:
                throw new RenderFailure("unsupported",
                    "A root element of type '" + root.GetType().Name + "' cannot be previewed. " +
                    "Supported roots: Window, Page, UserControl, any control/panel, ResourceDictionary, DataTemplate, Application (its resources).");
        }
        return host;
    }

    private static double? Dim(double v) => double.IsNaN(v) || double.IsInfinity(v) || v <= 0 ? null : v;

    private static void CopyInherited(Border target, FrameworkElement source)
    {
        TextElement.SetFontFamily(target, TextElement.GetFontFamily(source));
        TextElement.SetFontSize(target, TextElement.GetFontSize(source));
        TextElement.SetFontWeight(target, TextElement.GetFontWeight(source));
        TextElement.SetFontStyle(target, TextElement.GetFontStyle(source));
        TextElement.SetFontStretch(target, TextElement.GetFontStretch(source));
        var fg = TextElement.GetForeground(source);
        if (fg != null) TextElement.SetForeground(target, fg);
        target.FlowDirection = source.FlowDirection;
        target.Language = source.Language;
        if (source.ReadLocalValue(FrameworkElement.DataContextProperty) != DependencyProperty.UnsetValue)
            target.DataContext = source.DataContext;
    }
}
