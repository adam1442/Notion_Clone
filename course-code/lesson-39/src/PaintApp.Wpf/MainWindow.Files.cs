using System.IO;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Input;
using Microsoft.Win32;
using PaintApp.Core.App;
using PaintApp.Core.Artboards;
using PaintApp.Core.Documents;
using PaintApp.Core.Export;
using PaintApp.Wpf.Dialogs;

namespace PaintApp.Wpf;

public partial class MainWindow
{
    // ---------- new / open / save ----------

    private async void OnNew(object sender, RoutedEventArgs e)
    {
        if (!await _files.ConfirmDiscardAsync(_session)) return;
        var dialog = new NewDocumentDialog { Owner = this };
        if (dialog.ShowDialog() != true || dialog.Result is not { } spec) return;
        try
        {
            LoadSession(DocumentFactory.Create(spec, _surfaces));
        }
        catch (OutOfMemoryException)
        {
            MessageBox.Show(this, "There is not enough memory for a canvas this large.", "New document", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
    }

    private async void OnOpen(object sender, RoutedEventArgs e)
    {
        if (!await _files.ConfirmDiscardAsync(_session)) return;
        if (_files.Open() is not { } opened) return;
        LoadSession(opened.Session);
        if (opened.Warnings.Count > 0)
            MessageBox.Show(this, string.Join("\n", opened.Warnings), "Opened with warnings", MessageBoxButton.OK, MessageBoxImage.Warning);
    }

    private async void OnSave(object sender, RoutedEventArgs e)
    {
        BakeVectors();
        if (await _files.SaveAsync(_session, saveAs: false)) Status("Saved. " + SavedSummary());
        UpdateChrome();
    }

    private async void OnSaveAs(object sender, RoutedEventArgs e)
    {
        BakeVectors();
        if (await _files.SaveAsync(_session, saveAs: true)) Status("Saved. " + SavedSummary());
        UpdateChrome();
    }

    /// <summary>Lesson 36c: what the file just written contains (version, tiles, sizes). Empty when the file cannot be inspected; saving itself already succeeded.</summary>
    private string SavedSummary()
    {
        if (_session.FilePath is not { } path) return "";
        try { return DocumentInspector.Inspect(path).Describe(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or DocumentFormatException) { return ""; }
    }

    private void OnDocumentInfo(object sender, RoutedEventArgs e)
    {
        var dialog = new OpenFileDialog { Filter = "PaintApp document (*.paintdoc)|*.paintdoc", Title = "Document file info" };
        if (dialog.ShowDialog(this) != true) return;
        try
        {
            MessageBox.Show(this, dialog.FileName + "\n\n" + DocumentInspector.Inspect(dialog.FileName).Describe(), "Document file info", MessageBoxButton.OK, MessageBoxImage.Information);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or DocumentFormatException)
        {
            MessageBox.Show(this, ex.Message, "Document file info", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }

    // ---------- export (lesson 25) ----------

    private Artboard? ActiveBoard()
    {
        PaintApp.Core.Layers.ILayerNode? node = Doc.Tree.Nodes().FirstOrDefault(n => n.Id == Doc.ActiveNodeId);
        return (node is null ? null : Doc.Artboards.Of(node)) ?? Doc.Artboards.Active.LastOrDefault();
    }

    private void OnExport(object sender, RoutedEventArgs e) { BakeVectors(); RunExport(allByDefault: false); }

    private void OnExportAll(object sender, RoutedEventArgs e) { BakeVectors(); RunExport(allByDefault: true); }

    private void RunExport(bool allByDefault)
    {
        Artboard? board = ActiveBoard();
        if (board is null)
        {
            MessageBox.Show(this, "This document has no artboard. Create one with the Artboard tool (A), or start a new document with “Create a full-canvas artboard”.", "Export", MessageBoxButton.OK, MessageBoxImage.Information);
            return;
        }

        var dialog = new ExportDialog(board.Name) { Owner = this };
        if (allByDefault) dialog.AllBox.IsChecked = true;
        if (dialog.ShowDialog() != true || dialog.Result is not { } choice) return;

        string extension = choice.Jpeg ? ".jpg" : ".png";
        try
        {
            Mouse.OverrideCursor = Cursors.Wait;
            if (choice.All) ExportFolder(choice, extension);
            else ExportSingle(board, choice, extension);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException or ArgumentException)
        {
            MessageBox.Show(this, ex.Message, "Export failed", MessageBoxButton.OK, MessageBoxImage.Error);
        }
        finally
        {
            Mouse.OverrideCursor = null;
        }
    }

    private void ExportSingle(Artboard board, ExportChoice choice, string extension)
    {
        var dialog = new SaveFileDialog
        {
            Filter = choice.Jpeg ? "JPEG (*.jpg)|*.jpg" : "PNG (*.png)|*.png",
            DefaultExt = extension,
            AddExtension = true,
            OverwritePrompt = true,
            FileName = ExportNaming.Sanitize(board.Name) + extension,
        };
        if (dialog.ShowDialog(this) != true) return;

        ExportImage image = ExportService.Render(Doc, board, choice.Options);
        File.WriteAllBytes(dialog.FileName, Encode(image, choice));
        Status($"Exported {image.Width} × {image.Height} px to {dialog.FileName}");
    }

    private void ExportFolder(ExportChoice choice, string extension)
    {
        var dialog = new OpenFolderDialog { Title = "Choose a folder for the artboards" };
        if (dialog.ShowDialog(this) != true) return;

        IReadOnlyList<ExportJob> jobs = ExportService.Plan(Doc, choice.Options, extension);
        foreach (ExportJob job in jobs)
        {
            ExportImage image = ExportService.Render(Doc, job.Board, choice.Options);
            File.WriteAllBytes(Path.Combine(dialog.FolderName, job.FileName), Encode(image, choice));
        }

        Status($"Exported {jobs.Count} artboard(s) to {dialog.FolderName}");
    }

    /// <summary>PNG comes from our own encoder (Core, tested). JPEG uses WPF's JpegBitmapEncoder on the matte-flattened, opaque pixels.</summary>
    private static byte[] Encode(ExportImage image, ExportChoice choice)
    {
        if (!choice.Jpeg) return ExportService.EncodePng(image, choice.Options);

        var bgr = new byte[image.Width * image.Height * 4];
        for (int i = 0; i < bgr.Length; i += 4)
        {
            bgr[i] = image.Rgba[i + 2];
            bgr[i + 1] = image.Rgba[i + 1];
            bgr[i + 2] = image.Rgba[i];
            bgr[i + 3] = 255;
        }

        double dpi = Math.Max(1, choice.Options.Dpi);
        BitmapSource source = BitmapSource.Create(image.Width, image.Height, dpi, dpi, PixelFormats.Bgr32, null, bgr, image.Width * 4);
        var encoder = new JpegBitmapEncoder { QualityLevel = 92 };
        encoder.Frames.Add(BitmapFrame.Create(source));
        using var stream = new MemoryStream();
        encoder.Save(stream);
        return stream.ToArray();
    }
}
