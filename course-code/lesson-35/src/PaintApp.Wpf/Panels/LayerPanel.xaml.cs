using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Compositing;
using PaintApp.Core.Layers;

namespace PaintApp.Wpf.Panels;

/// <summary>One row of the list. The list shows the TOP layer first, so the order is reversed.</summary>
public sealed record LayerRow(Layer Layer, string Name, bool Visible);

public partial class LayerPanel : UserControl
{
    private LayerEditor? _editor;
    private Action<Layer, Layer>? _mergeDown;
    private bool _refreshing;

    public LayerPanel()
    {
        InitializeComponent();
        BlendBox.ItemsSource = Enum.GetValues<BlendMode>();
    }

    /// <param name="editor">All changes go through it, so every one of them is undoable.</param>
    /// <param name="mergeDown">Merge needs pixels: the window passes <c>CpuLayerMerge</c> or a GPU version. Arguments: (top, below).</param>
    public void Bind(LayerEditor editor, Action<Layer, Layer>? mergeDown = null)
    {
        _editor = editor;
        _mergeDown = mergeDown;
        editor.Stack.Changed += Refresh;
        Refresh();
    }

    private LayerStack? Stack => _editor?.Stack;

    private void Refresh()
    {
        if (Stack is null) return;
        _refreshing = true;
        LayerList.ItemsSource = Stack.Layers.Reverse().Select(l => new LayerRow(l, l.Name, l.Visible)).ToList();
        LayerList.SelectedItem = ((IEnumerable<LayerRow>)LayerList.ItemsSource).FirstOrDefault(r => ReferenceEquals(r.Layer, Stack.Active));
        OpacitySlider.Value = Stack.Active?.Opacity ?? 1f;
        BlendBox.SelectedItem = Stack.Active?.BlendMode ?? BlendMode.Normal;
        _refreshing = false;
    }

    private void OnSelected(object sender, SelectionChangedEventArgs e)
    {
        if (_refreshing || Stack is null || LayerList.SelectedItem is not LayerRow row) return;
        Stack.Activate(row.Layer);
    }

    private void OnAdd(object sender, RoutedEventArgs e) => _editor?.AddLayer();

    private void OnDuplicate(object sender, RoutedEventArgs e)
    {
        if (_editor is { Stack.Active: { } active }) _editor.Duplicate(active);
    }

    private void OnUp(object sender, RoutedEventArgs e)
    {
        if (_editor is { Stack.Active: { } active }) _editor.MoveUp(active);
    }

    private void OnDown(object sender, RoutedEventArgs e)
    {
        if (_editor is { Stack.Active: { } active }) _editor.MoveDown(active);
    }

    private void OnDelete(object sender, RoutedEventArgs e)
    {
        if (_editor is { Stack.Active: { } active }) _editor.Delete(active);
    }

    private void OnMerge(object sender, RoutedEventArgs e)
    {
        if (Stack is not { Active: { } top } stack) return;
        int index = stack.IndexOf(top);
        if (index > 0) _mergeDown?.Invoke(top, stack[index - 1]);
    }

    private void OnVisibleClicked(object sender, RoutedEventArgs e)
    {
        if (_editor is not null && sender is CheckBox { Tag: Layer layer } box) _editor.SetVisible(layer, box.IsChecked == true);
    }

    /// <summary>One history step per slider drag (not one per mouse move): the value is committed on release.</summary>
    private void OnBlendChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_refreshing || _editor is not { Stack.Active: { } active } || BlendBox.SelectedItem is not BlendMode mode) return;
        _editor.SetBlendMode(active, mode);
    }

    private void OnOpacityCommitted(object sender, RoutedEventArgs e)
    {
        if (_refreshing || _editor is not { Stack.Active: { } active }) return;
        _editor.SetOpacity(active, (float)OpacitySlider.Value);
    }
}
