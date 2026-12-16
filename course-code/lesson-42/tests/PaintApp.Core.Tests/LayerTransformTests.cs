using System.Numerics;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;
using PaintApp.Core.Transforms;

namespace PaintApp.Core.Tests;

public class LayerTransformTests
{
    private const int W = 24;
    private const int H = 16;
    private static readonly Vector4 Red = new(1, 0, 0, 1);
    private static readonly Vector4 Blue = new(0, 0, 1, 1);

    /// <summary>Same pixels as a <see cref="CpuLayerSurface"/> but reads and writes rows BOTTOM-first, like the GPU surface.</summary>
    private sealed class BottomFirstSurface(CpuLayerSurface inner) : ILayerSurface
    {
        public int Width => inner.Width;
        public int Height => inner.Height;
        public byte[] ReadPixels(PixelRect rect) => PixelRows.FlipVertical(inner.ReadPixels(rect), rect.Width, rect.Height);
        public void WritePixels(PixelRect rect, byte[] rgba) => inner.WritePixels(rect, PixelRows.FlipVertical(rgba, rect.Width, rect.Height));
    }

    private static CpuLayerSurface Layer(Action<CpuLayerSurface>? paint = null)
    {
        var layer = new CpuLayerSurface(W, H);
        paint?.Invoke(layer);
        return layer;
    }

    private static void Fill(CpuLayerSurface layer, int x0, int y0, int x1, int y1, Vector4 color)
    {
        for (int y = y0; y < y1; y++)
            for (int x = x0; x < x1; x++) layer.SetPixel(x, y, color);
    }

    private static byte[] All(ILayerSurface layer) => layer.ReadPixels(new PixelRect(0, 0, layer.Width, layer.Height));

    private static int Count(CpuLayerSurface layer, Func<Vector4, bool> test)
    {
        int n = 0;
        for (int y = 0; y < H; y++)
            for (int x = 0; x < W; x++) if (test(layer.Pixel(x, y))) n++;
        return n;
    }

    private static void FillNoise(CpuLayerSurface layer, int seed)
    {
        var random = new Random(seed);
        for (int y = 0; y < H; y++)
        {
            for (int x = 0; x < W; x++)
            {
                float a = random.Next(256) / 255f;
                layer.SetPixel(x, y, new Vector4(random.NextSingle() * a, random.NextSingle() * a, random.NextSingle() * a, a));
            }
        }
    }

    private static SelectionMask Box(int x0, int y0, int x1, int y1) => SelectionShapes.Rectangle(W, H, x0, y0, x1, y1);

    [Fact]
    public void Begin_WithAnEmptySelection_ReturnsNull() =>
        Assert.Null(LayerTransform.Begin(Layer(), SurfaceRowOrder.TopFirst, SelectionMask.Empty(W, H)));

    [Fact]
    public void Begin_WithoutSelection_LiftsTheWholeLayer() =>
        Assert.Equal(new PixelRect(0, 0, W, H), LayerTransform.Begin(Layer(), SurfaceRowOrder.TopFirst, null)!.SourceRect);

    [Fact]
    public void Move_HardSelection_MovesEveryPixelAndLeavesAHole()
    {
        CpuLayerSurface layer = Layer(l => Fill(l, 2, 2, 6, 6, Red));
        var history = new UndoStack();
        LayerTransform t = LayerTransform.Begin(layer, SurfaceRowOrder.TopFirst, Box(2, 2, 6, 6))!;
        t.Mode = ResampleMode.Nearest;
        t.Matrix = Affine2.Translation(5, 3);

        Assert.True(t.Commit(history));

        Assert.Equal(16, Count(layer, p => p == Red));
        Assert.Equal(Red, layer.Pixel(7, 5));
        Assert.Equal(Red, layer.Pixel(10, 8));
        Assert.Equal(Vector4.Zero, layer.Pixel(2, 2));          // the old place is empty now
        Assert.Equal(1, history.UndoCount);
    }

    [Fact]
    public void Move_OverOpaqueContent_OccludesIt_AndTheVacatedPlaceBecomesTransparent()
    {
        CpuLayerSurface layer = Layer(l => { Fill(l, 0, 0, W, H, Blue); Fill(l, 2, 2, 6, 6, Red); });
        LayerTransform t = LayerTransform.Begin(layer, SurfaceRowOrder.TopFirst, Box(2, 2, 6, 6))!;
        t.Mode = ResampleMode.Nearest;
        t.Matrix = Affine2.Translation(3, 0);
        t.Commit(new UndoStack());

        Assert.Equal(Red, layer.Pixel(5, 3));                    // new red covers what was blue there and what was red
        Assert.Equal(Red, layer.Pixel(8, 3));
        Assert.Equal(Vector4.Zero, layer.Pixel(2, 3));           // the hole: before − lifted = 0
        Assert.Equal(Blue, layer.Pixel(12, 12));                 // untouched
    }

    [Fact]
    public void IdentityAndSingularMatrices_ChangeNothing_AndPushNoHistory()
    {
        CpuLayerSurface layer = Layer(l => FillNoise(l, 4));
        byte[] snapshot = All(layer);
        var history = new UndoStack();
        LayerTransform t = LayerTransform.Begin(layer, SurfaceRowOrder.TopFirst, Box(3, 3, 12, 9))!;

        Assert.False(t.Commit(history));
        t.Matrix = Affine2.Scale(0, 1);
        Assert.False(t.Commit(history));
        t.Matrix = new Affine2(double.NaN, 0, 0, 1, 0, 0);
        Assert.Null(t.Render());

        Assert.Equal(snapshot, All(layer));
        Assert.Equal(0, history.UndoCount);
    }

    [Fact]
    public void RenderAndCancel_NeverWriteToTheLayer()
    {
        CpuLayerSurface layer = Layer(l => FillNoise(l, 8));
        byte[] snapshot = All(layer);
        LayerTransform t = LayerTransform.Begin(layer, SurfaceRowOrder.TopFirst, Box(3, 3, 12, 9))!;
        t.Matrix = Affine2.Rotation(30, 7, 6);

        TransformPatch? preview = t.Render();
        t.Cancel();

        Assert.NotNull(preview);
        Assert.NotEqual(preview!.Before, preview.After);
        Assert.Equal(snapshot, All(layer));
    }

    [Fact]
    public void UndoAndRedo_RestoreTheExactBytes()
    {
        CpuLayerSurface layer = Layer(l => FillNoise(l, 21));
        byte[] original = All(layer);
        var history = new UndoStack();
        SelectionMask ellipse = SelectionShapes.Ellipse(W, H, 11.5f, 8f, 6f, 4f);

        LayerTransform t = LayerTransform.Begin(layer, SurfaceRowOrder.TopFirst, ellipse)!;
        t.Matrix = Affine2.Compose(11.5, 8, 1.3, 0.8, 30, 2, -1);
        Assert.True(t.Commit(history));
        byte[] transformed = All(layer);
        Assert.NotEqual(original, transformed);

        history.Undo();
        Assert.Equal(original, All(layer));
        history.Redo();
        Assert.Equal(transformed, All(layer));
    }

    [Fact]
    public void ABottomFirstSurface_GivesTheSameImageAsATopFirstSurface()
    {
        CpuLayerSurface top = Layer(l => FillNoise(l, 33));
        CpuLayerSurface bottomInner = Layer(l => FillNoise(l, 33));
        var bottom = new BottomFirstSurface(bottomInner);
        SelectionMask mask = SelectionShapes.Ellipse(W, H, 10f, 7f, 7f, 5f);
        Affine2 m = Affine2.Compose(10, 7, 0.9, 1.1, 40, 3, 2);

        LayerTransform a = LayerTransform.Begin(top, SurfaceRowOrder.TopFirst, mask)!;
        LayerTransform b = LayerTransform.Begin(bottom, SurfaceRowOrder.BottomFirst, mask)!;
        a.Matrix = b.Matrix = m;
        a.Commit(new UndoStack());
        b.Commit(new UndoStack());

        Assert.Equal(All(top), All(bottomInner));
    }

    [Fact]
    public void Rotate90_Nearest_KeepsEveryPixel_ExactPermutationOfASquare()
    {
        CpuLayerSurface layer = Layer(l => { Fill(l, 4, 4, 10, 10, Blue); Fill(l, 4, 4, 7, 5, Red); });
        LayerTransform t = LayerTransform.Begin(layer, SurfaceRowOrder.TopFirst, Box(4, 4, 10, 10))!;
        t.Mode = ResampleMode.Nearest;
        t.Matrix = Affine2.Rotation(90, 7, 7);
        t.Commit(new UndoStack());

        Assert.Equal(3, Count(layer, p => p == Red));
        Assert.Equal(33, Count(layer, p => p == Blue));
        Assert.Equal(Red, layer.Pixel(9, 4));   // the red strip was along the top-left; clockwise it is along the top-right going down
        Assert.Equal(Red, layer.Pixel(9, 6));
    }

    [Fact]
    public void SoftSelection_AlmostIdentity_IsExactAtHardPixels_AndBoundedAtTheFeather()
    {
        // A documented limitation of "over": a half-covered opaque pixel is lifted at 50 % alpha and put back over a 50 % hole,
        // giving 1 − c + c² = 75 % alpha. The deficit is at most 255·c·(1−c) ≤ 64 levels.
        CpuLayerSurface layer = Layer(l => Fill(l, 0, 0, W, H, Red));
        byte[] before = All(layer);
        SelectionMask soft = Box(6, 4, 18, 12).Feather(3f);
        LayerTransform t = LayerTransform.Begin(layer, SurfaceRowOrder.TopFirst, soft)!;
        t.Matrix = Affine2.Rotation(360, 12, 8);   // numerically ~identity, but not the identity matrix
        Assert.True(t.Commit(new UndoStack()));
        byte[] after = All(layer);

        int softPixels = 0;
        for (int y = 0; y < H; y++)
        {
            for (int x = 0; x < W; x++)
            {
                int i = (y * W + x) * 4;
                int deficit = before[i + 3] - after[i + 3];
                byte c = soft[x, y];
                if (c == 0 || c == 255) Assert.Equal(before[i + 3], after[i + 3]);
                else softPixels++;
                Assert.InRange(deficit, 0, 66);
            }
        }
        Assert.True(softPixels > 10);
    }

    [Fact]
    public void Commit_TransformsTheSelectionToo_AndOneUndoRestoresBoth()
    {
        CpuLayerSurface layer = Layer(l => Fill(l, 2, 2, 8, 8, Red));
        var history = new UndoStack();
        var state = new SelectionState(W, H, history);
        state.Apply(Box(2, 2, 8, 8), SelectionOp.Replace);
        int stepsBefore = history.UndoCount;

        LayerTransform t = LayerTransform.Begin(layer, SurfaceRowOrder.TopFirst, state.Current)!;
        t.Mode = ResampleMode.Nearest;
        t.Matrix = Affine2.Translation(4, 0);
        Assert.True(t.Commit(history, state));

        Assert.Equal(stepsBefore + 1, history.UndoCount);                // pixels + selection = ONE step
        Assert.Equal(new PixelRect(6, 2, 6, 6), state.Current!.Bounds);
        Assert.Equal(Red, layer.Pixel(11, 5));

        history.Undo();
        Assert.Equal(new PixelRect(2, 2, 6, 6), state.Current!.Bounds);
        Assert.Equal(Red, layer.Pixel(2, 5));
        Assert.Equal(Vector4.Zero, layer.Pixel(11, 5));
    }

    [Fact]
    public void ContentMovedOutsideTheCanvas_IsCropped_AndUndoBringsItBack()
    {
        CpuLayerSurface layer = Layer(l => Fill(l, 18, 4, 24, 10, Red));
        byte[] original = All(layer);
        var history = new UndoStack();
        LayerTransform t = LayerTransform.Begin(layer, SurfaceRowOrder.TopFirst, Box(18, 4, 24, 10))!;
        t.Mode = ResampleMode.Nearest;
        t.Matrix = Affine2.Translation(3, 0);
        t.Commit(history);

        Assert.Equal(18, Count(layer, p => p == Red));   // 3 of 6 columns remain
        history.Undo();
        Assert.Equal(original, All(layer));
    }
}
