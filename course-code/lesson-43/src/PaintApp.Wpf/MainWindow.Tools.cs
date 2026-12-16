using System.Numerics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using PaintApp.Core.App;
using PaintApp.Core.Artboards;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;
using PaintApp.Core.Transforms;
using PaintApp.Core.Vector;
using FillRule = PaintApp.Core.Selection.FillRule;

namespace PaintApp.Wpf;

public partial class MainWindow
{
    private enum Drag { None, Pan, Stroke, Marquee, Shape, Move, Board, Pen, Edit, Transform, Axis }

    private Drag _drag;
    private Vector2 _dragStart;
    private Point _panLast;
    private readonly List<Vector2> _lasso = [];
    private bool _space;
    private LayerTransform? _move;
    private Action? _drawRubber;

    // ---------- toolbox ----------

    private static readonly HashSet<ToolKind> NotWired = [];   // lesson 27: the Pen is wired

    private void BuildToolbox()
    {
        ToolGroup? last = null;
        foreach (ToolInfo info in ToolCatalog.All)
        {
            if (last is not null && last != info.Group)
                ToolPanel.Children.Add(new Border { Height = 1, Background = (Brush)FindResource("BorderBrushSoft"), Margin = new Thickness(6, 2, 6, 6) });
            last = info.Group;

            bool wired = !NotWired.Contains(info.Kind);
            var button = new ToggleButton
            {
                Content = info.Glyph,
                Style = (Style)FindResource("ToolButtonStyle"),
                ToolTip = $"{info.Name} ({info.Shortcut})\n{info.Hint}" + (wired ? "" : "\n(Core is done in lesson 24; the canvas interaction is not wired yet.)"),
                Tag = info.Kind,
                IsEnabled = wired,
            };
            button.Click += (_, _) => SelectTool(info.Kind);
            _toolButtons[info.Kind] = button;
            ToolPanel.Children.Add(button);
        }
    }

    private void SelectTool(ToolKind kind)
    {
        if (_strokeOpen) return;
        if (_tool == ToolKind.Pen && kind != ToolKind.Pen) FinishPen();      // switching tools finishes the open path
        if (_tool == ToolKind.Transform && kind != ToolKind.Transform) CancelTransform();

        if (kind == ToolKind.Transform && _tool != ToolKind.Transform) _toolBeforeTransform = _tool;   // Enter / Esc return to it
        _tool = kind;
        ToolInfo info = ToolCatalog.Of(kind);
        foreach ((ToolKind k, ToggleButton b) in _toolButtons) b.IsChecked = k == kind;

        bool paint = kind is ToolKind.Brush or ToolKind.Eraser or ToolKind.Smudge;
        BrushOptions.Visibility = paint ? Visibility.Visible : Visibility.Collapsed;
        SmudgeOptions.Visibility = kind == ToolKind.Smudge ? Visibility.Visible : Visibility.Collapsed;
        ShapeOptionsBar.Visibility = ToolCatalog.IsShape(kind) ? Visibility.Visible : Visibility.Collapsed;
        ToolNameText.Text = info.Name;
        HintText.Text = info.Hint;
        ViewHost.Cursor = kind switch
        {
            ToolKind.Hand => Cursors.Hand,
            ToolKind.Move => Cursors.SizeAll,
            ToolKind.VectorSelect => Cursors.Arrow,
            ToolKind.Zoom => Cursors.Cross,
            _ => Cursors.Cross,
        };

        if (kind == ToolKind.Transform) BeginTransform();
    }

    // ---------- pointer entry points ----------

    private PenSample _lastPen = PenSample.Mouse;   // lesson 43: what the last stroke sample carried (shown in the status bar)
    private string _penSource = "mouse";
    private bool _penDirty;

    private void OnViewMouseDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ClickCount == 2 && e.ChangedButton == MouseButton.Left && _tool == ToolKind.VectorSelect && HandleEditDoubleClick(e.GetPosition(ViewHost)))
        {
            e.Handled = true;
            return;
        }

        if (e.StylusDevice is not null) return;     // pen input arrives through the Stylus events with pressure
        Point p = e.GetPosition(ViewHost);
        _penSource = "mouse";
        if (PointerDown(p, e.ChangedButton, PenSample.Mouse)) ViewHost.CaptureMouse();
    }

    private void OnViewMouseMove(object sender, MouseEventArgs e)
    {
        if (e.StylusDevice is not null) return;
        _penSource = "mouse";
        PointerMove(e.GetPosition(ViewHost), PenSample.Mouse);
    }

    private void OnViewMouseUp(object sender, MouseButtonEventArgs e)
    {
        if (e.StylusDevice is not null) return;
        PointerUp(e.GetPosition(ViewHost));
        ViewHost.ReleaseMouseCapture();
    }

    private void OnViewLostCapture(object sender, MouseEventArgs e)
    {
        if (_drag == Drag.Stroke) CancelStroke();
        else if (_drag == Drag.Axis) MirrorPointerUp();
        else if (_drag == Drag.Transform) FinishTransformDrag(null);     // capture lost (Alt+Tab): keep what the drag did so far
        else if (_drag != Drag.None) EndDragQuietly();
    }

    private void OnViewMouseLeave(object sender, MouseEventArgs e) => CoordText.Text = "";

    private void OnViewStylusDown(object sender, StylusDownEventArgs e)
    {
        StylusPointCollection points = e.GetStylusPoints(ViewHost);
        if (points.Count == 0) return;
        _smoother.Reset();
        StylusPoint first = points[0];
        _penSource = "pen";
        PenText.ToolTip = "Lesson 43: what the engine receives (P pressure, T tilt, R rotation, W wheel). This device reports: " + StylusPointReader.Describe(first);
        if (PointerDown(new Point(first.X, first.Y), MouseButton.Left, StylusPointReader.ReadPen(first, _smoother.Smooth(first.PressureFactor)))) ViewHost.CaptureStylus();
        e.Handled = true;
    }

    private void OnViewStylusMove(object sender, StylusEventArgs e)
    {
        if (_drag == Drag.None) return;
        foreach (StylusPoint sp in e.GetStylusPoints(ViewHost))
            PointerMove(new Point(sp.X, sp.Y), StylusPointReader.ReadPen(sp, _smoother.Smooth(sp.PressureFactor)));
        e.Handled = true;
    }

    private void OnViewStylusUp(object sender, StylusEventArgs e)
    {
        if (_drag == Drag.None) return;
        StylusPointCollection points = e.GetStylusPoints(ViewHost);
        StylusPoint last = points.Count > 0 ? points[^1] : default;
        PointerUp(points.Count > 0 ? new Point(last.X, last.Y) : ToScreen(_dragStart));
        ViewHost.ReleaseStylusCapture();
        e.Handled = true;
    }

    private void OnViewMouseWheel(object sender, MouseWheelEventArgs e)
    {
        int notches = Math.Sign(e.Delta);
        if (Keyboard.Modifiers.HasFlag(ModifierKeys.Shift)) ViewportMath.Pan(_view, new Vector2(notches * 60f, 0));
        else if (Keyboard.Modifiers.HasFlag(ModifierKeys.Control)) ViewportMath.Pan(_view, new Vector2(0, notches * 60f));
        else
        {
            Point p = e.GetPosition(ViewHost);
            ViewportMath.ZoomByWheel(_view, new Vector2((float)p.X, (float)p.Y), notches);
        }

        ApplyView();
        e.Handled = true;
    }

    // ---------- pointer logic ----------

    private static SelectionOp SelectionOpFromKeys()
    {
        ModifierKeys m = Keyboard.Modifiers;
        bool shift = m.HasFlag(ModifierKeys.Shift), alt = m.HasFlag(ModifierKeys.Alt);
        return shift && alt ? SelectionOp.Intersect : shift ? SelectionOp.Add : alt ? SelectionOp.Subtract : SelectionOp.Replace;
    }

    /// <summary>Returns true when a drag started (the caller then captures the pointer).</summary>
    private bool PointerDown(Point screen, MouseButton button, PenSample pen)
    {
        ViewHost.Focus();
        Vector2 canvas = ToCanvas(screen);

        if (button == MouseButton.Middle || _space || _tool == ToolKind.Hand)
        {
            _drag = Drag.Pan;
            _panLast = screen;
            return true;
        }

        if (button != MouseButton.Left) return false;
        _dragStart = canvas;
        if (MirrorPointerDown(canvas)) return true;       // lesson 32c: "Edit the axis" is on and the press hit the dot or the diamond

        switch (_tool)
        {
            case ToolKind.Brush:
            case ToolKind.Eraser:
            case ToolKind.Smudge:
                Layer? target = ActiveLayer();
                StrokeCommitStatus status = CpuStrokeRunner.Check(target);       // lesson 34: the UI thread answers "may I paint here?" itself
                if (status != StrokeCommitStatus.Committed)
                {
                    Status(StatusFor(status));
                    return false;
                }

                _lastPen = pen;                                   // lesson 43: the final point of the stroke repeats it (see PointerUp)
                _penDirty = true;
                _worker.Begin(target!, BrushForTool(), pen.ToPoint(canvas), _selection.Current);
                _strokeOpen = true;
                _drag = Drag.Stroke;
                _holdLast = DateTime.UtcNow;
                _hold.Start();
                UpdateChrome();
                return true;

            case ToolKind.SelectRectangle:
            case ToolKind.SelectEllipse:
            case ToolKind.SelectLasso:
                _drag = Drag.Marquee;
                _lasso.Clear();
                _lasso.Add(canvas);
                return true;

            case ToolKind.ShapeRectangle:
            case ToolKind.ShapeRoundedRectangle:
            case ToolKind.ShapeEllipse:
            case ToolKind.ShapePolygon:
            case ToolKind.ShapeStar:
            case ToolKind.ShapeLine:
                if (ActiveLayer() is not { Locked: false, Visible: true })
                {
                    Status("Select an unlocked, visible layer to draw a shape on.");
                    return false;
                }

                _drag = Drag.Shape;
                return true;

            case ToolKind.Artboard:
                _drag = Drag.Board;
                return true;

            case ToolKind.VectorSelect:
                if (_edit.PointerDown(canvas, _view.Zoom))
                {
                    _drag = Drag.Edit;
                    RedrawOverlay();
                    return true;
                }

                RedrawOverlay();                       // a click on nothing deselects: hide the handles
                return false;

            case ToolKind.Pen:
                if (_pen.PointerDown(canvas, _view.Zoom) == PenResult.Closed)
                {
                    FinishPen();                       // clicking the first anchor closes and finishes
                    return false;
                }

                _drag = Drag.Pen;
                RedrawOverlay();
                return true;

            case ToolKind.Move:
                if (ActiveLayer() is not { } layer || layer.Locked)
                {
                    Status("Select an unlocked layer to move.");
                    return false;
                }

                _move = LayerTransform.Begin(layer.Surface, SurfaceRowOrder.TopFirst, _selection.Current);
                if (_move is null) { Status("Nothing to move (the layer or selection is empty)."); return false; }
                _drag = Drag.Move;
                return true;

            case ToolKind.Transform:
                return TransformPointerDown(canvas);

            case ToolKind.Zoom:
                ViewportMath.ZoomAt(_view, new Vector2((float)screen.X, (float)screen.Y), ViewportMath.NextStep(_view.Zoom, !Keyboard.Modifiers.HasFlag(ModifierKeys.Alt)));
                ApplyView();
                return false;

            default:
                return false;
        }
    }

    private void PointerMove(Point screen, PenSample pen)
    {
        Vector2 canvas = ToCanvas(screen);
        CoordText.Text = $"{(int)MathF.Floor(canvas.X)}, {(int)MathF.Floor(canvas.Y)} px";
        if (_tool == ToolKind.Transform) TransformPointerMove(canvas);
        MirrorPointerMove(canvas);
        if (_tool == ToolKind.VectorSelect && _drag == Drag.None) ViewHost.Cursor = CursorFor(_edit.HitHandle(canvas, _view.Zoom));
        if (_tool == ToolKind.Pen && _drag == Drag.None && _pen.IsDrawing)
        {
            _penCursor = canvas;                       // the rubber band follows the cursor while no button is down
            RedrawOverlay();
        }

        switch (_drag)
        {
            case Drag.Pan:
                ViewportMath.Pan(_view, new Vector2((float)(screen.X - _panLast.X), (float)(screen.Y - _panLast.Y)));
                _panLast = screen;
                ApplyView();
                break;

            case Drag.Stroke:
                _pending.Add(pen.ToPoint(canvas));   // drained once per frame (OnFrame)
                _lastPen = pen;
                _penDirty = true;
                break;

            case Drag.Axis:
                RedrawOverlay();                       // MirrorPointerMove moved the axis; the guides follow
                break;

            case Drag.Transform:
                break;                                 // TransformPointerMove stored the position; OnFrame applies it

            case Drag.Edit:
                ModifierKeys km = Keyboard.Modifiers;
                _edit.PointerMove(canvas, km.HasFlag(ModifierKeys.Shift), km.HasFlag(ModifierKeys.Alt));
                RedrawOverlay();
                break;

            case Drag.Pen:
                _pen.PointerDrag(canvas);              // dragging after the press pulls the handles out of the new anchor
                RedrawOverlay();
                break;

            case Drag.Marquee:
                if (_tool == ToolKind.SelectLasso && Vector2.Distance(_lasso[^1], canvas) > 1.5f) _lasso.Add(canvas);
                _drawRubber = () => DrawMarquee(canvas);
                RedrawOverlay();
                break;

            case Drag.Shape:
                _drawRubber = () => DrawShapePreview(canvas);
                RedrawOverlay();
                break;

            case Drag.Board:
                _drawRubber = () => DrawBox(ShapeDrag.Box(_dragStart, canvas, false, false), false);
                RedrawOverlay();
                break;

            case Drag.Move:
                _drawRubber = () => DrawMovePreview(canvas - _dragStart);
                RedrawOverlay();
                break;
        }
    }

    private void PointerUp(Point screen)
    {
        Vector2 canvas = ToCanvas(screen);
        Drag drag = _drag;
        _drag = Drag.None;
        _drawRubber = null;

        switch (drag)
        {
            case Drag.Stroke:
                _hold.Stop();
                _pending.Add(_lastPen.ToPoint(canvas));   // lesson 43: not "pressure 1, no tilt, wheel 1": that made the last segment lerp towards a pose nobody held
                FlushStroke();
                _strokeOpen = false;                     // lesson 34: the worker finishes the stroke; OnStrokeFinished pushes the undo step
                _worker.End();
                UpdateChrome();
                break;

            case Drag.Axis:
                MirrorPointerUp();
                break;

            case Drag.Transform:
                FinishTransformDrag(canvas);
                break;

            case Drag.Edit:
                _edit.PointerUp();                     // one undo step; the scene event redraws
                break;

            case Drag.Pen:
                _pen.PointerUp();
                break;

            case Drag.Marquee:
                CommitMarquee(canvas);
                break;

            case Drag.Shape:
                CommitShape(canvas);
                break;

            case Drag.Board:
                DragBox box = ShapeDrag.Box(_dragStart, canvas, false, false);
                if (!box.IsDegenerate)
                    _boards.Add(new PixelRect((int)box.X, (int)box.Y, (int)box.Width, (int)box.Height), null, ArtboardBackground.White);
                break;

            case Drag.Move:
                if (_move is not null)
                {
                    Vector2 d = canvas - _dragStart;
                    _move.Matrix = Affine2.Translation(MathF.Round(d.X), MathF.Round(d.Y));
                    _move.Commit(_session.History, _selection, "Move");   // pushes one undo step → History.Changed → full redraw
                    _move = null;
                }

                break;
        }

        RedrawOverlay();
    }

    private void EndDragQuietly()
    {
        _drag = Drag.None;
        _drawRubber = null;
        _move = null;
        RedrawOverlay();
    }

    private void OnFrame(object? sender, EventArgs e)
    {
        if (_pending.Count > 0) FlushStroke();
        if (_ftPointer is not null) FlushTransformDrag();     // lesson 32b: one transform render per frame
        FlushDisplay();                                       // lesson 33: last, after every source of changes of this frame
        ShowPen();
    }

    private void ShowPen()
    {
        if (!_penDirty) return;
        _penDirty = false;
        PenText.Text = PenReadout.Format(_lastPen, _penSource);
    }

    private void FlushStroke()
    {
        StrokePoint[] points = _pending.Drain();
        if (points.Length > 0 && _strokeOpen) _worker.Extend(points);           // lesson 34: queued; the worker's Dirty event marks the tiles
    }

    private void CancelStroke()
    {
        _pending.Clear();
        _hold.Stop();
        _strokeOpen = false;
        _worker.Cancel();                        // lesson 34: queued work is dropped at once; OnStrokeCancelled shows the restored tiles
        _drag = Drag.None;
        UpdateChrome();
    }

    private void OnHoldTick(object? sender, EventArgs e)
    {
        FlushStroke();                         // keep the order: points first, then the time that passed
        DateTime now = DateTime.UtcNow;
        float seconds = (float)(now - _holdLast).TotalSeconds;
        _holdLast = now;
        if (_strokeOpen) _worker.Tick(seconds);
    }

    // ---------- committing tools ----------

    private void CommitMarquee(Vector2 canvas)
    {
        SelectionOp op = SelectionOpFromKeys();
        int w = Doc.Size.Width, h = Doc.Size.Height;
        float left = MathF.Min(_dragStart.X, canvas.X), right = MathF.Max(_dragStart.X, canvas.X);
        float top = MathF.Min(_dragStart.Y, canvas.Y), bottom = MathF.Max(_dragStart.Y, canvas.Y);

        SelectionMask? mask = null;
        if (Vector2.Distance(_dragStart, canvas) >= 2f)
        {
            mask = _tool switch
            {
                ToolKind.SelectRectangle => SelectionShapes.Rectangle(w, h, left, top, right, bottom),
                ToolKind.SelectEllipse => SelectionShapes.Ellipse(w, h, (left + right) / 2f, (top + bottom) / 2f, (right - left) / 2f, (bottom - top) / 2f),
                _ => _lasso.Count >= 3 ? SelectionShapes.Polygon(w, h, _lasso, FillRule.NonZero) : null,
            };
        }

        if (mask is null)
        {
            if (op == SelectionOp.Replace) Quiet(_selection.Deselect);   // a plain click clears the selection
            return;
        }

        Quiet(() => _selection.Apply(mask, op, "Select"));
    }

    private void CommitShape(Vector2 canvas)
    {
        ModifierKeys m = Keyboard.Modifiers;
        ShapeKind kind = _tool switch
        {
            ToolKind.ShapeRectangle => ShapeKind.Rectangle,
            ToolKind.ShapeRoundedRectangle => ShapeKind.RoundedRectangle,
            ToolKind.ShapeEllipse => ShapeKind.Ellipse,
            ToolKind.ShapePolygon => ShapeKind.Polygon,
            ToolKind.ShapeStar => ShapeKind.Star,
            _ => ShapeKind.Line,
        };

        VectorPath? path = ShapeDrag.Build(kind, _dragStart, canvas, ShapeOpts(), m.HasFlag(ModifierKeys.Shift), m.HasFlag(ModifierKeys.Alt));
        if (path is null) return;

        var style = new VectorStyle
        {
            Fill = kind != ShapeKind.Line && FillCheck.IsChecked == true ? _colors.Foreground.ToVectorColor() : null,
            Stroke = StrokeCheck.IsChecked == true || kind == ShapeKind.Line ? (kind == ShapeKind.Line ? _colors.Foreground : _colors.Background).ToVectorColor() : null,
            StrokeWidth = (float)StrokeWidthSlider.Value,
            Cap = LineCap.Round,
            Join = LineJoin.Round,
        };
        string name = ToolCatalog.Of(_tool).Name;
        VectorObject obj = VectorObject.Create(name, path, style);
        _vector.Add(obj);                      // lesson 28: a live object (path + transform + style), not pixels — one undo step
        _edit.Select(obj.Id);
        SelectTool(ToolKind.VectorSelect);     // the handles are there at once; press U to draw another shape
        Status($"{name} added. Drag to move, handles scale/rotate, Enter or double-click edits its points, Delete removes it.");
    }

    private void OnRasterizeShapes()
    {
        StrokeCommit commit = VectorRenderer.Commit(ActiveLayer(), _vector.Scene, "Rasterize shapes");
        if (commit.Command is null)
        {
            Status(StatusFor(commit.Status));
            return;
        }

        PushCommand(commit.Command, FullCanvas);
        foreach (VectorObject o in _vector.Scene.Objects.ToArray()) _vector.Remove(o.Id);
        _edit.Deselect();
    }

    // ---------- overlay (screen space, 1 px lines at any zoom) ----------

    private static SolidColorBrush Solid(byte r, byte g, byte b) => new(Color.FromRgb(r, g, b));

    private void RedrawOverlay()
    {
        if (!_ready || _session is null) return;
        Overlay.Children.Clear();

        foreach (Artboard board in Doc.Artboards.Active)
        {
            PixelRect b = board.Bounds;
            Point tl = ToScreen(new Vector2(b.X, b.Y));
            Point br = ToScreen(new Vector2(b.Right, b.Bottom));
            var frame = new Rectangle { Width = Math.Max(1, br.X - tl.X), Height = Math.Max(1, br.Y - tl.Y), Stroke = Solid(108, 140, 255), StrokeThickness = 1 };
            Canvas.SetLeft(frame, tl.X);
            Canvas.SetTop(frame, tl.Y);
            Overlay.Children.Add(frame);
            var label = new TextBlock { Text = board.Name, Foreground = Solid(170, 190, 255), FontSize = 11 };
            Canvas.SetLeft(label, tl.X);
            Canvas.SetTop(label, tl.Y - 17);
            Overlay.Children.Add(label);
        }

        if (_selection?.Current is { IsEmpty: false } mask)
        {
            PixelRect b = mask.Bounds;
            Point tl = ToScreen(new Vector2(b.X, b.Y));
            Point br = ToScreen(new Vector2(b.Right, b.Bottom));
            AddDashed(tl, br);
        }

        DrawVectorLayer();
        DrawFreeTransform();
        DrawMirror();
        _drawRubber?.Invoke();
    }

    private void AddDashed(Point tl, Point br)
    {
        foreach ((Brush brush, double offset) in new[] { ((Brush)Solid(255, 255, 255), 0d), (Solid(0, 0, 0), 4d) })
        {
            var r = new Rectangle
            {
                Width = Math.Max(1, br.X - tl.X),
                Height = Math.Max(1, br.Y - tl.Y),
                Stroke = brush,
                StrokeThickness = 1,
                StrokeDashArray = [4, 4],
                StrokeDashOffset = offset,
            };
            Canvas.SetLeft(r, tl.X);
            Canvas.SetTop(r, tl.Y);
            Overlay.Children.Add(r);
        }
    }

    private void DrawBox(DragBox box, bool ellipse)
    {
        Point tl = ToScreen(new Vector2(box.X, box.Y));
        Point br = ToScreen(new Vector2(box.X + box.Width, box.Y + box.Height));
        Shape shape = ellipse ? new Ellipse() : new Rectangle();
        shape.Width = Math.Max(1, br.X - tl.X);
        shape.Height = Math.Max(1, br.Y - tl.Y);
        shape.Stroke = Solid(255, 255, 255);
        shape.StrokeThickness = 1;
        shape.StrokeDashArray = [4, 3];
        Canvas.SetLeft(shape, tl.X);
        Canvas.SetTop(shape, tl.Y);
        Overlay.Children.Add(shape);
    }

    private void DrawMarquee(Vector2 current)
    {
        switch (_tool)
        {
            case ToolKind.SelectRectangle:
                DrawBox(ShapeDrag.Box(_dragStart, current, false, false), false);
                break;
            case ToolKind.SelectEllipse:
                DrawBox(ShapeDrag.Box(_dragStart, current, false, false), true);
                break;
            default:
                var line = new System.Windows.Shapes.Polyline { Stroke = Solid(255, 255, 255), StrokeThickness = 1, StrokeDashArray = [4, 3] };
                foreach (Vector2 p in _lasso) line.Points.Add(ToScreen(p));
                Overlay.Children.Add(line);
                break;
        }
    }

    private void DrawShapePreview(Vector2 current)
    {
        ModifierKeys m = Keyboard.Modifiers;
        bool shift = m.HasFlag(ModifierKeys.Shift), alt = m.HasFlag(ModifierKeys.Alt);
        switch (_tool)
        {
            case ToolKind.ShapeRectangle:
            case ToolKind.ShapeRoundedRectangle:
                DrawBox(ShapeDrag.Box(_dragStart, current, shift, alt), false);
                break;
            case ToolKind.ShapeEllipse:
                DrawBox(ShapeDrag.Box(_dragStart, current, shift, alt), true);
                break;
            case ToolKind.ShapeLine:
                Vector2 end = shift ? ShapeDrag.SnapAngle(_dragStart, current) : current;
                var line = new Line { X1 = ToScreen(_dragStart).X, Y1 = ToScreen(_dragStart).Y, X2 = ToScreen(end).X, Y2 = ToScreen(end).Y, Stroke = Solid(255, 255, 255), StrokeThickness = 1, StrokeDashArray = [4, 3] };
                Overlay.Children.Add(line);
                break;
            default:   // polygon and star: a circle with the radius that will be used
                float r = Vector2.Distance(_dragStart, current);
                DrawBox(new DragBox(_dragStart.X - r, _dragStart.Y - r, r * 2, r * 2), true);
                break;
        }
    }

    private void DrawMovePreview(Vector2 delta)
    {
        if (_move is null) return;
        PixelRect s = _move.SourceRect;
        Vector2 d = new(MathF.Round(delta.X), MathF.Round(delta.Y));
        DrawBox(new DragBox(s.X + d.X, s.Y + d.Y, s.Width, s.Height), false);
    }

    // ---------- keyboard ----------

    private void OnPreviewKeyUp(object sender, KeyEventArgs e)
    {
        if (e.Key != Key.Space) return;
        _space = false;
        SelectTool(_tool);   // restores the cursor
    }

    private void OnPreviewKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key != Key.Escape) SettleWorker();                // lesson 34: Esc must never wait; every other key (Ctrl+S, Ctrl+Z …) sees a settled document
        if (Keyboard.FocusedElement is TextBox or ComboBox or PasswordBox) return;   // typing must not switch tools
        bool ctrl = Keyboard.Modifiers.HasFlag(ModifierKeys.Control);
        bool shift = Keyboard.Modifiers.HasFlag(ModifierKeys.Shift);

        if (HandleVectorKey(e)) return;
        if (HandleMirrorKey(e)) return;
        if (HandleTransformKey(e)) return;

        if (e.Key == Key.Escape)
        {
            if (_strokeOpen) CancelStroke();
            e.Handled = true;
            return;
        }

        if (e.Key == Key.Space)
        {
            _space = true;
            ViewHost.Cursor = Cursors.Hand;
            e.Handled = true;
            return;
        }

        if (ctrl)
        {
            e.Handled = true;
            switch (e.Key)
            {
                case Key.Z when shift: Redo(); break;
                case Key.Z: Undo(); break;
                case Key.Y: Redo(); break;
                case Key.N: OnNew(this, e); break;
                case Key.O: OnOpen(this, e); break;
                case Key.S when shift: OnSaveAs(this, e); break;
                case Key.S: OnSave(this, e); break;
                case Key.E: OnExport(this, e); break;
                case Key.A: OnSelectAll(this, e); break;
                case Key.D: OnDeselect(this, e); break;
                case Key.I when shift: OnInvertSelection(this, e); break;
                case Key.T: OnBeginTransform(this, e); break;
                case Key.D0 or Key.NumPad0: OnFit(this, e); break;
                case Key.D1 or Key.NumPad1: OnActualSize(this, e); break;
                case Key.OemPlus or Key.Add: ZoomStep(true); break;
                case Key.OemMinus or Key.Subtract: ZoomStep(false); break;
                default: e.Handled = false; break;
            }

            return;
        }

        if (e.Key == Key.X) { _colors.Swap(); e.Handled = true; return; }
        if (e.Key == Key.D) { _colors.Reset(); e.Handled = true; return; }
        if (e.Key is Key.OemOpenBrackets or Key.OemCloseBrackets)
        {
            double factor = e.Key == Key.OemCloseBrackets ? 1.15 : 1 / 1.15;
            SizeSlider.Value = Math.Clamp(SizeSlider.Value * factor, SizeSlider.Minimum, SizeSlider.Maximum);
            e.Handled = true;
            return;
        }

        if (e.Key is >= Key.A and <= Key.Z)
        {
            char letter = (char)('A' + (e.Key - Key.A));
            ToolInfo? tool = ToolCatalog.ForShortcut(letter, shift ? _tool : null);
            if (tool is not null && !NotWired.Contains(tool.Kind))
            {
                SelectTool(tool.Kind);
                e.Handled = true;
            }
        }
    }
}
