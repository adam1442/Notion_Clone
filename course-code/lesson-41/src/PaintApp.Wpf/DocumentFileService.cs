using System.IO;
using System.Windows;
using Microsoft.Win32;
using PaintApp.Core.Documents;
using PaintApp.Core.Layers;

namespace PaintApp.Wpf;

/// <summary>
/// The only place that knows about file dialogs and message boxes. All decisions (what is dirty, what is written, what is refused) are in Core and are tested;
/// this class only asks the user and shows the answer. COMPILED, NOT RUN on Windows.
/// </summary>
public sealed class DocumentFileService(Window owner, ILayerSurfaceFactory factory, SurfaceRowOrder surfaceOrder)
{
    private const string Filter = "PaintApp document (*.paintdoc)|*.paintdoc";

    /// <summary>Save (or Save As). False when the user cancelled or the save failed; in both cases the old file on disk is unchanged.</summary>
    public async Task<bool> SaveAsync(DocumentSession session, bool saveAs)
    {
        string? path = session.FilePath;
        if (saveAs || path is null)
        {
            var dialog = new SaveFileDialog
            {
                Filter = Filter,
                DefaultExt = DocumentFormat.Extension,
                AddExtension = true,
                OverwritePrompt = true,
                FileName = session.DisplayName,
            };
            if (dialog.ShowDialog(owner) != true) return false;
            path = dialog.FileName;
        }

        try
        {
            await session.SaveAsync(path, surfaceOrder);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(owner, $"The file could not be saved:\n{e.Message}\n\nThe previous file was not changed.", "Save", MessageBoxButton.OK, MessageBoxImage.Error);
            return false;
        }
    }

    /// <summary>Call before New, Open and closing the window. True = it is fine to go on (saved, discarded, or nothing to lose).</summary>
    public async Task<bool> ConfirmDiscardAsync(DocumentSession session)
    {
        if (!session.Dirty.IsDirty) return true;

        MessageBoxResult answer = MessageBox.Show(owner, $"Save changes to \"{session.DisplayName}\"?", "PaintApp", MessageBoxButton.YesNoCancel, MessageBoxImage.Warning);
        return answer switch
        {
            MessageBoxResult.Yes => await SaveAsync(session, saveAs: false),
            MessageBoxResult.No => true,
            _ => false,
        };
    }

    /// <summary>
    /// Asks for a file and opens it. It runs on the UI thread on purpose: the GPU surfaces must be created where the GL context lives.
    /// (A progress dialog or a "decode on a thread, upload on the GL thread" split is an exercise of the lesson.)
    /// </summary>
    public (DocumentSession Session, IReadOnlyList<string> Warnings)? Open()
    {
        var dialog = new OpenFileDialog { Filter = Filter };
        if (dialog.ShowDialog(owner) != true) return null;

        try
        {
            return DocumentSession.Open(dialog.FileName, factory, new LoadOptions(RowOrder: surfaceOrder));
        }
        catch (Exception e) when (e is DocumentFormatException or IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(owner, $"This file could not be opened:\n{e.Message}\n\nYour current document is unchanged.", "Open", MessageBoxButton.OK, MessageBoxImage.Error);
            return null;
        }
    }
}
