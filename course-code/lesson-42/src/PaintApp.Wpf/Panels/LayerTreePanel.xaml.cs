using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using PaintApp.Core.Compositing;
using PaintApp.Core.Documents;
using PaintApp.Core.Layers;

namespace PaintApp.Wpf.Panels;

/// <summary>One line of the layer list: the node and how deep it is nested (top of the drawing order first).</summary>
public sealed record TreeRow(ILayerNode Node, int Depth, bool IsArtboard)
{
    public string Name => Node.Name;
    public bool Visible => Node.Visible;
    public string Glyph => IsArtboard ? "▤" : Node is LayerGroup ? "📁" : "▫";
    public string MaskMark => Node.Mask is null ? "" : "◧";
    public string LockMark => Node is Layer { Locked: true } ? "🔒" : "";
    public Thickness Indent => new(Depth * 14, 0, 0, 0);
}

/// <summary>
/// The layer tree: add / delete / reorder layers and groups, visibility, lock, opacity, blend mode, mask, rename.
/// Every change goes through <see cref="LayerTreeEditor"/> (one undo step each). COMPILED, NOT RUN on Windows.
/// </summary>
public partial class LayerTreePanel : UserControl
{
    private PaintDocument? _document;
    private LayerTreeEditor? _editor;
    private bool _refreshing;

    public LayerTreePanel()
    {
        InitializeComponent();
        BlendBox.ItemsSource = Enum.GetValues<BlendMode>();
    }

    /// <summary>Something that changes how the picture looks (visibility, opacity, order…): the window must recomposite.</summary>
    public event Action? PictureChanged;

    /// <summary>The active layer or group changed.</summary>
    public event Action? ActiveChanged;

    public ILayerNode? Active => _document?.Tree.Nodes().FirstOrDefault(n => n.Id == _document.ActiveNodeId);

    public void Bind(PaintDocument document, LayerTreeEditor editor)
    {
        _document = document;
        _editor = editor;
        Refresh();
    }

    public void Refresh()
    {
        if (_document is null) return;
        _refreshing = true;
        var rows = new List<TreeRow>();
        Walk(_document.Tree.Root, 0, rows);
        List.ItemsSource = rows;
        TreeRow? active = rows.FirstOrDefault(r => r.Node.Id == _document.ActiveNodeId);
        List.SelectedItem = active;
        SyncSliders(active?.Node);
        _refreshing = false;
    }

    private void Walk(LayerGroup group, int depth, List<TreeRow> rows)
    {
        for (int i = group.Children.Count - 1; i >= 0; i--)   // children[0] is the bottom; the list shows the top first
        {
            ILayerNode node = group.Children[i];
            rows.Add(new TreeRow(node, depth, node is LayerGroup g && _document!.Artboards.Find(g.Id) is not null));
            if (node is LayerGroup child) Walk(child, depth + 1, rows);
        }
    }

    private void SyncSliders(ILayerNode? node)
    {
        OpacitySlider.IsEnabled = BlendBox.IsEnabled = node is not null;
        if (node is null) return;
        OpacitySlider.Value = node.Opacity;
        OpacityLabel.Text = $"{node.Opacity:P0}";
        BlendBox.SelectedItem = node.BlendMode;
    }

    private void Commit(bool pictureChanged = true)
    {
        Refresh();
        if (pictureChanged) PictureChanged?.Invoke();
    }

    private void OnSelected(object sender, SelectionChangedEventArgs e)
    {
        if (_refreshing || _document is null || List.SelectedItem is not TreeRow row) return;
        _document.ActiveNodeId = row.Node.Id;
        SyncSliders(row.Node);
        ActiveChanged?.Invoke();
    }

    private (LayerGroup Parent, int Index) InsertionPoint()
    {
        ILayerNode? active = Active;
        if (active is LayerGroup g) return (g, g.Children.Count);                         // into the active group, on top
        LayerGroup parent = (active is null ? null : _document!.Tree.ParentOf(active)) ?? _document!.Tree.Root;
        int index = active is null ? parent.Children.Count : IndexOf(parent, active) + 1; // just above the active layer
        return (parent, index);
    }

    private static int IndexOf(LayerGroup parent, ILayerNode node)
    {
        for (int i = 0; i < parent.Children.Count; i++)
            if (ReferenceEquals(parent.Children[i], node)) return i;
        return -1;
    }

    private void OnAddLayer(object sender, RoutedEventArgs e)
    {
        if (_editor is null || _document is null) return;
        (LayerGroup parent, int index) = InsertionPoint();
        Layer layer = _editor.AddLayer(parent, index);
        _document.ActiveNodeId = layer.Id;
        Commit();
        ActiveChanged?.Invoke();
    }

    private void OnAddGroup(object sender, RoutedEventArgs e)
    {
        if (_editor is null || _document is null) return;
        (LayerGroup parent, int index) = InsertionPoint();
        LayerGroup group = _editor.AddGroup(parent, index);
        _document.ActiveNodeId = group.Id;
        Commit();
        ActiveChanged?.Invoke();
    }

    private void OnGroupSelected(object sender, RoutedEventArgs e)
    {
        if (_editor is null || _document is null || Active is not { } node) return;
        LayerGroup? group = _editor.Group([node]);
        if (group is null) return;
        _document.ActiveNodeId = group.Id;
        Commit();
        ActiveChanged?.Invoke();
    }

    private void OnUngroup(object sender, RoutedEventArgs e)
    {
        if (_editor is null || Active is not LayerGroup group) return;
        if (_editor.Ungroup(group)) Commit();
    }

    private void OnDelete(object sender, RoutedEventArgs e)
    {
        if (_editor is null || _document is null || Active is not { } node) return;
        if (!_editor.Delete(node)) return;
        _document.ActiveNodeId = _document.Tree.Layers().LastOrDefault()?.Id;
        Commit();
        ActiveChanged?.Invoke();
    }

    private void OnUp(object sender, RoutedEventArgs e) => Shift(+1);

    private void OnDown(object sender, RoutedEventArgs e) => Shift(-1);

    private void Shift(int direction)
    {
        if (_editor is null || _document is null || Active is not { } node) return;
        LayerGroup? parent = _document.Tree.ParentOf(node);
        if (parent is null) return;
        int target = IndexOf(parent, node) + direction;                  // +1 = toward the top of the drawing order
        if (target < 0 || target >= parent.Children.Count) return;
        if (_editor.Move(node, parent, target)) Commit();
    }

    private void OnToggleMask(object sender, RoutedEventArgs e)
    {
        if (_editor is null || Active is not { } node) return;
        if (node.Mask is null) _editor.AddMask(node);
        else _editor.RemoveMask(node);
        Commit();
    }

    private void OnVisibleClicked(object sender, RoutedEventArgs e)
    {
        if (_editor is null || sender is not CheckBox { Tag: ILayerNode node } box) return;
        _editor.SetVisible(node, box.IsChecked == true);
        Commit();
    }

    private void OnRename(object sender, MouseButtonEventArgs e)
    {
        if (_editor is null || Active is not { } node) return;
        string? name = Dialogs.PromptDialog.Ask(Window.GetWindow(this), "Rename", "Name", node.Name);
        if (string.IsNullOrWhiteSpace(name)) return;
        _editor.Rename(node, name.Trim());
        Commit(pictureChanged: false);
    }

    private void OnOpacityDragging(object sender, RoutedPropertyChangedEventArgs<double> e) =>
        OpacityLabel.Text = $"{OpacitySlider.Value:P0}";

    private void OnOpacityCommitted(object sender, RoutedEventArgs e)
    {
        if (_refreshing || _editor is null || Active is not { } node) return;
        if (Math.Abs(node.Opacity - OpacitySlider.Value) < 0.0005) return;
        _editor.SetOpacity(node, (float)OpacitySlider.Value);
        Commit();
    }

    private void OnBlendChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_refreshing || _editor is null || Active is not { } node || BlendBox.SelectedItem is not BlendMode mode) return;
        if (node.BlendMode == mode) return;
        _editor.SetBlendMode(node, mode);
        Commit();
    }
}
