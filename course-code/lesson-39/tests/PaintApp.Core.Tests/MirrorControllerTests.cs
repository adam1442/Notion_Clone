using System.ComponentModel;
using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 32c: the mirror as a user reaches it — presets, guides, dragging the axis, and a real stroke through the runner.</summary>
public class MirrorControllerTests
{
    private static StrokeAssist Preset(MirrorPreset preset, int w = 200, int h = 100)
    {
        var assist = new StrokeAssist();
        MirrorSetup.Apply(assist, preset, w, h);
        return assist;
    }

    private static StrokePoint P(float x, float y) => new(new Vector2(x, y), 1f);

    // ───────────── presets ─────────────

    [Theory]
    [InlineData(MirrorPreset.Vertical, SymmetryKind.Vertical)]
    [InlineData(MirrorPreset.Horizontal, SymmetryKind.Horizontal)]
    [InlineData(MirrorPreset.Quad, SymmetryKind.Both)]
    [InlineData(MirrorPreset.Diagonal, SymmetryKind.Line)]
    [InlineData(MirrorPreset.Radial6, SymmetryKind.Radial)]
    [InlineData(MirrorPreset.Mandala8, SymmetryKind.Kaleidoscope)]
    public void EveryPreset_SetsItsKind_AndPutsTheAxisInTheMiddleOfTheCanvas(MirrorPreset preset, SymmetryKind kind)
    {
        StrokeAssist assist = Preset(preset, 1920, 1080);
        Assert.Equal(kind, assist.Symmetry);
        Assert.Equal(new Vector2(960, 540), assist.Axis);
    }

    [Fact]
    public void PresetDetails_AreSet()
    {
        Assert.Equal(45f, Preset(MirrorPreset.Diagonal).AxisAngleDegrees);
        Assert.Equal(6, Preset(MirrorPreset.Radial6).RadialCount);
        StrokeAssist mandala = Preset(MirrorPreset.Mandala8);
        Assert.Equal(8, mandala.RadialCount);
        Assert.Equal(90f, mandala.AxisAngleDegrees);
    }

    [Fact]
    public void Off_SwitchesTheSymmetryOff_AndLeavesTheAxisWhereTheUserPutIt()
    {
        StrokeAssist assist = Preset(MirrorPreset.Vertical);
        assist.Axis = new Vector2(33, 44);
        MirrorSetup.Apply(assist, MirrorPreset.Off, 200, 100);
        Assert.Equal(SymmetryKind.None, assist.Symmetry);
        Assert.Equal(new Vector2(33, 44), assist.Axis);
    }

    [Fact]
    public void WithoutCentering_VerticalMirrorsAcrossTheLeftEdge_SoTheCopyIsOutsideTheCanvas()
    {
        var raw = new StrokeAssist { Symmetry = SymmetryKind.Vertical };      // the old default: axis (0, 0)
        var dabs = new List<Dab> { new(new Vector2(60, 50), 20f) };
        SymmetryMath.Expand(dabs, 0, raw);
        Assert.Equal(-60f, dabs[1].Position.X, 3);                            // x' = 2·0 − 60: off the canvas

        StrokeAssist centered = Preset(MirrorPreset.Vertical);                // our fix
        dabs = [new Dab(new Vector2(60, 50), 20f)];
        SymmetryMath.Expand(dabs, 0, centered);
        Assert.Equal(140f, dabs[1].Position.X, 3);                            // x' = 2·100 − 60
    }

    [Fact]
    public void FitToCanvas_CentersAnAxisThatIsOutsideOrUntouched_ButKeepsOneThatIsInside()
    {
        var fresh = new StrokeAssist();
        MirrorSetup.FitToCanvas(fresh, 400, 200);
        Assert.Equal(new Vector2(200, 100), fresh.Axis);

        var inside = new StrokeAssist { Axis = new Vector2(50, 60) };
        MirrorSetup.FitToCanvas(inside, 400, 200);
        Assert.Equal(new Vector2(50, 60), inside.Axis);

        var outside = new StrokeAssist { Axis = new Vector2(900, 60) };
        MirrorSetup.FitToCanvas(outside, 400, 200);
        Assert.Equal(new Vector2(200, 100), outside.Axis);
    }

    // ───────────── change notification ─────────────

    [Fact]
    public void EveryRealChange_RaisesOnce_AndTheSameValueRaisesNothing()
    {
        var assist = new StrokeAssist();
        var names = new List<string?>();
        assist.PropertyChanged += (_, e) => names.Add(e.PropertyName);

        assist.Symmetry = SymmetryKind.Vertical;
        assist.Symmetry = SymmetryKind.Vertical;                              // same value
        assist.RadialCount = 99;                                              // clamped to 32: a change
        assist.RadialCount = 32;                                              // already 32
        assist.AxisAngleDegrees = 270;                                        // folds to 90 = the default: no change
        assist.AxisAngleDegrees = 45;
        assist.SmoothingLength = 500;                                         // clamped to 200
        assist.SmoothingLength = 200;
        assist.CatchUp = true;                                                // default already true

        Assert.Equal(["Symmetry", "RadialCount", "AxisAngleDegrees", "SmoothingLength"], names);
    }

    [Fact]
    public void ChangingTheAxis_AlsoNotifiesAxisXAndAxisY_SoTheSlidersFollowTheDrag()
    {
        var assist = new StrokeAssist();
        var names = new List<string?>();
        ((INotifyPropertyChanged)assist).PropertyChanged += (_, e) => names.Add(e.PropertyName);
        assist.AxisX = 10;
        Assert.Equal(["Axis", "AxisX", "AxisY"], names);
    }

    // ───────────── guides ─────────────

    [Fact]
    public void Overlay_Vertical_IsOneGuideThroughTheCenter_WithADotButNoKnob()
    {
        var mirror = new MirrorController(Preset(MirrorPreset.Vertical));
        MirrorOverlay o = mirror.Overlay(new PixelRect(0, 0, 200, 100), 1f);
        GuideSegment g = Assert.Single(o.Guides);
        Assert.Equal(new Vector2(100, 0), g.A);
        Assert.Equal(new Vector2(100, 100), g.B);
        Assert.Equal(new Vector2(100, 50), o.Center);
        Assert.Null(o.Knob);
    }

    [Theory]
    [InlineData(MirrorPreset.Quad, 2)]
    [InlineData(MirrorPreset.Diagonal, 1)]
    [InlineData(MirrorPreset.Radial6, 6)]
    [InlineData(MirrorPreset.Mandala8, 8)]
    public void Overlay_GuideCountFollowsThePreset(MirrorPreset preset, int guides) =>
        Assert.Equal(guides, new MirrorController(Preset(preset)).Overlay(new PixelRect(0, 0, 200, 100), 1f).Guides.Count);

    [Fact]
    public void Overlay_Off_ShowsNothing_AndAZoomedOutViewClipsTheGuide()
    {
        Assert.Empty(new MirrorController(Preset(MirrorPreset.Off)).Overlay(new PixelRect(0, 0, 200, 100), 1f).Guides);

        var mirror = new MirrorController(Preset(MirrorPreset.Vertical));
        GuideSegment g = Assert.Single(mirror.Overlay(new PixelRect(0, 20, 150, 30), 1f).Guides);   // only y 20..50 is visible
        Assert.Equal(new Vector2(100, 20), g.A);
        Assert.Equal(new Vector2(100, 50), g.B);
        Assert.Empty(mirror.Overlay(new PixelRect(0, 0, 50, 100), 1f).Guides);                       // the line is outside the view
    }

    [Fact]
    public void Overlay_LineAndMandala_HaveARotateKnobOnTheLine_AtAConstantScreenDistance()
    {
        var mirror = new MirrorController(Preset(MirrorPreset.Diagonal));
        Vector2 knob1 = mirror.Overlay(new PixelRect(0, 0, 200, 100), 1f).Knob!.Value;
        Vector2 knob2 = mirror.Overlay(new PixelRect(0, 0, 200, 100), 2f).Knob!.Value;
        Assert.Equal(SymmetryAxisEditor.RotateArmPx, Vector2.Distance(mirror.Assist.Axis, knob1), 2);
        Assert.Equal(SymmetryAxisEditor.RotateArmPx / 2, Vector2.Distance(mirror.Assist.Axis, knob2), 2);   // zoomed in: nearer in canvas pixels
    }

    // ───────────── dragging ─────────────

    [Fact]
    public void WhenEditAxisIsOff_NothingCanBeGrabbed_SoPaintingOnTheDotStillPaints()
    {
        var mirror = new MirrorController(Preset(MirrorPreset.Vertical));
        Assert.False(mirror.PointerDown(new Vector2(100, 50), 1f));
        Assert.Equal(MirrorCursor.None, mirror.CursorAt(new Vector2(100, 50), 1f));
        Assert.False(mirror.Overlay(new PixelRect(0, 0, 200, 100), 1f).Draggable);
    }

    [Fact]
    public void DraggingTheCenter_MovesTheAxis_AndEscapePutsItBack()
    {
        var mirror = new MirrorController(Preset(MirrorPreset.Vertical)) { EditAxis = true };
        Assert.Equal(MirrorCursor.Move, mirror.CursorAt(new Vector2(102, 51), 1f));
        Assert.True(mirror.PointerDown(new Vector2(102, 51), 1f));
        mirror.PointerMove(new Vector2(132, 61), false);
        Assert.Equal(new Vector2(130, 60), mirror.Assist.Axis);               // moved by the drag delta (30, 10), not jumped to the pointer
        mirror.PointerUp();
        Assert.False(mirror.IsDragging);

        Assert.True(mirror.PointerDown(new Vector2(130, 60), 1f));
        mirror.PointerMove(new Vector2(10, 10), false);
        mirror.Cancel();
        Assert.Equal(new Vector2(130, 60), mirror.Assist.Axis);
    }

    [Fact]
    public void DraggingTheKnob_TurnsTheLine_ShiftSnapsToFifteenDegrees()
    {
        var mirror = new MirrorController(Preset(MirrorPreset.Diagonal)) { EditAxis = true };
        Vector2 knob = mirror.Overlay(new PixelRect(0, 0, 200, 100), 1f).Knob!.Value;
        Assert.Equal(MirrorCursor.Rotate, mirror.CursorAt(knob, 1f));
        Assert.True(mirror.PointerDown(knob, 1f));
        mirror.PointerMove(mirror.Assist.Axis + new Vector2(100, 0), false);   // straight right of the center: 0°
        Assert.Equal(0f, mirror.Assist.AxisAngleDegrees, 3);
        mirror.PointerMove(mirror.Assist.Axis + new Vector2(100, 37), true);   // 20.3° → snaps to 15°
        Assert.Equal(15f, mirror.Assist.AxisAngleDegrees, 3);
    }

    [Fact]
    public void TurningEditAxisOffDuringADrag_CancelsIt()
    {
        var mirror = new MirrorController(Preset(MirrorPreset.Vertical)) { EditAxis = true };
        mirror.PointerDown(new Vector2(100, 50), 1f);
        mirror.PointerMove(new Vector2(150, 50), false);
        mirror.EditAxis = false;
        Assert.False(mirror.IsDragging);
        Assert.Equal(new Vector2(100, 50), mirror.Assist.Axis);
    }

    // ───────────── a real stroke ─────────────

    [Fact]
    public void DiagonalMirror_ThroughTheRunner_MakesAPictureThatIsItsOwnTranspose()
    {
        var surface = new CpuLayerSurface(100, 100);
        var layer = new Layer(Guid.NewGuid(), "L", surface);
        var runner = new CpuStrokeRunner();
        MirrorSetup.Apply(runner.Assist, MirrorPreset.Diagonal, 100, 100);   // the line y = x through (50, 50)
        var brush = new BrushSettings { Diameter = 14f, Hardness = 0.6f, Color = new Vector4(1, 0, 0, 1) };

        runner.Begin(layer, brush, P(10, 30), null, seed: 3);
        runner.Extend([P(25, 34), P(40, 33)]);
        runner.End();

        int painted = 0;
        for (int y = 0; y < 100; y++)
        {
            for (int x = 0; x < 100; x++)
            {
                float a = surface.Pixel(x, y).W, b = surface.Pixel(y, x).W;
                if (a > 0) painted++;
                Assert.True(Math.Abs(a - b) <= 1.5f / 255f, $"({x},{y}) = {a} but ({y},{x}) = {b}");
            }
        }

        Assert.True(painted > 300);                                          // both the stroke and its reflection exist
        Assert.True(surface.Pixel(25, 34).W > 0 && surface.Pixel(34, 25).W > 0);
    }

    [Fact]
    public void QuadMirror_ThroughTheRunner_PaintsFourCopies()
    {
        var surface = new CpuLayerSurface(100, 100);
        var runner = new CpuStrokeRunner();
        MirrorSetup.Apply(runner.Assist, MirrorPreset.Quad, 100, 100);
        var brush = new BrushSettings { Diameter = 10f, Hardness = 1f, Color = new Vector4(0, 1, 0, 1) };

        runner.Begin(new Layer(Guid.NewGuid(), "L", surface), brush, P(20, 30), null, seed: 1);
        runner.End();

        foreach ((int x, int y) in new[] { (20, 30), (80, 30), (20, 70), (80, 70) })
            Assert.True(surface.Pixel(x, y).W > 0.9f, $"no dab at {x},{y}");
        Assert.Equal(0f, surface.Pixel(50, 50).W);
    }
}
