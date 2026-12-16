using System.Numerics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Threading;
using PaintApp.Core.App;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Artboards;
using PaintApp.Core.Brushes;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;
using PaintApp.Core.Transforms;
using PaintApp.Core.Vector;
using PaintApp.Wpf.Panels;

namespace PaintApp.Wpf;

/// <summary>
/// The main window. It owns the open document (<see cref="DocumentSession"/>), the editors that change it, the screen bitmap and the current tool.
/// All decisions live in Core (tested); this file wires them to WPF controls.  COMPILED, NOT RUN on Windows (HANDOFF section 7).
///   screen = DisplayCompositor (BGRA, dirty TILES, lesson 33) → WriteableBitmap → Image;  zoom/pan = one MatrixTransform on the Image
///   input  = mouse (+ stylus pressure) → tool → CpuStrokeRunner / SelectionState / VectorRenderer / ArtboardEditor / LayerTransform
/// </summary>
public partial class MainWindow : Window, IBrushHost
{
    /// <summary>Lesson 35: every layer of every document is created by this factory (tiled by default; PAINTAPP_SURFACE=cpu switches to the dense array).</summary>
    private readonly ILayerSurfaceFactory _surfaces = SurfaceFactories.FromEnvironment();
    private readonly ViewTransform _view = new();
    private readonly ColorPair _colors = new();
    private readonly CpuStrokeRunner _runner = new();
    private readonly PressureSmoother _smoother = new(0.5f);
    private readonly StrokePointBuffer _pending = new();
    private readonly DispatcherTimer _hold = new() { Interval = TimeSpan.FromMilliseconds(30) };
    private readonly Dictionary<ToolKind, ToggleButton> _toolButtons = [];
    private readonly DocumentFileService _files;

    private DocumentSession _session = null!;
    private LayerTreeEditor _layers = null!;
    private ArtboardEditor _boards = null!;
    private SelectionState _selection = null!;
    private VectorSceneEditor _vector = null!;
    private WriteableBitmap _bitmap = null!;

    private BrushSettings _brush = new();
    private ToolKind _tool = ToolKind.Brush;
    private DateTime _holdLast;
    private bool _ready;
    private bool _ignoreHistory;
    private bool _syncingColors;
    private bool _fitPending = true;
    private bool _closingConfirmed;

    public MainWindow()
    {
        InitializeComponent();
        _files = new DocumentFileService(this, _surfaces, SurfaceRowOrder.TopFirst);

        BuildToolbox();
        WireColors();
        WireBrushPanels();
        WireTransform();
        WireMirror();
        WireGpuLab();                                     // lessons 38-40: Help > GPU lab (the only OpenGL in the app)
        WireCanvas();
        LayerPanelView.PictureChanged += () => { RefreshAll(); UpdateChrome(); };
        LayerPanelView.ActiveChanged += OnActiveLayerChanged;
        VectorPanelView.RasterizeRequested += OnRasterizeShapes;
        _hold.Tick += OnHoldTick;
        CompositionTarget.Rendering += OnFrame;           // lesson 26: one brush update + one bitmap write per rendered frame
        PreviewMouseDown += (_, _) => SettleWorker();     // lesson 34: any click waits for the brush thread to finish the stroke just released
        Closed += (_, _) => { _worker?.FlushToUi(); _worker?.Dispose(); };

        _ready = true;
        UpdateOptionTexts();
        LoadSession(DocumentFactory.Create(new NewDocumentSpec("Artboard 1", 1920, 1080, 72, ArtboardBackground.White), _surfaces));
        SelectTool(ToolKind.Brush);
    }

    private PaintDocument Doc => _session.Document;

    private PixelRect FullCanvas => new(0, 0, Doc.Size.Width, Doc.Size.Height);

    private Layer? ActiveLayer() => Doc.Tree.Layers().FirstOrDefault(l => l.Id == Doc.ActiveNodeId);

    // ---------- document lifetime ----------

    private void LoadSession(DocumentSession session)
    {
        SettleWorker();                                    // lesson 34: the old document's last stroke must reach ITS history, not the new one's
        if (_ready && _session is not null) _session.History.Changed -= OnHistoryChanged;
        if (_ready && _session is not null) _session.Document.SizeChanged -= OnDocSizeChanged;
        CancelTransform();

        _session = session;
        PaintDocument doc = session.Document;
        ILayerSurfaceFactory factory = _surfaces;
        _layers = new LayerTreeEditor(doc.Tree, session.History, factory, doc.Size);
        _boards = new ArtboardEditor(doc, session.History, factory);
        _free = new FreeArtboardEditor(doc, session.History, factory);      // lesson 37
        doc.SizeChanged += OnDocSizeChanged;
        _selection = new SelectionState(doc.Size.Width, doc.Size.Height, session.History);
        MirrorSetup.FitToCanvas(_runner.Assist, doc.Size.Width, doc.Size.Height);   // lesson 32c: the axis must be on the new canvas
        _selection.Changed += RedrawOverlay;
        _vector = new VectorSceneEditor(session.History);
        _vector.Changed += RedrawOverlay;
        _pen = new PenCanvasController(_vector);
        _edit = new VectorEditController(_vector);
        session.History.Changed += OnHistoryChanged;

        _bitmap = new WriteableBitmap(doc.Size.Width, doc.Size.Height, 96, 96, PixelFormats.Bgr32, null);
        CreateDisplay(doc);                                // lesson 33: tiles + the BGRA buffer
        CanvasImage.Source = _bitmap;
        CanvasImage.Width = doc.Size.Width;
        CanvasImage.Height = doc.Size.Height;

        LayerPanelView.Bind(doc, _layers);
        BoardPanelView.Editor = _boards;
        BoardPanelView.Document = doc;
        VectorPanelView.Editor = _vector;
        VectorPanelView.CanvasSize = doc.Size;

        RefreshAll();
        _fitPending = true;
        FitIfPossible();
        UpdateChrome();
        Status("Ready.");
    }

    private void OnHistoryChanged()
    {
        UpdateChrome();
        if (_ignoreHistory) return;
        if (_session.History.LastChange is { } rect)
        {
            RefreshRect(rect);                 // lesson 26: a pixel patch only changed its own rectangle
        }
        else
        {
            RefreshAll();                      // structure changed (layer added, hidden, moved …): the whole picture
            LayerPanelView.Refresh();
        }

        RedrawOverlay();
    }

    /// <summary>Run a change whose picture effect is refreshed by hand (or that has none): the history event must not trigger a full redraw.</summary>
    private void Quiet(Action change)
    {
        _ignoreHistory = true;
        try { change(); }
        finally { _ignoreHistory = false; }
        UpdateChrome();
        RedrawOverlay();
    }

    private void PushCommand(PaintApp.Core.History.IHistoryCommand command, PixelRect dirty)
    {
        Quiet(() => _session.History.Push(command));
        RefreshRect(dirty);
    }

    private void UpdateChrome()
    {
        Title = $"{_session.DisplayName}{(_session.Dirty.IsDirty ? " •" : "")} — PaintApp";
        UndoItem.IsEnabled = _session.History.CanUndo && !StrokeBusy;
        RedoItem.IsEnabled = _session.History.CanRedo && !StrokeBusy;
        DocText.Text = $"{Doc.Size.Width} × {Doc.Size.Height} px   ";
        ZoomText.Text = ViewportMath.Label(_view.Zoom);
    }

    // ---------- screen bitmap ----------

    private void RefreshAll() => RefreshRect(FullCanvas);

    private void RefreshRect(PixelRect rect)
    {
        _display.Invalidate(rect);                         // lesson 33: only marks tiles; FlushDisplay (once per frame) does the work
    }

    // ---------- view (zoom / pan) ----------

    private Vector2 ViewportSize => new((float)ViewHost.ActualWidth, (float)ViewHost.ActualHeight);

    private void FitIfPossible()
    {
        if (ViewportSize.X < 50 || ViewportSize.Y < 50) return;
        _view.FitToViewport(ViewportSize, Doc.Size);
        _fitPending = false;
        ApplyView();
    }

    private void ApplyView()
    {
        ViewportMath.ClampPan(_view, ViewportSize, Doc.Size);   // lesson 25.2: the canvas can never be panned completely out of sight
        CanvasImage.RenderTransform = new MatrixTransform(_view.Zoom, 0, 0, _view.Zoom, _view.Offset.X, _view.Offset.Y);
        RenderOptions.SetBitmapScalingMode(CanvasImage, _view.Zoom >= 2f ? BitmapScalingMode.NearestNeighbor : BitmapScalingMode.Linear);
        ZoomText.Text = ViewportMath.Label(_view.Zoom);
        RedrawOverlay();
    }

    private void OnViewSizeChanged(object sender, SizeChangedEventArgs e)
    {
        if (_fitPending) FitIfPossible();
        else RedrawOverlay();
    }

    private void OnFit(object sender, RoutedEventArgs e) => FitIfPossible();

    private void OnActualSize(object sender, RoutedEventArgs e)
    {
        ViewportMath.ActualSize(_view, ViewportSize);
        ApplyView();
    }

    private void OnZoomInMenu(object sender, RoutedEventArgs e) => ZoomStep(true);

    private void OnZoomOutMenu(object sender, RoutedEventArgs e) => ZoomStep(false);

    private void ZoomStep(bool zoomIn, Vector2? around = null)
    {
        ViewportMath.ZoomAt(_view, around ?? ViewportSize * 0.5f, ViewportMath.NextStep(_view.Zoom, zoomIn));
        ApplyView();
    }

    private Vector2 ToCanvas(Point screen) => _view.ScreenToCanvas(new Vector2((float)screen.X, (float)screen.Y));

    private Point ToScreen(Vector2 canvas)
    {
        Vector2 s = _view.CanvasToScreen(canvas);
        return new Point(s.X, s.Y);
    }

    // ---------- edit menu ----------

    private void OnUndo(object sender, RoutedEventArgs e) => Undo();

    private void OnRedo(object sender, RoutedEventArgs e) => Redo();

    private void Undo()
    {
        if (_ft is not null) { TransformUndoStep(); return; }     // lesson 32b: inside Ctrl+T, undo means the last handle drag
        if (!StrokeBusy) _session.History.Undo();
    }

    private void Redo()
    {
        if (_ft is not null) { TransformRedoStep(); return; }
        if (!StrokeBusy) _session.History.Redo();
    }

    private void OnSelectAll(object sender, RoutedEventArgs e) => Quiet(_selection.SelectAll);

    private void OnDeselect(object sender, RoutedEventArgs e) => Quiet(_selection.Deselect);

    private void OnInvertSelection(object sender, RoutedEventArgs e) => Quiet(_selection.Invert);

    private void OnFeather(object sender, RoutedEventArgs e)
    {
        if (_selection.Current is null) { Status("Make a selection first."); return; }
        string? text = Dialogs.PromptDialog.Ask(this, "Feather selection", "Radius in pixels (0.5 – 250)", "8");
        if (text is null) return;
        if (!float.TryParse(text, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out float radius) || radius <= 0f || radius > 250f)
        {
            Status("The radius must be a number between 0 and 250.");
            return;
        }

        Quiet(() => _selection.Feather(radius));
    }

    // ---------- colors ----------

    private static Rgba8 ToRgba8(Color c) => new(c.R, c.G, c.B, c.A);

    private static Color ToColor(Rgba8 c) => Color.FromArgb(c.A, c.R, c.G, c.B);

    private void WireColors()
    {
        FgPicker.SelectedColor = ToColor(_colors.Foreground);
        BgPicker.SelectedColor = ToColor(_colors.Background);
        FgPicker.ColorChanged += (_, _) => { if (!_syncingColors) _colors.Foreground = ToRgba8(FgPicker.SelectedColor); };
        BgPicker.ColorChanged += (_, _) => { if (!_syncingColors) _colors.Background = ToRgba8(BgPicker.SelectedColor); };
        _colors.Changed += () =>
        {
            _syncingColors = true;
            FgPicker.SelectedColor = ToColor(_colors.Foreground);
            BgPicker.SelectedColor = ToColor(_colors.Background);
            _syncingColors = false;
        };
    }

    private void OnSwapColors(object sender, RoutedEventArgs e) => _colors.Swap();

    private void OnResetColors(object sender, RoutedEventArgs e) => _colors.Reset();

    // ---------- status ----------

    private void Status(string text) => StatusText.Text = text;

    private static string StatusFor(StrokeCommitStatus status) => status switch
    {
        StrokeCommitStatus.NoLayer => "Select a layer first (a group cannot be painted on).",
        StrokeCommitStatus.LayerLocked => "The active layer is locked.",
        StrokeCommitStatus.LayerHidden => "The active layer is hidden.",
        StrokeCommitStatus.NothingChanged => "Nothing changed (outside the selection?).",
        _ => "",
    };

    private void OnExit(object sender, RoutedEventArgs e) => Close();

    private async void OnClosing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (_closingConfirmed || !_session.Dirty.IsDirty) return;
        e.Cancel = true;                       // decide asynchronously, then close again
        if (await _files.ConfirmDiscardAsync(_session))
        {
            _closingConfirmed = true;
            Close();
        }
    }
}
