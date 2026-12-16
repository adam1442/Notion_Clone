using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
using PaintApp.Core.Brushes;
using PaintApp.Core.Presets;

namespace PaintApp.Wpf.Panels;

public sealed record PresetItem(string Name, string Category, BrushSettings Brush, ImageSource Preview);

public partial class PresetPanel : UserControl
{
    private const int PreviewWidth = 240, PreviewHeight = 64;

    private readonly PresetLibrary _library = new();
    private Func<BrushSettings> _currentBrush = () => new BrushSettings();
    private Action<BrushSettings> _apply = _ => { };
    private bool _refreshing;

    private static string Folder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "PaintApp", "presets");

    public PresetPanel() => InitializeComponent();

    /// <summary>The main window gives the panel a way to read the current brush and a way to switch to a chosen one (for example through <c>BrushSelector.Select</c>).</summary>
    public void Bind(Func<BrushSettings> currentBrush, Action<BrushSettings> apply)
    {
        _currentBrush = currentBrush;
        _apply = apply;
        _library.LoadFrom(Folder);
        Refresh(null);
    }

    private string? Category => CategoryBox.Text is { Length: > 0 } text ? text : null;

    private void Refresh(string? category)
    {
        _refreshing = true;
        CategoryBox.ItemsSource = _library.Categories;
        CategoryBox.Text = category ?? _library.Categories.FirstOrDefault() ?? PresetLibrary.DefaultCategory;
        PresetList.ItemsSource = _library.InCategory(CategoryBox.Text).Select(p => new PresetItem(p.Name, p.Category, p.Brush, Thumbnail(p.Brush))).ToList();
        _refreshing = false;
    }

    private static ImageSource Thumbnail(BrushSettings brush)
    {
        byte[] rgba = PresetPreview.RenderRgba(brush, PreviewWidth, PreviewHeight);
        for (int i = 0; i < rgba.Length; i += 4) (rgba[i], rgba[i + 2]) = (rgba[i + 2], rgba[i]); // RGBA -> BGRA
        BitmapSource bitmap = BitmapSource.Create(PreviewWidth, PreviewHeight, 96, 96, PixelFormats.Bgra32, null, rgba, PreviewWidth * 4);
        bitmap.Freeze();
        return bitmap;
    }

    private void OnCategoryChanged(object sender, SelectionChangedEventArgs e)
    {
        if (!_refreshing && CategoryBox.SelectedItem is string category) Refresh(category);
    }

    private void OnPresetChosen(object sender, SelectionChangedEventArgs e)
    {
        if (!_refreshing && PresetList.SelectedItem is PresetItem item) _apply(item.Brush);
    }

    private void OnSave(object sender, RoutedEventArgs e)
    {
        BrushPreset preset = _library.Save(NameBox.Text, Category ?? PresetLibrary.DefaultCategory, _currentBrush());
        _library.SaveTo(Folder);
        Refresh(preset.Category);
    }

    private void OnDelete(object sender, RoutedEventArgs e)
    {
        if (PresetList.SelectedItem is not PresetItem item) return;
        _library.Remove(item.Name, item.Category);
        _library.SaveTo(Folder); // note: SaveTo does not delete the old file yet (exercise)
        Refresh(item.Category);
    }

    private void OnImport(object sender, RoutedEventArgs e)
    {
        var dialog = new OpenFileDialog { Filter = "Brush presets (*.json)|*.json" };
        if (dialog.ShowDialog() != true) return;
        try
        {
            IReadOnlyList<string> warnings = _library.ImportJson(File.ReadAllText(dialog.FileName));
            _library.SaveTo(Folder);
            Refresh(Category);
            if (warnings.Count > 0) MessageBox.Show(string.Join(Environment.NewLine, warnings), "Import warnings");
        }
        catch (Exception ex) when (ex is PresetFormatException or IOException)
        {
            MessageBox.Show(ex.Message, "Import failed");
        }
    }

    private void OnExport(object sender, RoutedEventArgs e)
    {
        var dialog = new SaveFileDialog { Filter = "Brush presets (*.json)|*.json", FileName = (Category ?? "presets") + ".json" };
        if (dialog.ShowDialog() != true) return;
        IReadOnlyList<BrushPreset> chosen = _library.InCategory(Category ?? "");
        if (chosen.Count > 0) File.WriteAllText(dialog.FileName, PresetLibrary.ExportJson(chosen));
    }
}
