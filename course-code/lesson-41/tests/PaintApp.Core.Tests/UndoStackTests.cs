using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Threading;

namespace PaintApp.Core.Tests;

public class UndoStackTests
{
    private sealed class FakeCommand(string name, List<string> log, long size = 1, bool failUndo = false) : IHistoryCommand
    {
        public string Name => name;
        public long SizeInBytes => size;

        public void Undo()
        {
            if (failUndo) throw new InvalidOperationException("boom");
            log.Add("undo " + name);
        }

        public void Redo() => log.Add("redo " + name);
    }

    private sealed class FakeSurface : IPixelSurface
    {
        public List<(PixelRect Rect, byte[] Data)> Writes { get; } = [];
        public void WritePixels(PixelRect rect, byte[] rgba) => Writes.Add((rect, rgba));
    }

    [Fact]
    public void UndoThenRedo_ReplaysInReverseThenForwardOrder()
    {
        var log = new List<string>();
        var stack = new UndoStack();
        stack.Push(new FakeCommand("a", log));
        stack.Push(new FakeCommand("b", log));

        stack.Undo();
        stack.Undo();
        stack.Redo();

        Assert.Equal(new[] { "undo b", "undo a", "redo a" }, log);
        Assert.True(stack.CanUndo);
        Assert.True(stack.CanRedo);
    }

    [Fact]
    public void Push_AfterUndo_ClearsRedoBranch()
    {
        var log = new List<string>();
        var stack = new UndoStack();
        stack.Push(new FakeCommand("a", log));
        stack.Undo();
        Assert.True(stack.CanRedo);

        stack.Push(new FakeCommand("b", log));

        Assert.False(stack.CanRedo);
    }

    [Fact]
    public void EmptyStack_UndoAndRedoReturnFalse()
    {
        var stack = new UndoStack();
        Assert.False(stack.Undo());
        Assert.False(stack.Redo());
    }

    [Fact]
    public void StepLimit_DropsOldestFirst()
    {
        var log = new List<string>();
        var stack = new UndoStack(maxSteps: 3);
        for (int i = 1; i <= 5; i++) stack.Push(new FakeCommand("c" + i, log));

        Assert.Equal(3, stack.UndoCount);
        while (stack.Undo()) { }
        Assert.Equal(new[] { "undo c5", "undo c4", "undo c3" }, log);
    }

    [Fact]
    public void ByteLimit_KeepsAtLeastTheNewestCommand()
    {
        var log = new List<string>();
        var stack = new UndoStack(maxBytes: 250);

        for (int i = 0; i < 4; i++) stack.Push(new FakeCommand("c" + i, log, size: 100));
        Assert.Equal(2, stack.UndoCount); // 200 <= 250 < 300

        var huge = new UndoStack(maxBytes: 10);
        huge.Push(new FakeCommand("big", log, size: 1000));
        Assert.Equal(1, huge.UndoCount);
    }

    [Fact]
    public void FailingUndo_LeavesStackUnchanged()
    {
        var log = new List<string>();
        var stack = new UndoStack();
        stack.Push(new FakeCommand("bad", log, failUndo: true));

        Assert.Throws<InvalidOperationException>(() => stack.Undo());

        Assert.True(stack.CanUndo);
        Assert.False(stack.CanRedo);
    }

    [Fact]
    public void Changed_FiresOnPushUndoRedo()
    {
        int fired = 0;
        var stack = new UndoStack();
        stack.Changed += () => fired++;

        stack.Push(new FakeCommand("a", []));
        stack.Undo();
        stack.Redo();

        Assert.Equal(3, fired);
    }

    [Fact]
    public void PixelPatchCommand_WritesBeforeOnUndoAndAfterOnRedo()
    {
        var surface = new FakeSurface();
        byte[] before = [1, 2, 3, 4];
        byte[] after = [9, 9, 9, 9];
        var rect = new PixelRect(3, 4, 1, 1);
        var command = new PixelPatchCommand("stroke", surface, rect, before, after);

        command.Undo();
        command.Redo();

        Assert.Equal(8, command.SizeInBytes);
        Assert.Same(before, surface.Writes[0].Data);
        Assert.Same(after, surface.Writes[1].Data);
        Assert.Equal(rect, surface.Writes[0].Rect);
    }

    [Fact]
    public void DeferredActions_RunInOrder_AndLateAdditionsWaitForNextRun()
    {
        var log = new List<string>();
        var queue = new DeferredActions();
        queue.Enqueue(() => { log.Add("a"); queue.Enqueue(() => log.Add("late")); });
        queue.Enqueue(() => log.Add("b"));

        queue.RunAll();
        Assert.Equal(new[] { "a", "b" }, log);

        queue.RunAll();
        Assert.Equal(new[] { "a", "b", "late" }, log);
    }
}
