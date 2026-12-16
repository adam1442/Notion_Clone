using System.Numerics;
using System.Text;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Rendering;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 18b: layer tree, groups (isolated and Pass Through) and masks. Everything runs on the CPU reference; no OpenGL call is made.</summary>
public class GroupMaskTests
{
    private const int W = 8;
    private const int H = 8;
    private static readonly PixelRect All = new(0, 0, W, H);
    private static readonly Vector4 Red = new(1f, 0f, 0f, 1f);
    private static readonly Vector4 Blue = new(0f, 0f, 1f, 1f);
    private static readonly Vector4 White = new(1f, 1f, 1f, 1f);

    private static (LayerTreeEditor Editor, LayerTree Tree, UndoStack History) NewDocument()
    {
        var tree = new LayerTree();
        var history = new UndoStack();
        return (new LayerTreeEditor(tree, history, new CpuLayerSurfaceFactory(), new CanvasSize(W, H)), tree, history);
    }

    private static Layer SolidLayer(LayerTreeEditor editor, Vector4 straight, LayerGroup? parent = null)
    {
        Layer layer = editor.AddLayer(parent);
        ((CpuLayerSurface)layer.Surface).Fill(All, straight);
        return layer;
    }

    private static Vector4 Pixel(LayerTree tree, int x = 0, int y = 0) => TreeCompositor.FlattenPixel(tree.Root, x, y);

    private static void Close(Vector4 expected, Vector4 actual, float epsilon = 0.01f)
    {
        Assert.True(MathF.Abs(expected.X - actual.X) <= epsilon && MathF.Abs(expected.Y - actual.Y) <= epsilon
                    && MathF.Abs(expected.Z - actual.Z) <= epsilon && MathF.Abs(expected.W - actual.W) <= epsilon,
            $"expected {expected} but got {actual}");
    }

    /// <summary>A text picture of the tree (names, nesting, properties) used to compare states.</summary>
    private static string Describe(LayerTree tree)
    {
        var sb = new StringBuilder();
        void Walk(LayerGroup group, int depth)
        {
            foreach (ILayerNode node in group.Children)
            {
                sb.Append(' ', depth * 2).Append(node.Name).Append(" o=").Append(node.Opacity.ToString("0.00")).Append(node.Visible ? "" : " hidden")
                  .Append(node.Mask is null ? "" : node.Mask.Enabled ? " mask" : " mask-off").Append(node is LayerGroup { PassThrough: false } ? " isolated" : "").AppendLine();
                if (node is LayerGroup inner) Walk(inner, depth + 1);
            }
        }

        Walk(tree.Root, 0);
        return sb.ToString();
    }

    // ----- masks -----

    [Theory]
    [InlineData(1f, 1f, 1f, 1f, 1f)]
    [InlineData(0f, 0f, 0f, 1f, 0f)]
    [InlineData(0.5f, 0.5f, 0.5f, 1f, 0.5f)]
    [InlineData(0f, 0f, 0f, 0f, 0f)]
    public void Coverage_IsWhiteOneBlackZeroGrayInBetween(float r, float g, float b, float a, float expected)
    {
        Assert.Equal(expected, LayerMask.Coverage(new Vector4(r, g, b, a)), 4);
    }

    [Fact]
    public void Coverage_WeightsSumToOne_AndStaysInRange()
    {
        Assert.Equal(1f, LayerMask.Coverage(new Vector4(1f, 1f, 1f, 1f)), 4);
        Assert.Equal(1f, LayerMask.Coverage(new Vector4(2f, 2f, 2f, 1f)), 4);   // clamped
        Assert.Equal(0.2126f, LayerMask.Coverage(new Vector4(1f, 0f, 0f, 1f)), 4);
    }

    [Fact]
    public void Mask_RevealAllChangesNothing_HideAllHidesEverything()
    {
        var (editor, tree, _) = NewDocument();
        Layer layer = SolidLayer(editor, Red);

        editor.AddMask(layer, MaskFill.RevealAll);
        Close(Red, Pixel(tree));

        editor.RemoveMask(layer);
        editor.AddMask(layer, MaskFill.HideAll);
        Close(Vector4.Zero, Pixel(tree));
    }

    [Fact]
    public void Mask_GrayScalesColorAndAlpha()
    {
        var (editor, tree, _) = NewDocument();
        Layer layer = SolidLayer(editor, Red);
        LayerMask mask = editor.AddMask(layer)!;
        ((CpuLayerSurface)mask.Surface).Fill(All, new Vector4(0.5f, 0.5f, 0.5f, 1f));

        Close(new Vector4(0.5f, 0f, 0f, 0.5f), Pixel(tree));
    }

    [Fact]
    public void PaintingOnTheMask_RevealsOnlyThere_LeavesLayerPixelsAlone_AndUndoes()
    {
        var (editor, tree, history) = NewDocument();
        Layer layer = SolidLayer(editor, Red);
        LayerMask mask = editor.AddMask(layer, MaskFill.HideAll)!;

        var rect = new PixelRect(2, 2, 3, 3);
        var surface = (CpuLayerSurface)mask.Surface;
        byte[] before = surface.ReadPixels(rect);
        surface.Fill(rect, White);
        history.Push(new PixelPatchCommand("Paint mask", surface, rect, before, surface.ReadPixels(rect)));

        Close(Red, Pixel(tree, 3, 3));
        Close(Vector4.Zero, Pixel(tree, 0, 0));
        Close(Red, ((CpuLayerSurface)layer.Surface).Pixel(0, 0));   // the layer itself was never touched

        history.Undo();
        Close(Vector4.Zero, Pixel(tree, 3, 3));
        history.Redo();
        Close(Red, Pixel(tree, 3, 3));
    }

    [Fact]
    public void DisabledMask_IsIgnored_AndTheSwitchUndoes()
    {
        var (editor, tree, history) = NewDocument();
        Layer layer = SolidLayer(editor, Red);
        editor.AddMask(layer, MaskFill.HideAll);

        editor.SetMaskEnabled(layer, false);
        Close(Red, Pixel(tree));
        history.Undo();
        Close(Vector4.Zero, Pixel(tree));
    }

    [Fact]
    public void AddMask_OnlyOnce_AndRemoveUndoBringsTheSameMaskBack()
    {
        var (editor, _, history) = NewDocument();
        Layer layer = SolidLayer(editor, Red);

        LayerMask first = editor.AddMask(layer)!;
        Assert.Null(editor.AddMask(layer));

        editor.RemoveMask(layer);
        Assert.Null(layer.Mask);
        history.Undo();
        Assert.Same(first, layer.Mask);
        history.Undo();
        Assert.Null(layer.Mask);
        Assert.False(editor.RemoveMask(layer));
    }

    [Fact]
    public void ApplyMask_BakesPixels_RemovesMask_KeepsThePicture_AndUndoesAsOneStep()
    {
        var (editor, tree, history) = NewDocument();
        Layer layer = SolidLayer(editor, Red);
        LayerMask mask = editor.AddMask(layer)!;
        ((CpuLayerSurface)mask.Surface).Fill(All, new Vector4(0.5f, 0.5f, 0.5f, 1f));
        Vector4 shown = Pixel(tree);
        int steps = history.UndoCount;

        Assert.True(editor.ApplyMask(layer));
        Assert.Null(layer.Mask);
        Close(shown, Pixel(tree));
        Close(shown, ((CpuLayerSurface)layer.Surface).Pixel(0, 0));
        Assert.Equal(steps + 1, history.UndoCount);

        history.Undo();
        Assert.Same(mask, layer.Mask);
        Close(Red, ((CpuLayerSurface)layer.Surface).Pixel(0, 0));
        Close(shown, Pixel(tree));
    }

    [Fact]
    public void ApplyMask_IsRefusedForLockedLayersLayersWithoutMaskAndGroups()
    {
        var (editor, _, _) = NewDocument();
        Layer plain = SolidLayer(editor, Red);
        Assert.False(editor.ApplyMask(plain));

        Layer locked = SolidLayer(editor, Blue);
        editor.AddMask(locked);
        locked.Locked = true;
        Assert.False(editor.ApplyMask(locked));
        Assert.NotNull(locked.Mask);
    }

    // ----- structure -----

    [Fact]
    public void Tree_AddMoveAndParentOf()
    {
        var (editor, tree, history) = NewDocument();
        Layer a = editor.AddLayer();
        LayerGroup g = editor.AddGroup();
        Layer b = editor.AddLayer(g);

        Assert.Same(tree.Root, tree.ParentOf(a));
        Assert.Same(g, tree.ParentOf(b));
        Assert.Null(tree.ParentOf(tree.Root));
        Assert.Equal([a, b], tree.Layers().ToArray());

        Assert.True(editor.Move(a, g, 0));
        Assert.Same(g, tree.ParentOf(a));
        Assert.Equal([a, b], g.Children.ToArray());

        history.Undo();
        Assert.Same(tree.Root, tree.ParentOf(a));
    }

    [Fact]
    public void Move_RefusesCyclesAndTheRoot()
    {
        var (editor, tree, _) = NewDocument();
        editor.AddLayer();
        LayerGroup outer = editor.AddGroup();
        LayerGroup inner = editor.AddGroup(outer);

        Assert.False(editor.Move(outer, inner, 0));
        Assert.False(editor.Move(outer, outer, 0));
        Assert.False(editor.Move(tree.Root, outer, 0));
        Assert.Throws<InvalidOperationException>(() => tree.Move(outer, inner, 0));
        Assert.Throws<InvalidOperationException>(() => tree.Remove(tree.Root));
    }

    [Fact]
    public void Move_WithinTheSameParentReorders_AndNoOpReturnsFalse()
    {
        var (editor, tree, history) = NewDocument();
        Layer a = editor.AddLayer();
        Layer b = editor.AddLayer();
        Layer c = editor.AddLayer();

        Assert.False(editor.Move(a, tree.Root, 0));
        Assert.True(editor.Move(a, tree.Root, 99));   // clamped to the top
        Assert.Equal([b, c, a], tree.Root.Children.ToArray());
        history.Undo();
        Assert.Equal([a, b, c], tree.Root.Children.ToArray());
    }

    [Fact]
    public void Delete_KeepsAtLeastOneLayer_CountsMemory_AndUndoRestoresTheSubtree()
    {
        var (editor, tree, history) = NewDocument();
        Layer only = editor.AddLayer();
        Assert.False(editor.Delete(only));

        LayerGroup g = editor.AddGroup();
        Layer inside = editor.AddLayer(g);
        Assert.False(editor.Delete(tree.Root));

        long bytesBefore = history.TotalBytes;
        Assert.True(editor.Delete(g));
        Assert.Equal(bytesBefore + W * H * 4, history.TotalBytes);
        Assert.False(tree.Contains(inside));

        history.Undo();
        Assert.Same(g, tree.ParentOf(inside) );
        Assert.True(tree.Contains(g));
    }

    [Fact]
    public void Delete_OfAGroupHoldingEveryLayerIsRefused()
    {
        var (editor, _, _) = NewDocument();
        LayerGroup g = editor.AddGroup();
        editor.AddLayer(g);
        Assert.False(editor.Delete(g));
    }

    [Fact]
    public void Group_PutsNodesInANewGroupAtTheTopmostPlace_AndUngroupReverses()
    {
        var (editor, tree, history) = NewDocument();
        Layer a = editor.AddLayer();
        Layer b = editor.AddLayer();
        Layer c = editor.AddLayer();

        LayerGroup? g = editor.Group([c, a]);   // order of the argument does not matter
        Assert.NotNull(g);
        Assert.Equal([b, g], tree.Root.Children.ToArray());
        Assert.Equal([a, c], g.Children.ToArray());

        history.Undo();
        Assert.Equal([a, b, c], tree.Root.Children.ToArray());
        history.Redo();
        Assert.Equal([b, g], tree.Root.Children.ToArray());

        Assert.True(editor.Ungroup(g));
        Assert.Equal([b, a, c], tree.Root.Children.ToArray());
        Assert.Empty(g.Children);
        history.Undo();
        Assert.Equal([a, c], g.Children.ToArray());
    }

    [Fact]
    public void Group_RefusesEmptyMixedParentsAndTheRoot()
    {
        var (editor, tree, _) = NewDocument();
        Layer a = editor.AddLayer();
        LayerGroup g = editor.AddGroup();
        Layer b = editor.AddLayer(g);

        Assert.Null(editor.Group([]));
        Assert.Null(editor.Group([a, b]));
        Assert.Null(editor.Group([tree.Root]));
        Assert.False(editor.Ungroup(new LayerGroup(Guid.NewGuid(), "stranger")));
    }

    [Fact]
    public void PropertyEdits_Undo_AndSettingTheSameValueIsNotAStep()
    {
        var (editor, _, history) = NewDocument();
        Layer layer = editor.AddLayer();
        LayerGroup g = editor.AddGroup();
        int steps = history.UndoCount;

        editor.SetOpacity(layer, 0.3f);
        editor.SetVisible(layer, false);
        editor.SetBlendMode(layer, BlendMode.Multiply);
        editor.SetPassThrough(g, false);
        editor.Rename(g, "Hair");
        Assert.Equal(steps + 5, history.UndoCount);

        editor.SetOpacity(layer, 0.3f);
        editor.SetPassThrough(g, false);
        Assert.Equal(steps + 5, history.UndoCount);

        while (history.UndoCount > steps) history.Undo();
        Assert.Equal(1f, layer.Opacity);
        Assert.True(layer.Visible);
        Assert.Equal(BlendMode.Normal, layer.BlendMode);
        Assert.True(g.PassThrough);
        Assert.Equal("Group 1", g.Name);
    }

    // ----- compositing -----

    [Fact]
    public void GroupInvariance_DefaultGroupsDoNotChangeThePicture()
    {
        // W3C: "Adding or removing grouping with default attributes shall not show visual differences" (Normal blending, opacity 1).
        for (int seed = 1; seed <= 20; seed++)
        {
            var rng = new Random(seed);
            var (editor, tree, _) = NewDocument();
            var layers = new List<ILayerNode>();
            for (int i = 0; i < 4; i++)
            {
                Layer layer = editor.AddLayer();
                var surface = (CpuLayerSurface)layer.Surface;
                for (int y = 0; y < H; y++)
                {
                    for (int x = 0; x < W; x++)
                        surface.Fill(new PixelRect(x, y, 1, 1), new Vector4(rng.NextSingle(), rng.NextSingle(), rng.NextSingle(), rng.NextSingle()));
                }

                layer.Opacity = 0.4f + 0.6f * rng.NextSingle();
                layers.Add(layer);
            }

            Vector4[] flat = Snapshot(tree);
            LayerGroup g = editor.Group([layers[1], layers[2]])!;
            AssertSame(flat, Snapshot(tree));                     // Pass Through group

            editor.SetPassThrough(g, false);
            AssertSame(flat, Snapshot(tree));                     // isolated Normal group, opacity 1

            editor.Ungroup(g);
            AssertSame(flat, Snapshot(tree));
        }

        static Vector4[] Snapshot(LayerTree t) =>
            [.. Enumerable.Range(0, W * H).Select(i => TreeCompositor.FlattenPixel(t.Root, i % W, i / W))];

        static void AssertSame(Vector4[] expected, Vector4[] actual)
        {
            for (int i = 0; i < expected.Length; i++) Close(expected[i], actual[i], 0.0001f);
        }
    }

    [Fact]
    public void PassThrough_LetsAChildMultiplyWithWhatIsBelow_IsolatedDoesNot()
    {
        var (editor, tree, _) = NewDocument();
        SolidLayer(editor, new Vector4(1f, 0.5f, 0f, 1f));                // orange background
        LayerGroup g = editor.AddGroup();
        Layer child = SolidLayer(editor, Blue, g);
        editor.SetBlendMode(child, BlendMode.Multiply);

        Close(new Vector4(0f, 0f, 0f, 1f), Pixel(tree));                    // Pass Through: blue x orange = black

        editor.SetPassThrough(g, false);
        Close(new Vector4(0f, 0f, 1f, 1f), Pixel(tree));                    // isolated: Multiply on a transparent backdrop = the color itself
    }

    [Fact]
    public void IsolatedGroupOpacity_AppliesToTheFlattenedGroup_NotToEachChild()
    {
        var (editor, tree, _) = NewDocument();
        SolidLayer(editor, White);
        LayerGroup g = editor.AddGroup();
        SolidLayer(editor, Red, g);
        SolidLayer(editor, Blue, g);
        editor.SetPassThrough(g, false);
        editor.SetOpacity(g, 0.5f);

        Close(new Vector4(0.5f, 0.5f, 1f, 1f), Pixel(tree));                // the red below is NOT visible through the blue

        var (editor2, tree2, _) = NewDocument();                             // the same with opacity on each layer
        SolidLayer(editor2, White);
        Layer r = SolidLayer(editor2, Red);
        Layer b = SolidLayer(editor2, Blue);
        editor2.SetOpacity(r, 0.5f);
        editor2.SetOpacity(b, 0.5f);
        Close(new Vector4(0.5f, 0.25f, 0.75f, 1f), Pixel(tree2));
    }

    [Theory]
    [InlineData(0f, 1f, 1f, 1f)]
    [InlineData(0.5f, 0.5f, 0.5f, 1f)]
    [InlineData(1f, 0f, 0f, 1f)]
    public void PassThroughOpacity_IsAStraightMixBetweenBackdropAndFullEffect(float opacity, float r, float g, float b)
    {
        var (editor, tree, _) = NewDocument();
        SolidLayer(editor, White);
        LayerGroup group = editor.AddGroup();
        Layer child = SolidLayer(editor, Blue, group);
        editor.SetBlendMode(child, BlendMode.Multiply);   // full effect: white x blue = blue
        editor.SetOpacity(group, opacity);

        Close(new Vector4(r, g, b, 1f), Pixel(tree));
    }

    [Fact]
    public void GroupMask_HidesChildrenWhereBlack_ForBothGroupKinds()
    {
        foreach (bool passThrough in new[] { true, false })
        {
            var (editor, tree, _) = NewDocument();
            SolidLayer(editor, White);
            LayerGroup g = editor.AddGroup();
            SolidLayer(editor, Red, g);
            editor.SetPassThrough(g, passThrough);
            LayerMask mask = editor.AddMask(g, MaskFill.HideAll)!;
            ((CpuLayerSurface)mask.Surface).Fill(new PixelRect(0, 0, 4, H), White);

            Close(Red, Pixel(tree, 1, 1));
            Close(White, Pixel(tree, 6, 1));
        }
    }

    [Fact]
    public void HiddenGroup_HidesEverythingInsideIt_EvenNestedGroups()
    {
        var (editor, tree, _) = NewDocument();
        LayerGroup outer = editor.AddGroup();
        LayerGroup inner = editor.AddGroup(outer);
        SolidLayer(editor, Red, inner);

        Close(Red, Pixel(tree));
        editor.SetVisible(outer, false);
        Close(Vector4.Zero, Pixel(tree));
        editor.SetVisible(outer, true);
        editor.SetVisible(inner, false);
        Close(Vector4.Zero, Pixel(tree));
    }

    [Fact]
    public void NestedIsolatedOpacitiesMultiply()
    {
        var (editor, tree, _) = NewDocument();
        LayerGroup outer = editor.AddGroup();
        LayerGroup inner = editor.AddGroup(outer);
        SolidLayer(editor, Red, inner);
        editor.SetPassThrough(outer, false);
        editor.SetPassThrough(inner, false);
        editor.SetOpacity(outer, 0.5f);
        editor.SetOpacity(inner, 0.5f);

        Close(new Vector4(0.25f, 0f, 0f, 0.25f), Pixel(tree));
    }

    [Fact]
    public void EmptyGroups_ChangeNothing()
    {
        var (editor, tree, _) = NewDocument();
        SolidLayer(editor, Red);
        LayerGroup g = editor.AddGroup();
        editor.SetBlendMode(g, BlendMode.Multiply);
        editor.SetPassThrough(g, false);
        Close(Red, Pixel(tree));
        editor.SetPassThrough(g, true);
        Close(Red, Pixel(tree));
    }

    [Fact]
    public void EveryEditUndoesAndRedoesToTheSameTreeText()
    {
        var (editor, tree, history) = NewDocument();
        var states = new List<string> { Describe(tree) };
        void Record() => states.Add(Describe(tree));

        Layer a = editor.AddLayer(); Record();
        Layer b = editor.AddLayer(); Record();
        LayerGroup g = editor.Group([a, b])!; Record();
        editor.SetOpacity(g, 0.5f); Record();
        editor.AddMask(g); Record();
        Layer c = editor.AddLayer(g); Record();
        editor.Move(c, tree.Root, 0); Record();
        editor.SetPassThrough(g, false); Record();
        editor.Delete(b); Record();
        editor.Ungroup(g); Record();

        for (int i = states.Count - 1; i > 0; i--)
        {
            Assert.Equal(states[i], Describe(tree));
            Assert.True(history.Undo());
        }

        Assert.Equal(states[0], Describe(tree));

        for (int i = 1; i < states.Count; i++)
        {
            Assert.True(history.Redo());
            Assert.Equal(states[i], Describe(tree));
        }
    }

    [Fact]
    public void TreeInsert_RejectsDuplicatesAndBadIndexes()
    {
        var tree = new LayerTree();
        var layer = new Layer(Guid.NewGuid(), "x", new CpuLayerSurface(W, H));
        tree.Insert(tree.Root, 0, layer);

        Assert.Throws<InvalidOperationException>(() => tree.Insert(tree.Root, 0, layer));
        Assert.Throws<ArgumentOutOfRangeException>(() => tree.Insert(tree.Root, 5, new Layer(Guid.NewGuid(), "y", new CpuLayerSurface(W, H))));
        Assert.Throws<InvalidOperationException>(() => tree.Insert(new LayerGroup(Guid.NewGuid(), "stranger"), 0, new Layer(Guid.NewGuid(), "z", new CpuLayerSurface(W, H))));
    }

    [Fact]
    public void ToRgba_ShowsPaperThroughATransparentDocument()
    {
        var (editor, tree, _) = NewDocument();
        SolidLayer(editor, Red);
        LayerMask mask = editor.AddMask(tree.Layers().First(), MaskFill.HideAll)!;
        ((CpuLayerSurface)mask.Surface).Fill(new PixelRect(0, 0, 4, H), White);

        byte[] rgba = TreeCompositor.ToRgba(tree.Root, All, new Vector3(1f, 1f, 1f));
        Assert.Equal([255, 0, 0, 255], rgba[0..4]);          // left: red
        Assert.Equal([255, 255, 255, 255], rgba[(6 * 4)..(6 * 4 + 4)]);   // right: paper
    }

    // ----- GPU twin (text only) -----

    [Fact]
    public void GpuShaders_UseTheSameMaskWeightsAndTheSameMixAsTheCpu()
    {
        string layer = GpuTreeCompositor.LayerFragmentSource;
        string mix = GpuTreeCompositor.MixFragmentSource;

        Assert.Contains("0.2126, 0.7152, 0.0722", layer);
        Assert.Contains("0.2126, 0.7152, 0.0722", mix);
        Assert.Contains("compositePremul", layer);
        Assert.Contains("mix(texture(uBase, vUv), texture(uFull, vUv), k)", mix);
        Assert.DoesNotContain("@MASK@", layer + mix);
        Assert.DoesNotContain("@BLEND@", layer + mix);
    }
}
