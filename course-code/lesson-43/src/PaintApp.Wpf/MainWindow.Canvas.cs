using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using PaintApp.Core.Artboards;
using PaintApp.Core.Canvas;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;
using PaintApp.Wpf.Dialogs;

namespace PaintApp.Wpf;

/// <summary>
/// Lesson 37: Image ▸ Canvas size…, the artboard panel's "Add free" / "Fit canvas", and what the window must rebuild when the document size changes
/// (also on Undo and Redo, which is why it hangs on <see cref="PaintDocument.SizeChanged"/> and not on the menu handlers). Compiled on Linux, never run.
/// </summary>
public partial class MainWindow
{
    private FreeArtboardEditor _free = null!;

    private void WireCanvas()
    {
        BoardPanelView.AddFreeRequested += OnAddFreeBoard;
        BoardPanelView.FitCanvasRequested += () => OnFitCanvasToBoards(this, new RoutedEventArgs());
    }

    private void OnCanvasSize(object sender, RoutedEventArgs e)
    {
        if (StrokeBusy) return;
        SettleWorker();
        (CanvasSize Size, CanvasAnchor Anchor)? request = CanvasSizeDialog.Ask(this, Doc.Size);
        if (request is null) return;
        CanvasResizePlan plan = CanvasPlanner.Anchored(Doc.Size, request.Value.Size, request.Value.Anchor);
        RunCanvasChange(plan, () => _free.Resizer.Apply(plan));
    }

    private void OnFitCanvasToBoards(object sender, RoutedEventArgs e)
    {
        if (StrokeBusy) return;
        SettleWorker();
        IReadOnlyList<Artboard> boards = Doc.Artboards.Active;
        if (boards.Count == 0)
        {
            Status("There is no artboard to fit the canvas to.");
            return;
        }

        PixelRect union = boards[0].Bounds;
        foreach (Artboard b in boards) union = union.Union(b.Bounds);
        if (CanvasPlanner.ToFit(Doc.Size, union) is not { } plan)
        {
            Status("The boards are too large for the canvas limit.");
            return;
        }

        RunCanvasChange(plan, () => _free.FitCanvasToBoards());
    }

    private void OnAddFreeBoard()
    {
        if (StrokeBusy) return;
        SettleWorker();
        (int w, int h) = BoardPanelView.SuggestedSize;
        int right = Doc.Size.Width;
        foreach (Artboard b in Doc.Artboards.Active) right = Math.Max(right, b.Bounds.Right);
        var rect = new PixelRect(right + 64, 0, w, h);                 // always outside the current canvas: that is the point of the lesson
        if (CanvasPlanner.ToContain(Doc.Size, rect) is not { } plan)
        {
            BoardPanelView.Notice = $"The canvas cannot grow past {CanvasPlanner.MaxSide} px.";
            return;
        }

        if (!GuardShift(plan)) return;
        FreeBoardResult result = _free.Add(rect, null, ArtboardBackground.White);
        BoardPanelView.Notice = result.Ok ? "" : $"Refused: {result.Status}.";
        if (result.Ok) Status($"Artboard added; canvas is now {Doc.Size.Width} × {Doc.Size.Height}.");
    }

    /// <summary>Runs one canvas change after the checks only the window can make, and says what happened.</summary>
    private void RunCanvasChange(CanvasResizePlan plan, Func<CanvasResizeResult> run)
    {
        if (!GuardShift(plan)) return;
        CanvasResizeResult result = run();
        Status(result.Status switch
        {
            CanvasResizeStatus.Done => $"Canvas is now {Doc.Size.Width} × {Doc.Size.Height} (Ctrl+Z undoes it).",
            CanvasResizeStatus.NoChange => "Nothing to change.",
            CanvasResizeStatus.InvalidSize => $"Each side must be 1 to {CanvasPlanner.MaxSide} px.",
            CanvasResizeStatus.WouldEmptyArtboard => "Refused: an artboard would be left with nothing on the canvas.",
            CanvasResizeStatus.NoArtboards => "There is no artboard.",
            _ => result.Status.ToString(),
        });
    }

    /// <summary>
    /// Vector shapes live in the window (not in the document yet, a debt of lessons 23-28), so the Core cannot move them. Our rule for this
    /// lesson: a change that SHIFTS content is refused while shapes exist; a change that only adds space on the right/bottom is fine.
    /// </summary>
    private bool GuardShift(CanvasResizePlan plan)
    {
        if (!plan.ShiftsContent || _vector.Scene.Count == 0) return true;
        string text = "This change moves the content, but the vector shapes cannot move with it yet. Rasterize the shapes first (Shapes panel), or choose a top-left anchor.";
        Status(text);
        MessageBox.Show(this, text, "Canvas size", MessageBoxButton.OK, MessageBoxImage.Information);
        return false;
    }

    /// <summary>Document size changed (do, undo or redo): rebuild exactly what depends on the size; keep what does not (shapes, brush, history).</summary>
    private void OnDocSizeChanged(CanvasSize size)
    {
        SettleWorker();
        CancelTransform();
        PaintDocument doc = Doc;
        _layers = new LayerTreeEditor(doc.Tree, _session.History, _surfaces, doc.Size);
        _boards = new ArtboardEditor(doc, _session.History, _surfaces);
        _free = new FreeArtboardEditor(doc, _session.History, _surfaces);
        _selection.Resize(size.Width, size.Height);
        FitMirrorToDocument();                              // design ours: the axis returns to the middle of the new canvas

        _bitmap = new WriteableBitmap(size.Width, size.Height, 96, 96, PixelFormats.Bgr32, null);
        CreateDisplay(doc);
        CanvasImage.Source = _bitmap;
        CanvasImage.Width = size.Width;
        CanvasImage.Height = size.Height;

        LayerPanelView.Bind(doc, _layers);
        BoardPanelView.Editor = _boards;
        BoardPanelView.Document = doc;
        VectorPanelView.CanvasSize = size;

        RefreshAll();
        _fitPending = true;
        FitIfPossible();
        UpdateChrome();
    }
}
