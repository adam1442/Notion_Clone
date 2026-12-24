using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;

namespace XamlPreviewHost.Rendering;

/// <summary>
/// The preprocessor turns <c>&lt;local:Card/&gt;</c> (type not loaded) into the framework base element carrying
/// <c>kkp:SourceExpansion.Token</c> (ancestor chain ending in the type). When that element is initialized — also inside templates —
/// the control's XAML (UserControl) or default style (custom control) is applied from source. Nothing of the project is executed.
/// The element keeps the Uid of the usage site; expanded content has none, so clicks select the usage.
/// </summary>
public static class SourceExpansion
{
    public static readonly DependencyProperty TokenProperty =
        DependencyProperty.RegisterAttached("Token", typeof(string), typeof(SourceExpansion), new PropertyMetadata(null, OnToken));

    internal static readonly DependencyProperty TypeNameProperty =
        DependencyProperty.RegisterAttached("TypeName", typeof(string), typeof(SourceExpansion));

    public static string? GetToken(DependencyObject o) => (string?)o.GetValue(TokenProperty);
    public static void SetToken(DependencyObject o, string? value) => o.SetValue(TokenProperty, value);

    /// <summary>Name of the project type this element stands for (element list of the response).</summary>
    internal static string? TypeNameOf(DependencyObject o) => (string?)o.GetValue(TypeNameProperty);

    /// <summary>State of the running render; only the dispatcher thread uses it.</summary>
    internal static SourceContext? Current;

    private static void OnToken(DependencyObject o, DependencyPropertyChangedEventArgs e)
    {
        if (o is not FrameworkElement fe || e.NewValue is not string token || Current is not { } ctx) return;
        if (fe.IsInitialized) ctx.Expand(fe, token);
        else fe.Initialized += (_, _) => ctx.Expand(fe, token);
    }
}

internal sealed class SourceContext
{
    public required SourceCatalog Catalog;
    public required TypeResolver Resolver;
    public required ResourceDictionary AppResources;
    public required PreprocessOptions Template;
    public required ResourceLoader.Session Resources;
    public required List<string> Warnings;
    public required bool Restrictive;

    public readonly HashSet<string> Files = new(StringComparer.OrdinalIgnoreCase);
    public readonly HashSet<PlaceholderInfo> Placeholders = new();
    public readonly ExpansionBudget Budget = new();
    private readonly Dictionary<string, ResourceDictionary?> themes = new(StringComparer.OrdinalIgnoreCase);

    public void Warn(string message)
    {
        if (!Warnings.Contains(message)) Warnings.Add(message);
    }

    public void Expand(FrameworkElement fe, string token)
    {
        var chain = token.Split(ExpansionLimits.ChainSeparator);
        var type = Catalog.ById(chain[^1]);
        if (type == null) return;
        fe.SetValue(SourceExpansion.TokenProperty, null); // Initialized is raised once; never expand twice
        fe.SetValue(SourceExpansion.TypeNameProperty, type.SimpleName);
        Files.Add(type.File);
        try
        {
            if (type.IsControl) ApplyTheme(fe, type, chain);
            else LoadUserControl(fe, type, chain);
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            Fail(fe, type, "unreadable", e.Message);
        }
    }

    private void Fail(FrameworkElement fe, SourceTypeInfo type, string reason, string message)
    {
        Placeholders.Add(new PlaceholderInfo(type.SimpleName, reason));
        Warn("'" + type.SimpleName + "' is shown as a placeholder: " + message);
        var box = new Border
        {
            BorderBrush = Brushes.IndianRed, BorderThickness = new Thickness(1), MinWidth = 24, MinHeight = 16,
            Background = new SolidColorBrush(Color.FromArgb(0x22, 0xD0, 0x40, 0x40)),
            Child = new TextBlock { Text = type.SimpleName, Foreground = Brushes.IndianRed, Margin = new Thickness(2) },
        };
        if (fe is ContentControl cc && cc.ReadLocalValue(ContentControl.ContentProperty) == DependencyProperty.UnsetValue) cc.Content = box;
    }

    // ------------------------------------------------------------------ UserControl

    private static readonly DependencyProperty[] LayoutProperties =
    {
        FrameworkElement.WidthProperty, FrameworkElement.HeightProperty, FrameworkElement.MinWidthProperty, FrameworkElement.MinHeightProperty,
        FrameworkElement.MaxWidthProperty, FrameworkElement.MaxHeightProperty, FrameworkElement.MarginProperty,
        FrameworkElement.HorizontalAlignmentProperty, FrameworkElement.VerticalAlignmentProperty,
    };

    private static readonly DependencyProperty[] AppearanceProperties =
    {
        Control.BackgroundProperty, Control.ForegroundProperty, Control.PaddingProperty,
        Control.FontFamilyProperty, Control.FontSizeProperty, Control.FontWeightProperty,
    };

    private void LoadUserControl(FrameworkElement fe, SourceTypeInfo type, string[] chain)
    {
        // content written at the usage site replaces the control's own content, as at run time
        if (fe is not ContentControl host || host.ReadLocalValue(ContentControl.ContentProperty) != DependencyProperty.UnsetValue) return;
        var (root, own) = Load(type.File, type, chain, theme: false);
        if (root is not FrameworkElement inner || inner is Window)
        {
            if (root != null) Fail(fe, type, "unreadable", "the root of " + Path.GetFileName(type.File) + " cannot be hosted.");
            else Fail(fe, type, "unreadable", Path.GetFileName(type.File) + " could not be loaded.");
            return;
        }
        if (own != null) inner.Resources.MergedDictionaries.Add(own);
        // Usage and root are ONE object at run time: usage-site values win, the root's layout values move to the outer element.
        foreach (var p in LayoutProperties)
        {
            object local = inner.ReadLocalValue(p);
            if (local == DependencyProperty.UnsetValue) continue;
            if (host.ReadLocalValue(p) == DependencyProperty.UnsetValue) host.SetValue(p, inner.GetValue(p));
            inner.ClearValue(p);
        }
        foreach (var p in AppearanceProperties)
            if (host.ReadLocalValue(p) != DependencyProperty.UnsetValue && inner is Control) inner.ClearValue(p);
        host.Content = inner;
    }

    // ------------------------------------------------------------------ custom control

    private void ApplyTheme(FrameworkElement fe, SourceTypeInfo type, string[] chain)
    {
        ResourceDictionary? theme = null;
        if (type.Theme != null)
        {
            Files.Add(type.Theme);
            string key = type.Theme + "\n" + string.Join(ExpansionLimits.ChainSeparator, chain);
            if (!themes.TryGetValue(key, out theme))
            {
                themes[key] = null; // a control inside its own theme file must not load it recursively
                var (root, own) = Load(type.Theme, type, chain, theme: true);
                if (root is ResourceDictionary rd)
                {
                    theme = new ResourceDictionary();
                    if (own != null) theme.MergedDictionaries.Add(own);
                    theme.MergedDictionaries.Add(rd);
                }
                themes[key] = theme;
            }
        }
        if (theme?[ThemeRewriter.KeyPrefix + type.Type] is Style style)
        {
            fe.Resources.MergedDictionaries.Add(theme);
            if (fe.ReadLocalValue(FrameworkElement.StyleProperty) == DependencyProperty.UnsetValue) fe.Style = style;
            return;
        }
        // Button, CheckBox, … still look like their base class; a bare Control/ContentControl would be invisible
        bool bare = fe.GetType() == typeof(Control) || fe.GetType() == typeof(ContentControl) || fe.GetType() == typeof(ItemsControl) || fe.GetType() == typeof(UserControl);
        bool filled = fe is ContentControl { HasContent: true } or ItemsControl { HasItems: true };
        if (bare && !filled)
        {
            Placeholders.Add(new PlaceholderInfo(type.SimpleName, "noStyle"));
            Warn("'" + type.SimpleName + "' has no default style in Themes/Generic.xaml that the preview can use.");
            fe.MinWidth = Math.Max(fe.MinWidth, 24);
            fe.MinHeight = Math.Max(fe.MinHeight, 16);
            var border = new FrameworkElementFactory(typeof(Border));
            border.SetValue(Border.BorderBrushProperty, Brushes.IndianRed);
            border.SetValue(Border.BorderThicknessProperty, new Thickness(1));
            border.SetValue(Border.BackgroundProperty, new SolidColorBrush(Color.FromArgb(0x22, 0xD0, 0x40, 0x40)));
            var text = new FrameworkElementFactory(typeof(TextBlock));
            text.SetValue(TextBlock.TextProperty, type.SimpleName);
            text.SetValue(TextBlock.ForegroundProperty, Brushes.IndianRed);
            border.AppendChild(text);
            ((Control)fe).Template = new ControlTemplate(fe.GetType()) { VisualTree = border };
        }
        else if (!bare) Warn("'" + type.SimpleName + "' has no default style in Themes/Generic.xaml; it looks like its base class " + fe.GetType().Name + ".");
    }

    public bool HasProperty(string baseName, string property) =>
        Resolver.Resolve(TypeResolver.PresentationNs, baseName) is { } t && t.GetProperties().Any(p => p.Name == property);

    // ------------------------------------------------------------------ loading

    /// <summary>One project XAML file + its merged dictionaries (returned separately: they belong to the loaded object).</summary>
    private (object? Root, ResourceDictionary? Merged) Load(string file, SourceTypeInfo type, string[] chain, bool theme)
    {
        var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var merged = new ResourceDictionary();
        bool added = false;
        var app = Application.Current.Resources.MergedDictionaries;
        // templates instantiate during layout, after the renderer removed the parse-time application scope
        if (!app.Contains(AppResources)) { app.Add(AppResources); added = true; }
        app.Add(merged);
        try
        {
            var root = LoadFile(file, type, chain, theme, merged, visited, 0);
            return (root, merged.MergedDictionaries.Count > 0 ? merged : null);
        }
        finally
        {
            app.Remove(merged);
            if (added) app.Remove(AppResources);
        }
    }

    private object? LoadFile(string file, SourceTypeInfo type, string[] chain, bool theme, ResourceDictionary merged, HashSet<string> visited, int depth)
    {
        string name = Path.GetFileName(file);
        if (!visited.Add(file) || depth > ExpansionLimits.MaxDepth) return null;
        Files.Add(file);
        string? text = Catalog.Read(file, out var error);
        if (text == null)
        {
            Warn(name + " was not read: " + error + ".");
            return null;
        }
        if (!Budget.TryTake(text.Length))
        {
            Placeholders.Add(new PlaceholderInfo(type.SimpleName, "size"));
            Warn("Too many user controls in one preview; '" + type.SimpleName + "' was not expanded.");
            return null;
        }
        if (theme)
        {
            var dropped = new HashSet<string>();
            text = ThemeRewriter.Rewrite(text,
                (uri, local) => Catalog.Find(uri, local, type.Root) is { IsControl: true } t ? new ThemeRewriter.Target(t.Type, SourceHost.BaseName(Resolver, t.Base)) : null,
                HasProperty, dropped);
            if (dropped.Count > 0) Warn(name + ": not applied in a source preview: " + string.Join(", ", dropped.Order()) + ".");
        }

        var opts = Template.ForSource(chain, type.Root);
        var local = new List<string>();
        string dir = Path.GetDirectoryName(Path.GetFullPath(file))!;
        var outcome = XamlLoader.Load(text, opts, Resolver, new PathResolver(dir, type.Root), new Uri(Path.GetFullPath(file)),
            pre =>
            {
                foreach (var r in pre.DictionaryRefs)
                    if (LoadFile(r, type, chain, theme, merged, visited, depth + 1) is ResourceDictionary rd && !merged.MergedDictionaries.Contains(rd))
                        merged.MergedDictionaries.Add(rd);
            },
            local, Restrictive);
        foreach (var w in local) Warn(name + ": " + w);
        if (outcome.Error != null) Warn(name + (outcome.Error.Line is { } line ? "(" + line + ")" : "") + ": " + outcome.Error.Message);
        return outcome.Root;
    }
}

/// <summary>The framework element that stands in for a source type.</summary>
internal static class SourceHost
{
    public static string BaseName(TypeResolver tr, string? name)
    {
        var t = name == null ? null : tr.Resolve(TypeResolver.PresentationNs, name);
        if (t != null && typeof(System.Windows.Controls.Panel).IsAssignableFrom(t) && t.IsAbstract) return "Grid";
        return t != null && !t.IsAbstract && typeof(FrameworkElement).IsAssignableFrom(t) && !typeof(Window).IsAssignableFrom(t)
            && t.GetConstructor(Type.EmptyTypes) != null ? name! : "Control";
    }

    public static (string Name, Type Type) For(TypeResolver tr, SourceTypeInfo type)
    {
        string name = type.IsControl ? BaseName(tr, type.Base) : "UserControl";
        return (name, tr.Resolve(TypeResolver.PresentationNs, name) ?? typeof(Control));
    }

    public static bool AcceptsContent(Type t) => Attribute.IsDefined(t, typeof(ContentPropertyAttribute), true);
}
