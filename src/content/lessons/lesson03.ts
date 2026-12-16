import type { Lesson } from "../types";

const r = String.raw;

export const lesson03: Lesson = {
  id: "03-undo-redo",
  order: 3,
  title: "Undo / Redo",
  subtitle: "الگوی Command، تکه‌های پیکسلی (dirty rect) و صف اجرا روی thread رندر",
  minutes: 80,
  tags: ["Undo", "Redo", "Command", "dirty rect", "glReadPixels", "ساخت پروژه‌ی قابل‌تست"],
  problem: {
    story: [
      "هر نقاشی اشتباه می‌کند؛ Ctrl+Z مهم‌ترین قابلیت امنیتی یک نرم‌افزار نقاشی است. اما بوم ما روی GPU است و ۱۲ مگابایت (۲۰۴۸×۱۵۳۶×۴) حجم دارد. اگر برای هر ضربه یک کپی کامل نگه داریم، با ۱۰۰ مرحله حدود ۱٫۲ گیگابایت می‌شود.",
      "همچنین یک مشکل معماری داریم: Undo باید روی GPU اجرا شود، ولی Ctrl+Z از UI thread و بدون context فعال OpenGL می‌آید. باید راهی برای «انتقال کار به لحظه‌ی Render» داشته باشیم.",
    ],
    goals: [
      "الگوی Command و `UndoStack` با محدودیت تعداد و حافظه، کاملاً در Core و تست‌شده.",
      "ذخیره‌ی فقط «مستطیل تغییرکرده» (dirty rect) به‌صورت پیکسلی: قبل و بعد.",
      "`DeferredActions`: صفی که کارهای GPU را به Render منتقل می‌کند.",
      "Ctrl+Z، Ctrl+Y / Ctrl+Shift+Z و دکمه‌های Undo/Redo.",
    ],
  },
  prerequisites: [
    "درس ۱ و ۲ (به‌ویژه صف dab و رندر در `OnGlRender`)",
    "آشنایی با interface و پیاده‌سازی تست با کلاس جعلی (fake)",
  ],
  solutions: [
    {
      name: "راه‌حل الف: کپی کامل بوم برای هر مرحله",
      description: "پیش از هر ضربه تمام تکسچر را به CPU بخوانیم و نگه داریم.",
      pros: ["ساده‌ترین پیاده‌سازی", "بازگردانی بسیار مطمئن"],
      cons: ["حدود ۱۲ MB برای هر مرحله؛ ۱۰۰ مرحله ≈ ۱٫۲ GB", "خواندن کل تکسچر از GPU برای هر ضربه کوچک کند است"],
    },
    {
      name: "راه‌حل ب: ثبت دستورها و بازپخش (command log / replay)",
      description: "فقط dabها را ذخیره کنیم؛ برای Undo بوم را پاک و همه‌ی ضربه‌های قبلی را دوباره رسم کنیم.",
      pros: ["حافظه‌ی بسیار کم", "اطلاعات کامل برای ذخیره‌ی پروژه"],
      cons: [
        "زمان Undo با طول تاریخچه رشد می‌کند",
        "هر ویژگی تصادفی (براش پخش‌شونده) باید seed قطعی داشته باشد",
        "با ابزارهای غیرقابل‌بازپخش (Smudge، فیلترها، Paste) سازگار نیست",
      ],
    },
    {
      name: "راه‌حل ج: تکه‌ی پیکسلی از مستطیل تغییرکرده (before/after)",
      description:
        "مستطیل پیرامون ضربه را حساب می‌کنیم. تصویر «قبل» را از یک نسخه‌ی سایه (shadow) و تصویر «بعد» را از بوم می‌خوانیم و هر دو را ذخیره می‌کنیم.",
      pros: [
        "حافظه ∝ مساحت ضربه، نه کل بوم",
        "Undo/Redo آنی است (فقط آپلود پیکسل)",
        "برای هر ابزاری (Smudge، Fill، Transform) کار می‌کند چون فقط پیکسل‌ها را می‌بیند",
      ],
      cons: [
        "یک بافر سایه‌ی هم‌اندازه‌ی بوم می‌خواهد (+۱۲ MB)",
        "ضربه‌ی بزرگ و پراکنده (قطر ۲۰۰، کل بوم) هنوز بزرگ است؛ نیاز به فشرده‌سازی یا tile بعداً",
        "سایه باید همیشه با بوم هم‌گام بماند (باگ‌خیز)",
      ],
      chosen: true,
    },
    {
      name: "راه‌حل د: ذخیره‌ی tile (کاشی) با copy-on-write",
      description: "بوم را به کاشی‌های ۲۵۶×۲۵۶ بشکنیم و فقط کاشی‌های لمس‌شده را نگه داریم.",
      pros: ["مقیاس‌پذیری عالی برای بوم‌های بسیار بزرگ", "امکان حذف کاشی‌های خالی"],
      cons: ["پیچیدگی بسیار بیشتر", "برای این مرحله‌ی دوره بیش از نیاز است"],
    },
  ],
  decision:
    "راه‌حل ج. بالاترین نسبت «سادگی به کارایی» را دارد و چون فقط روی پیکسل کار می‌کند، با ابزارهای بعدی ناسازگار نمی‌شود. راه‌حل د مسیر تکامل طبیعی آن است (تمرین ۳). راه‌حل ب را برای ذخیره‌ی پروژه به‌عنوان «تاریخچه‌ی ضربه‌ها» بعداً می‌توان اضافه کرد، ولی نه برای Undo.",
  design: {
    text: [
      "**Command**: هر مرحله‌ی تاریخچه یک شیء با `Undo()` و `Redo()` است. `UndoStack` فقط می‌داند «آخرین فرمان را برگردان»؛ نمی‌داند فرمان چیست. این همان اصل باز/بسته است: ابزارهای بعدی فقط فرمان جدید می‌نویسند.",
      "**وابستگی معکوس**: فرمان پیکسلی در Core زندگی می‌کند و برای نوشتن پیکسل از رابط `IPixelSurface` استفاده می‌کند؛ پیاده‌سازی واقعی (OpenGL) در Rendering است. در تست از یک surface جعلی استفاده می‌کنیم.",
      "**جریان یک ضربه**: ضربه‌ها در بوم رسم می‌شوند ← dirty rect بزرگ می‌شود ← در پایان ضربه، «قبل» را از سایه و «بعد» را از بوم می‌خوانیم ← سایه را در آن مستطیل با بوم یکی می‌کنیم ← فرمان در `UndoStack` ثبت می‌شود.",
      "**نکته‌ی جهت y**: `glReadPixels` و `glTexSubImage2D` مبدأ را پایین-چپ می‌گیرند. یک تابع کوچک `GlY(rect)` مستطیل بالا-چپِ برنامه را به مختصات GL تبدیل می‌کند. چون هر دو عمل خواندن و نوشتن از یک قرارداد استفاده می‌کنند، خودِ بایت‌ها را وارونه نمی‌کنیم.",
    ],
    diagram: r`
        UI thread                         Render (GL context current)
 ┌───────────────────┐   Enqueue    ┌────────────────────────────────┐
 │ Mouse / Ctrl+Z    │────────────▶ │ DeferredActions.RunAll()       │
 └───────────────────┘              │   ├─ DrawBatch(dabs)  ─▶ canvas│
                                    │   ├─ CommitStroke()            │
                                    │   │     before ◀ shadow        │
                                    │   │     after  ◀ canvas        │
                                    │   │     blit canvas ─▶ shadow  │
                                    │   │     UndoStack.Push(patch)  │
                                    │   └─ UndoStack.Undo()          │
                                    │         surface.WritePixels    │
                                    └────────────────────────────────┘

 UndoStack:  [c1][c2][c3] ◀─ Undo ─▶ redo: [c3]
             Push(c4) پس از Undo ⇒ redo پاک می‌شود
`,
    diagramCaption: "شکل ۱: همه‌ی کارهای GPU، از جمله Undo، در صف اجرا می‌شوند و فقط داخل Render کار می‌کنند.",
  },
  steps: [
    {
      title: "گام ۱ — PixelRect و کران dab",
      body: [
        "مستطیل پیکسلی با عملیات اجتماع و اشتراک. `FromBounds` کران‌های اعشاری را به بیرونی‌ترین پیکسل‌های صحیح گرد می‌کند (floor برای چپ/بالا و ceil برای راست/پایین)، تا هیچ پیکسل نیمه‌رنگی خارج از مستطیل نماند.",
        "`Dab.Bounds` یک پیکسل حاشیه هم اضافه می‌کند چون لبه‌ی ضدالیاس کمی بیرون از شعاع نشت می‌کند.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Geometry/PixelRect.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Core.Geometry;

/// <summary>Integer rectangle in canvas pixels (top-left origin, y down).</summary>
public readonly record struct PixelRect(int X, int Y, int Width, int Height)
{
    public static PixelRect Empty => default;

    public bool IsEmpty => Width <= 0 || Height <= 0;
    public int Right => X + Width;
    public int Bottom => Y + Height;

    public PixelRect Union(PixelRect other)
    {
        if (IsEmpty) return other;
        if (other.IsEmpty) return this;

        int left = Math.Min(X, other.X);
        int top = Math.Min(Y, other.Y);
        int right = Math.Max(Right, other.Right);
        int bottom = Math.Max(Bottom, other.Bottom);
        return new PixelRect(left, top, right - left, bottom - top);
    }

    public PixelRect Intersect(PixelRect other)
    {
        int left = Math.Max(X, other.X);
        int top = Math.Max(Y, other.Y);
        int right = Math.Min(Right, other.Right);
        int bottom = Math.Min(Bottom, other.Bottom);
        return right <= left || bottom <= top ? Empty : new PixelRect(left, top, right - left, bottom - top);
    }

    public PixelRect Inflate(int amount) =>
        IsEmpty ? this : new PixelRect(X - amount, Y - amount, Width + 2 * amount, Height + 2 * amount);

    /// <summary>Smallest integer rect that contains the float bounds.</summary>
    public static PixelRect FromBounds(float left, float top, float right, float bottom)
    {
        int x0 = (int)MathF.Floor(left);
        int y0 = (int)MathF.Floor(top);
        int x1 = (int)MathF.Ceiling(right);
        int y1 = (int)MathF.Ceiling(bottom);
        return new PixelRect(x0, y0, x1 - x0, y1 - y0);
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Dab.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۲: افزوده‌شدن Bounds.",
          code: r`
using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Brushes;

/// <summary>One stamp of the brush at a canvas position.</summary>
public readonly record struct Dab(Vector2 Position, float Diameter)
{
    /// <summary>Pixels this dab can touch (1 px margin for the anti-aliased edge).</summary>
    public PixelRect Bounds
    {
        get
        {
            float radius = Diameter * 0.5f;
            return PixelRect
                .FromBounds(Position.X - radius, Position.Y - radius, Position.X + radius, Position.Y + radius)
                .Inflate(1);
        }
    }
}

/// <summary>Dabs produced together, with the (immutable-by-convention) brush that made them.</summary>
public sealed record DabBatch(BrushSettings Brush, IReadOnlyList<Dab> Dabs);
`,
        },
      ],
    },
    {
      title: "گام ۲ — Command، UndoStack، فرمان پیکسلی و صف اجرا",
      body: [
        "چند نکته‌ی طراحی در `UndoStack`: ۱) در `Undo` اول فرمان را اجرا می‌کنیم و بعد لیست‌ها را جابه‌جا می‌کنیم؛ اگر فرمان استثنا بدهد، پشته خراب نمی‌شود. ۲) `Push` فرمان را **اجرا نمی‌کند** (قبلاً روی بوم اعمال شده) و پشته‌ی Redo را پاک می‌کند. ۳) حذف از قدیمی‌ترین‌ها وقتی تعداد یا حافظه از حد گذشت، ولی همیشه جدیدترین فرمان می‌ماند.",
        "`PixelPatchCommand` از primary constructor (C# 12) استفاده می‌کند. `DeferredActions` فقط همان تعداد کاری را اجرا می‌کند که هنگام شروع داخل صف بوده؛ کاری که حین اجرا اضافه شود در فریم بعد می‌رود (جلوی حلقه‌ی بی‌پایان را می‌گیرد).",
      ],
      files: [
        {
          path: "src/PaintApp.Core/History/IHistoryCommand.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Core.History;

/// <summary>One undoable step. It has ALREADY been applied when it is pushed on the stack.</summary>
public interface IHistoryCommand
{
    string Name { get; }

    /// <summary>Approximate memory held by this command; used to limit history size.</summary>
    long SizeInBytes { get; }

    void Undo();
    void Redo();
}
`,
        },
        {
          path: "src/PaintApp.Core/History/UndoStack.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Core.History;

public sealed class UndoStack(int maxSteps = 100, long maxBytes = 512L * 1024 * 1024)
{
    private readonly List<IHistoryCommand> _undo = [];   // oldest first
    private readonly Stack<IHistoryCommand> _redo = new();

    public event Action? Changed;

    public bool CanUndo => _undo.Count > 0;
    public bool CanRedo => _redo.Count > 0;
    public int UndoCount => _undo.Count;
    public int RedoCount => _redo.Count;

    public long TotalBytes
    {
        get
        {
            long total = 0;
            foreach (var c in _undo) total += c.SizeInBytes;
            foreach (var c in _redo) total += c.SizeInBytes;
            return total;
        }
    }

    /// <summary>Records a command that has already been applied. Clears the redo branch.</summary>
    public void Push(IHistoryCommand command)
    {
        _redo.Clear();
        _undo.Add(command);

        // Drop the oldest steps, but never the newest one.
        while (_undo.Count > 1 && (_undo.Count > maxSteps || TotalBytes > maxBytes))
            _undo.RemoveAt(0);

        Changed?.Invoke();
    }

    public bool Undo()
    {
        if (!CanUndo) return false;

        IHistoryCommand command = _undo[^1];
        command.Undo();                       // may throw: state is unchanged if it does
        _undo.RemoveAt(_undo.Count - 1);
        _redo.Push(command);

        Changed?.Invoke();
        return true;
    }

    public bool Redo()
    {
        if (!CanRedo) return false;

        IHistoryCommand command = _redo.Peek();
        command.Redo();
        _redo.Pop();
        _undo.Add(command);

        Changed?.Invoke();
        return true;
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/History/IPixelSurface.cs",
          lang: "csharp",
          code: r`
using PaintApp.Core.Geometry;

namespace PaintApp.Core.History;

/// <summary>Anything whose pixels can be overwritten: the real GPU canvas, or a fake in tests.</summary>
public interface IPixelSurface
{
    /// <param name="rgba">Premultiplied RGBA8, rows in the order glReadPixels returned them.</param>
    void WritePixels(PixelRect rect, byte[] rgba);
}
`,
        },
        {
          path: "src/PaintApp.Core/History/PixelPatchCommand.cs",
          lang: "csharp",
          code: r`
using PaintApp.Core.Geometry;

namespace PaintApp.Core.History;

public sealed class PixelPatchCommand(
    string name, IPixelSurface surface, PixelRect rect, byte[] before, byte[] after) : IHistoryCommand
{
    public string Name => name;
    public long SizeInBytes => before.LongLength + after.LongLength;

    public void Undo() => surface.WritePixels(rect, before);
    public void Redo() => surface.WritePixels(rect, after);
}
`,
        },
        {
          path: "src/PaintApp.Core/Threading/DeferredActions.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Core.Threading;

/// <summary>
/// A mailbox: the UI enqueues work, the render callback runs it when the GL context is current.
/// Not thread-safe on purpose — in WPF both sides run on the UI thread.
/// </summary>
public sealed class DeferredActions
{
    private readonly Queue<Action> _queue = new();

    public int Count => _queue.Count;

    public void Enqueue(Action action) => _queue.Enqueue(action);

    /// <summary>Runs the actions queued so far, in order. Actions added while running wait for the next call.</summary>
    public void RunAll()
    {
        int count = _queue.Count;
        for (int i = 0; i < count; i++)
            _queue.Dequeue()();
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۳ — تست‌های Core",
      body: [
        "سه فایل تست می‌نویسیم. کلاس‌های جعلی (FakeCommand و FakeSurface) ساده‌اند؛ هدف نشان‌دادن این است که چرا رابط `IPixelSurface` ارزش دارد: منطق Undo را بدون GPU تست می‌کنیم.",
      ],
      files: [
        {
          path: "tests/PaintApp.Core.Tests/PixelRectTests.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Tests;

public class PixelRectTests
{
    [Fact]
    public void Union_ContainsBoth_AndIgnoresEmpty()
    {
        var a = new PixelRect(0, 0, 10, 10);
        var b = new PixelRect(20, 5, 5, 5);

        Assert.Equal(new PixelRect(0, 0, 25, 10), a.Union(b));
        Assert.Equal(a, a.Union(PixelRect.Empty));
        Assert.Equal(b, PixelRect.Empty.Union(b));
    }

    [Fact]
    public void Intersect_ClampsToCanvas_OrReturnsEmpty()
    {
        var canvas = new PixelRect(0, 0, 10, 10);

        Assert.Equal(canvas, new PixelRect(-5, -5, 20, 20).Intersect(canvas));
        Assert.True(new PixelRect(50, 50, 4, 4).Intersect(canvas).IsEmpty);
    }

    [Fact]
    public void FromBounds_RoundsOutwards()
    {
        Assert.Equal(new PixelRect(1, 2, 5, 4), PixelRect.FromBounds(1.2f, 2.7f, 5.1f, 6.0f));
    }

    [Fact]
    public void DabBounds_IncludeOnePixelMargin()
    {
        var dab = new Dab(new Vector2(10, 10), 8f);
        Assert.Equal(new PixelRect(5, 5, 10, 10), dab.Bounds);
    }
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/UndoStackTests.cs",
          lang: "csharp",
          code: r`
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
`,
        },
      ],
    },
    {
      title: "گام ۴ — CanvasHistorySurface (OpenGL)",
      body: [
        "این کلاس سایه‌ی بوم را نگه می‌دارد و سه کار می‌کند: `CommitStroke` (ساخت فرمان)، `WritePixels` (برگرداندن پیکسل‌ها روی **هم بوم و هم سایه**) و ابزارهای خواندن/نوشتن/کپی.",
        "اگر ضربه‌ای هیچ پیکسلی را عوض نکرده باشد (مثلاً پاک‌کن روی ناحیه‌ی خالی)، فرمان نمی‌سازیم؛ در غیر این صورت کاربر Ctrl+Z می‌زند و «هیچ اتفاقی نمی‌افتد».",
        "قانون طلایی: **سایه همیشه باید برابر آخرین حالت ثبت‌شده‌ی بوم باشد.** هر تغییر بوم خارج از این مسیر (مثلاً پاک‌کردن کل بوم) باید سایه را هم به‌روز کند یا فرمان بسازد.",
      ],
      files: [
        {
          path: "src/PaintApp.Rendering/CanvasHistorySurface.cs",
          lang: "csharp",
          code: r`
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;

namespace PaintApp.Rendering;

/// <summary>
/// Keeps a "shadow" copy of the canvas (state after the last committed step) so a finished stroke
/// can be turned into a before/after pixel patch. All methods need a current GL context.
/// </summary>
public sealed class CanvasHistorySurface : IPixelSurface, IDisposable
{
    private readonly RenderTarget _canvas;
    private readonly RenderTarget _shadow;

    public CanvasHistorySurface(RenderTarget canvas)
    {
        _canvas = canvas;
        _shadow = new RenderTarget(canvas.Width, canvas.Height);
        _shadow.Clear(0f, 0f, 0f, 0f); // the canvas starts transparent too
    }

    /// <summary>Builds an undo command for the pixels changed inside <paramref name="dirty"/>, or null if nothing changed.</summary>
    public IHistoryCommand? CommitStroke(string name, PixelRect dirty)
    {
        PixelRect rect = dirty.Intersect(new PixelRect(0, 0, _canvas.Width, _canvas.Height));
        if (rect.IsEmpty) return null;

        byte[] before = Read(_shadow, rect);
        byte[] after = Read(_canvas, rect);
        if (before.AsSpan().SequenceEqual(after)) return null; // nothing actually changed

        Copy(_canvas, _shadow, rect); // shadow now equals the committed state
        return new PixelPatchCommand(name, this, rect, before, after);
    }

    /// <summary>Used by undo/redo: overwrite pixels in BOTH canvas and shadow.</summary>
    public void WritePixels(PixelRect rect, byte[] rgba)
    {
        Upload(_canvas, rect, rgba);
        Upload(_shadow, rect, rgba);
    }

    // glReadPixels / glTexSubImage2D use a bottom-left origin; our rects are top-left.
    private static int GlY(RenderTarget target, PixelRect rect) => target.Height - (rect.Y + rect.Height);

    private static byte[] Read(RenderTarget source, PixelRect rect)
    {
        var data = new byte[rect.Width * rect.Height * 4];
        GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, source.Framebuffer);
        GL.PixelStore(PixelStoreParameter.PackAlignment, 1);
        GL.ReadPixels(rect.X, GlY(source, rect), rect.Width, rect.Height, PixelFormat.Rgba, PixelType.UnsignedByte, data);
        return data;
    }

    private static void Upload(RenderTarget target, PixelRect rect, byte[] data)
    {
        GL.BindTexture(TextureTarget.Texture2D, target.Texture);
        GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1);
        GL.TexSubImage2D(TextureTarget.Texture2D, 0, rect.X, GlY(target, rect), rect.Width, rect.Height,
            PixelFormat.Rgba, PixelType.UnsignedByte, data);
    }

    private static void Copy(RenderTarget from, RenderTarget to, PixelRect rect)
    {
        int y0 = GlY(from, rect);
        GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, from.Framebuffer);
        GL.BindFramebuffer(FramebufferTarget.DrawFramebuffer, to.Framebuffer);
        GL.BlitFramebuffer(rect.X, y0, rect.Right, y0 + rect.Height,
                           rect.X, y0, rect.Right, y0 + rect.Height,
                           ClearBufferMask.ColorBufferBit, BlitFramebufferFilter.Nearest);
    }

    public void Dispose() => _shadow.Dispose();
}
`,
        },
      ],
    },
    {
      title: "گام ۵ — اتصال به پنجره",
      body: [
        "تغییر اساسی: به‌جای لیست `_pending` از `DeferredActions` استفاده می‌کنیم و **هر چیزی که GL لازم دارد** (رسم batch، ثبت ضربه، Undo، Redo) یک اکشن در همان صف می‌شود. چون صف ترتیبی است، «پایان ضربه» همیشه بعد از dabهای همان ضربه اجرا می‌شود و دو ضربه‌ی پشت‌سرهم هرگز در یک فرمان ادغام نمی‌شوند.",
        "dirty rect ضربه‌ی جاری با هر batch بزرگ می‌شود و پس از ثبت صفر می‌شود. در حین ضربه Undo را نادیده می‌گیریم.",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/MainWindow.xaml",
          lang: "xaml",
          note: "تغییر نسبت به درس ۲: دکمه‌های Undo / Redo.",
          code: r`
<Window x:Class="PaintApp.Wpf.MainWindow"
        xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:gl="clr-namespace:OpenTK.Wpf;assembly=GLWpfControl"
        Title="PaintApp" Width="1280" Height="800" Background="#202024">
    <DockPanel>
        <Border DockPanel.Dock="Top" Background="#2A2A30" Padding="10,8">
            <StackPanel Orientation="Horizontal" TextElement.Foreground="White">
                <Button x:Name="UndoButton" Content="Undo (Ctrl+Z)" IsEnabled="False" Padding="10,2" Margin="0,0,6,0" Click="OnUndoClick" />
                <Button x:Name="RedoButton" Content="Redo (Ctrl+Y)" IsEnabled="False" Padding="10,2" Margin="0,0,24,0" Click="OnRedoClick" />
                <RadioButton x:Name="PaintRadio" Content="Brush" IsChecked="True" Margin="0,0,12,0" VerticalAlignment="Center" />
                <RadioButton x:Name="EraseRadio" Content="Eraser" Margin="0,0,24,0" VerticalAlignment="Center" />
                <TextBlock Text="Size" Margin="0,0,8,0" VerticalAlignment="Center" />
                <Slider x:Name="SizeSlider" Minimum="1" Maximum="200" Value="24" Width="160" Margin="0,0,24,0" VerticalAlignment="Center" />
                <TextBlock Text="Hardness" Margin="0,0,8,0" VerticalAlignment="Center" />
                <Slider x:Name="HardnessSlider" Minimum="0" Maximum="1" Value="0.7" Width="160" VerticalAlignment="Center" />
            </StackPanel>
        </Border>

        <gl:GLWpfControl x:Name="GlControl"
                         Render="OnGlRender"
                         SizeChanged="OnGlSizeChanged"
                         MouseDown="OnMouseDown"
                         MouseMove="OnMouseMove"
                         MouseUp="OnMouseUp"
                         LostMouseCapture="OnLostMouseCapture" />
    </DockPanel>
</Window>
`,
        },
        {
          path: "src/PaintApp.Wpf/MainWindow.xaml.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۲: DeferredActions، UndoStack، CanvasHistorySurface، میان‌برهای صفحه‌کلید.",
          code: r`
using System.Numerics;
using System.Windows;
using System.Windows.Input;
using OpenTK.Wpf;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Threading;
using PaintApp.Rendering;

namespace PaintApp.Wpf;

public partial class MainWindow : Window
{
    private static readonly CanvasSize DocumentSize = new(2048, 1536);

    private readonly ViewTransform _view = new();
    private readonly BrushSettings _brush = new();
    private readonly StrokeInterpolator _stroke = new();
    private readonly DeferredActions _gpu = new();   // work that needs the GL context
    private readonly UndoStack _history = new();

    private BrushSettings _strokeBrush = new();
    private PixelRect _strokeDirty;                  // grows while a stroke is drawn
    private CanvasRenderer? _renderer;
    private BrushRenderer? _brushRenderer;
    private CanvasHistorySurface? _surface;
    private bool _fitRequested = true;

    public MainWindow()
    {
        InitializeComponent();
        _history.Changed += UpdateHistoryButtons;
        GlControl.Start(new GLWpfControlSettings
        {
            MajorVersion = 3,
            MinorVersion = 3,
            RenderContinuously = false,
        });
    }

    // ---------- rendering ----------

    private void OnGlSizeChanged(object sender, SizeChangedEventArgs e)
    {
        _fitRequested = true;
        GlControl.InvalidateVisual();
    }

    private void OnGlRender(TimeSpan delta)
    {
        int width = GlControl.FrameBufferWidth;
        int height = GlControl.FrameBufferHeight;
        if (width <= 0 || height <= 0) return;

        _renderer ??= new CanvasRenderer(DocumentSize);
        _brushRenderer ??= new BrushRenderer();
        _surface ??= new CanvasHistorySurface(_renderer.Canvas);

        if (_fitRequested)
        {
            _view.FitToViewport(new Vector2(width, height), DocumentSize);
            _fitRequested = false;
        }

        _gpu.RunAll(); // draw batches, commit strokes, undo, redo - in the order they were requested

        _renderer.Draw(GlControl.Framebuffer, width, height, _view);
    }

    private void DrawBatch(DabBatch batch)
    {
        if (_renderer is null || _brushRenderer is null) return;

        _brushRenderer.Draw(_renderer.Canvas, batch);
        foreach (Dab dab in batch.Dabs)
            _strokeDirty = _strokeDirty.Union(dab.Bounds);
    }

    private void CommitStroke(string name)
    {
        IHistoryCommand? command = _surface?.CommitStroke(name, _strokeDirty);
        _strokeDirty = PixelRect.Empty;
        if (command is not null) _history.Push(command);
    }

    // ---------- input ----------

    private Vector2 ToCanvas(MouseEventArgs e)
    {
        Point p = e.GetPosition(GlControl);
        double scale = GlControl.ActualWidth > 0 ? GlControl.FrameBufferWidth / GlControl.ActualWidth : 1.0;
        return _view.ScreenToCanvas(new Vector2((float)(p.X * scale), (float)(p.Y * scale)));
    }

    private void ApplyUiToBrush()
    {
        _brush.Diameter = (float)SizeSlider.Value;
        _brush.Hardness = (float)HardnessSlider.Value;
        _brush.Mode = EraseRadio.IsChecked == true ? BrushMode.Erase : BrushMode.Paint;
    }

    private void Enqueue(Action<List<Dab>> produce)
    {
        List<Dab> dabs = [with(capacity: 16)];
        produce(dabs);
        if (dabs.Count == 0) return;

        var batch = new DabBatch(_strokeBrush, dabs);
        _gpu.Enqueue(() => DrawBatch(batch));
        GlControl.InvalidateVisual();
    }

    private void EndStroke()
    {
        if (!_stroke.IsActive) return;

        _stroke.End();
        string name = _strokeBrush.Mode == BrushMode.Erase ? "Erase" : "Brush stroke";
        _gpu.Enqueue(() => CommitStroke(name));
        GlControl.InvalidateVisual();
    }

    private void OnMouseDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton != MouseButton.Left) return;

        ApplyUiToBrush();
        _strokeBrush = _brush.Clone();
        GlControl.CaptureMouse();

        Vector2 start = ToCanvas(e);
        Enqueue(dabs => _stroke.Begin(start, _strokeBrush, dabs));
    }

    private void OnMouseMove(object sender, MouseEventArgs e)
    {
        if (!_stroke.IsActive) return;

        Vector2 point = ToCanvas(e);
        Enqueue(dabs => _stroke.Extend(point, _strokeBrush, dabs));
    }

    private void OnMouseUp(object sender, MouseButtonEventArgs e)
    {
        if (!_stroke.IsActive || e.ChangedButton != MouseButton.Left) return;

        Vector2 point = ToCanvas(e);
        Enqueue(dabs => _stroke.Extend(point, _strokeBrush, dabs));
        EndStroke();
        GlControl.ReleaseMouseCapture();
    }

    private void OnLostMouseCapture(object sender, MouseEventArgs e) => EndStroke();

    // ---------- history ----------

    private void RequestUndo()
    {
        if (_stroke.IsActive) return;
        _gpu.Enqueue(() => _history.Undo());
        GlControl.InvalidateVisual();
    }

    private void RequestRedo()
    {
        if (_stroke.IsActive) return;
        _gpu.Enqueue(() => _history.Redo());
        GlControl.InvalidateVisual();
    }

    private void OnUndoClick(object sender, RoutedEventArgs e) => RequestUndo();

    private void OnRedoClick(object sender, RoutedEventArgs e) => RequestRedo();

    private void UpdateHistoryButtons()
    {
        UndoButton.IsEnabled = _history.CanUndo;
        RedoButton.IsEnabled = _history.CanRedo;
    }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        base.OnKeyDown(e);
        if ((Keyboard.Modifiers & ModifierKeys.Control) == 0) return;

        bool shift = (Keyboard.Modifiers & ModifierKeys.Shift) != 0;
        if (e.Key == Key.Z && !shift)
        {
            RequestUndo();
            e.Handled = true;
        }
        else if (e.Key == Key.Y || (e.Key == Key.Z && shift))
        {
            RequestRedo();
            e.Handled = true;
        }
    }
}
`,
        },
      ],
      callouts: [
        {
          kind: "warn",
          title: "تله‌ی thread",
          text: "اگر `_history.Undo()` را مستقیم از کنترلر کلیک صدا بزنید، `GL.TexSubImage2D` بدون context فعال اجرا می‌شود؛ نتیجه می‌تواند «هیچ اتفاقی نمی‌افتد»، خطای GL یا کرش درایور باشد. این همان دلیل وجود `DeferredActions` است.",
        },
        {
          kind: "unverified",
          title: "اجرا نشده",
          text: "بخش OpenGL این درس (خواندن/نوشتن پیکسل و blit) کامپایل شده ولی روی GPU واقعی اجرا نشده است؛ تست‌های Core اجرا شده‌اند. اگر تصویر بعد از Undo وارونه شد، `GlY` را بازبینی کنید.",
        },
      ],
    },
  ],
  changes: [
    "جدید در Core: `PixelRect`, `IHistoryCommand`, `UndoStack`, `IPixelSurface`, `PixelPatchCommand`, `DeferredActions`.",
    "جدید در Rendering: `CanvasHistorySurface`.",
    "تغییر: `Dab` (خاصیت Bounds)، `MainWindow.xaml` (دکمه‌ها)، `MainWindow.xaml.cs` (صف اکشن‌ها به‌جای لیست _pending، تاریخچه، میان‌برها).",
    "بدون تغییر: `StrokeInterpolator`, `BrushRenderer`, `CanvasRenderer`, `ViewTransform`.",
  ],
  testing: {
    manual: [
      "سه ضربه بکشید، سه بار Ctrl+Z بزنید: بوم خالی شود. سه بار Ctrl+Y: ضربه‌ها به همان ترتیب برگردند.",
      "دو ضربه، یک Undo، یک ضربه‌ی جدید: Redo باید غیرفعال شود.",
      "پاک‌کن روی بخشی از نقاشی، سپس Undo: بخش پاک‌شده برگردد.",
      "ضربه‌ای که از لبه‌ی بوم بیرون می‌زند: کرش یا خطا نداشته باشد (Intersect با بوم).",
      "پانصد ضربه‌ی کوچک بکشید: مصرف حافظه‌ی برنامه را ببینید؛ پس از سقف ۱۰۰ مرحله، رشد متوقف شود.",
    ],
    automated: [
      "PixelRectTests (۴): union، intersect، گردکردن به بیرون، کران dab.",
      "UndoStackTests (۹): ترتیب undo/redo، پاک‌شدن redo، پشته‌ی خالی، سقف تعداد، سقف حافظه، استثنا، رویداد Changed، فرمان پیکسلی، DeferredActions.",
      "عدد دقیق تست‌های اجراشده در بخش «وضعیت راستی‌آزمایی» همین درس از خروجی واقعی `dotnet test` خوانده می‌شود.",
    ],
    commonErrors: [
      {
        error: "Undo یک مستطیل سیاه/شفاف می‌گذارد",
        cause: "سایه با بوم هم‌گام نیست (مثلاً قبل از commit سایه کپی نشده) یا جهت y در GlY اشتباه است.",
        fix: "قبل از ساخت فرمان «قبل» را از سایه بخوانید و بعد سایه را با بوم یکی کنید؛ GlY را با یک ضربه‌ی نزدیک لبه‌ی پایین آزمایش کنید.",
      },
      {
        error: "تصویر بعد از Redo مایل/خط‌خطی (skew) است",
        cause: "PackAlignment/UnpackAlignment پیش‌فرض ۴ است و عرض مستطیل سطر را تراز می‌کند.",
        fix: "با `GL.PixelStore(..., 1)` تراز را ۱ کنید (در RGBA8 معمولاً مشکل ندارد، ولی عادت درستی است).",
      },
      {
        error: "Undo یک بار کار می‌کند و بعد ضربه‌های بعدی هم‌پوشانی عجیب دارند",
        cause: "شاخه‌ی Redo پاک نشده یا dirty rect بین ضربه‌ها صفر نشده است.",
        fix: "در `Push` همیشه Redo را پاک کنید و در `CommitStroke` ‏`_strokeDirty` را به Empty برگردانید.",
      },
      {
        error: "InvalidOperationException هنگام Undo در حین رسم",
        cause: "تغییر مجموعه حین پیمایش، یا اجرای Undo در وسط ضربه.",
        fix: "هنگام ضربه‌ی فعال Undo را نادیده بگیرید (در `RequestUndo` انجام شده است).",
      },
      {
        error: "مصرف RAM بالا و بالاتر می‌رود",
        cause: "سقف حافظه تنظیم نشده یا فرمان‌ها بسیار بزرگ‌اند.",
        fix: "پارامتر `maxBytes` را کم کنید؛ برای بهینه‌سازی بیشتر تمرین ۳ (فشرده‌سازی/کاشی).",
      },
    ],
    debug: [
      "در `UndoStack.Changed` تعداد Undo/Redo و `TotalBytes` را نمایش دهید؛ رفتار حافظه با چشم دیده می‌شود.",
      "به‌صورت موقت بعد از Undo یک بار `GL.GetError()` بخوانید و لاگ کنید.",
      "برای باگ‌های «سایه ≠ بوم»، تابعی موقتی بنویسید که کل هر دو را بخواند و مقایسه کند (فقط در Debug).",
    ],
  },
  projectManagement: {
    title: "قرارداد تست، refactor امن و Definition of Done",
    points: [
      "**اول تست، بعد کد خطرناک**: `UndoStack` قبل از وصل‌شدن به GPU تست شد. باگ‌هایی که در Core گرفته می‌شوند ده برابر ارزان‌تر از باگ‌های GPU‌اند.",
      "**Refactor با شبکه‌ی ایمنی**: تغییر `_pending` به `DeferredActions` یک refactor واقعی در MainWindow بود. تست‌های درس‌های قبل همچنان سبز ماندند و این اطمینان می‌دهد که منطق Core خراب نشده است.",
      "Definition of Done این Issue: تست‌های سبز + چک‌لیست دستی (اجرای ۵ سناریوی بالا) + یادداشت در PR که «روی GPU آزموده شد؟ بله/خیر».",
      "اندازه‌ی PR را کوچک نگه دارید: (۱) Core + تست، (۲) سطح GL، (۳) اتصال به UI.",
    ],
    example: {
      path: "commands/05-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/3-undo-redo
git add -A && git commit -m "test: UndoStack, PixelRect, DeferredActions"
git add -A && git commit -m "feat(core): UndoStack and PixelPatchCommand"
git add -A && git commit -m "feat(rendering): CanvasHistorySurface with shadow buffer"
git add -A && git commit -m "refactor(wpf): route GPU work through DeferredActions"
git add -A && git commit -m "feat(wpf): Ctrl+Z / Ctrl+Y and history buttons"
git tag lesson-03
`,
    },
  },
  exercises: [
    {
      q: "چرا `Push` فرمان را اجرا نمی‌کند؟ اگر اجرا می‌کرد چه مشکلی پیش می‌آمد؟",
      answer:
        "چون ضربه هنگام کشیدن روی بوم اعمال شده است. اگر Push دوباره فرمان را اجرا می‌کرد، در بهترین حالت کار اضافی بود و در بدترین حالت اثر دوبار اعمال می‌شد. قرارداد «فرمان از قبل اجرا شده» ساده‌تر و مطابق جریان ضربه است. توجه: برای ابزارهایی که پیش‌نمایش ندارند (مثلاً Fill)، می‌توان متد `Execute` جدا هم افزود.",
    },
    {
      q: "یک ضربه‌ی قطر ۲۰۰ که کل بوم را می‌پوشاند چقدر حافظه برای یک مرحله می‌گیرد؟ حد بالای ۵۱۲ MiB چند مرحله‌ی چنین ضربه‌ای را نگه می‌دارد؟",
      answer:
        "هر مرحله = قبل + بعد = ۲ × ۲۰۴۸ × ۱۵۳۶ × ۴ = ۲۵٬۱۶۵٬۸۲۴ بایت ≈ ۲۴ MiB. ۵۱۲ ÷ ۲۴ ≈ ۲۱ مرحله. پس سقف حافظه قبل از سقف ۱۰۰ مرحله رد می‌شود و تاریخچه کوتاه‌تر می‌شود؛ رفتار درست همین است.",
    },
    {
      q: "طراحی (بدون کدنویسی کامل): چطور می‌توان از یکسان‌بودن بسیاری از پیکسل‌های «قبل» و «بعد» برای کاهش حافظه استفاده کرد؟",
      hint: "دو ایده: فشرده‌سازی و کاشی (tile).",
      answer:
        "ایده‌ی ۱: patch را با یک الگوریتم فشرده‌سازی (مثلاً همانی که در System.IO.Compression هست) فشرده کنیم؛ مناطق شفاف/یکدست خوب فشرده می‌شوند. در .NET 11 مستندات رسمی از افزوده‌شدن Zstandard به System.IO.Compression خبر می‌دهد (جزئیات API را از لینک مستندات بررسی کنید؛ من نام کلاس‌ها را از حافظه نمی‌نویسم). ایده‌ی ۲: مستطیل را به کاشی‌های ۲۵۶×۲۵۶ بشکنیم و فقط کاشی‌هایی را که تغییر کرده‌اند ذخیره کنیم (راه‌حل د).",
    },
  ],
  resources: [
    { title: "OpenGL Wiki — Framebuffer Object (Khronos)", url: "https://www.khronos.org/opengl/wiki/Framebuffer_Object", kind: "official", verified: true },
    { title: "What's new in .NET 11 — Libraries (Zstandard و ...)", url: "https://learn.microsoft.com/en-us/dotnet/core/whats-new/dotnet-11/overview", kind: "official", verified: true },
    { title: "GLWpfControl — Render event و context", url: "https://github.com/opentk/GLWpfControl", kind: "official", verified: true },
    { title: "Unit testing in .NET (Microsoft Learn)", url: "https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-with-dotnet-test", kind: "official", verified: true },
    { title: "Command pattern — Refactoring.Guru", url: "https://refactoring.guru/design-patterns/command", kind: "community", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "در پیاده‌سازی این درس قابلیت جدیدی از .NET 10 یا 11 لازم نشد (فقط primitive constructor از C# 12 و `[with(capacity: n)]` که در درس ۲ معرفی شد). فشرده‌سازی Zstandard در .NET 11 برای بهینه‌سازی patchها کاندید طبیعی است، ولی در کد این درس استفاده نشده و در تمرین ۳ فقط به آن اشاره شده است.",
};
