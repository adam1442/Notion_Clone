import type { Lesson } from "../types";

const r = String.raw;

export const lesson02: Lesson = {
  id: "02-brush-eraser",
  order: 2,
  title: "براش و پاک‌کن",
  subtitle: "مُهرزدن (dab) در طول مسیر، instancing روی GPU و پاک‌کن با معادله‌ی blend",
  minutes: 75,
  tags: ["براش", "پاک‌کن", "dab", "spacing", "instancing", "premultiplied alpha", "blend"],
  problem: {
    story: [
      "ماوس هر چند میلی‌ثانیه یک نقطه گزارش می‌دهد؛ نه هر پیکسل. اگر فقط در همان نقاط دایره بکشیم، با حرکت سریع «نقطه‌چین» می‌شود. اگر نقاط را با خط صاف وصل کنیم، دیگر نمی‌توانیم براش نرم، بافت‌دار یا دینامیک (فشار قلم) داشته باشیم.",
      "راه‌حل صنعت: **مُهرزدن** (stamping). مسیر ماوس را با فاصله‌ی ثابت (spacing) نمونه‌برداری می‌کنیم و در هر نمونه یک «dab» (یک مُهر دایره‌ای نرم) روی بوم می‌گذاریم. پاک‌کن هم همان مسیر است، فقط به‌جای افزودن رنگ، آلفای بوم را کم می‌کند.",
    ],
    goals: [
      "کلاس `StrokeInterpolator` که از نقاط پراکنده‌ی ماوس، dabهایی با فاصله‌ی یکنواخت بسازد (مستقل از سرعت ماوس).",
      "رندر dabها روی GPU با instancing: یک فراخوانی رسم برای صدها dab.",
      "پاک‌کن بدون «رنگ پس‌زمینه»: با معادله‌ی blend.",
      "رابط ساده: انتخاب قلم/پاک‌کن، اندازه و سختی.",
    ],
  },
  prerequisites: [
    "درس ۱ (راه‌حل، ViewTransform، CanvasRenderer، RenderTarget، ShaderProgram)",
    "فهم ابتدایی از آلفا و ترکیب رنگ",
  ],
  solutions: [
    {
      name: "راه‌حل الف: خط ضخیم بین نقاط (polyline / triangle strip)",
      description: "هر دو نقطه‌ی متوالی را با یک مستطیل ضخیم وصل کنیم.",
      pros: ["برای براش سخت و ساده کم‌کد است", "ظاهر پیوسته"],
      cons: [
        "با آلفای کمتر از ۱، محل اتصال قطعه‌ها دوبار رنگ می‌شود (لکه‌های تیره‌تر)",
        "براش نرم و بافت‌دار تقریباً غیرممکن است",
        "اندازه/شفافیت متغیر در طول مسیر (فشار قلم) مشکل‌ساز است",
      ],
    },
    {
      name: "راه‌حل ب: stamping روی GPU (instanced dabs)",
      description:
        "مسیر را با فاصله‌ی ثابت نمونه‌برداری می‌کنیم؛ هر نمونه یک dab است. dabها به‌صورت instance در یک draw call رسم می‌شوند.",
      pros: [
        "یک مدل واحد برای براش نرم/سخت/بافت‌دار؛ هر dab می‌تواند اندازه و شفافیت خودش را داشته باشد (برای درس‌های بعد)",
        "سرعت بالا: GPU مستطیل‌های کوچک زیادی را موازی رسم می‌کند",
        "همان مدلی است که برنامه‌های نقاشی دیجیتال استفاده می‌کنند",
      ],
      cons: [
        "باید interpolator و spacing را درست پیاده کنیم (کد بیشتر)",
        "ترتیب رسم dabهای هم‌پوشان مهم است (OpenGL ترتیب primitiveها را حفظ می‌کند)",
      ],
      chosen: true,
    },
    {
      name: "راه‌حل ج: stamping روی CPU داخل آرایه‌ی پیکسل",
      description: "هر dab را با حلقه روی بایت‌های یک bitmap ترکیب کنیم.",
      pros: ["بدون OpenGL و بدون وابستگی به شیدر", "کنترل کامل پیکسل‌ها"],
      cons: ["برای براش بزرگ (۲۰۰ پیکسل) روی بوم بزرگ کند", "برای بارگذاری روی GPU و نمایش باید هر بار آپلود شود"],
    },
  ],
  decision:
    "راه‌حل ب. هسته‌ی تمام ویژگی‌های بعدی (فشار، شفافیت، فلو، تکسچر، دوال براش و Smudge) روی «دنباله‌ای از dab» ساخته می‌شود. برای پاک‌کن هم از معادله‌ی blend استفاده می‌کنیم؛ رنگ‌آمیزی با «رنگ پس‌زمینه» روی بوم شفاف یا چندلایه غلط است.",
  design: {
    text: [
      "جریان داده: ورودی ماوس → تبدیل به مختصات بوم → `StrokeInterpolator` (dabها) → صف `DabBatch` → در `Render`، `BrushRenderer` همه را روی بوم می‌کشد → `CanvasRenderer` بوم را نمایش می‌دهد.",
      "چرا صف؟ رویدادهای ماوس روی UI thread می‌آیند ولی تنها داخل `Render` مطمئنیم GL context فعال است. پس ورودی را «ثبت» می‌کنیم و در Render «اجرا». هر batch نسخه‌ی کپی‌شده‌ی تنظیمات براش را دارد تا تغییر اسلایدر وسط کار ضربه‌های صف‌شده را خراب نکند.",
      "**Premultiplied alpha**: رنگ ذخیره‌شده در بوم از قبل در آلفا ضرب شده است. مزیت: فرمول ترکیب عادی برای هر چهار کانال یکی است: `out = src + dst × (1 − src.a)`؛ یعنی `glBlendFunc(One, OneMinusSrcAlpha)`. فرمول پاک‌کن: `out = dst × (1 − src.a)` یعنی `glBlendFunc(Zero, OneMinusSrcAlpha)`. این ضرایب در جدول ضرایب مستندات Khronos آمده‌اند.",
    ],
    diagram: r`
 Mouse events (DIPs)                         UI thread
      │  × (FrameBufferWidth / ActualWidth)
      ▼
 ViewTransform.ScreenToCanvas ──▶ StrokeInterpolator.Begin/Extend
                                        │  List<Dab>
                                        ▼
                               DabBatch(brushClone, dabs) ──▶ _pending queue
 ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─
 GLWpfControl.Render                          GL context current
      │
      ├─▶ BrushRenderer.Draw(canvas, batch)   (instanced quads, blend)
      └─▶ CanvasRenderer.Draw(screen, view)

 Spacing با "باقی‌مانده" (carry):
   p0 ──●────●────●──┬──p1   ●=dab   فاصله‌ی ثابت S
                     └ باقی‌مانده تا dab بعدی منتقل می‌شود به قطعه‌ی بعدی
`,
    diagramCaption: "شکل ۱: مسیر داده از ماوس تا پیکسل، و منطق carry در interpolator.",
  },
  steps: [
    {
      title: "گام ۱ — مدل براش در Core",
      body: [
        "تنظیمات براش را در Core نگه می‌داریم تا بدون GPU قابل‌تست باشد. `Hardness` از ۰ (کاملاً نرم) تا ۱ (لبه‌ی تیز) است. `Spacing` نسبتی از قطر است: ۰٫۱۵ یعنی فاصله‌ی dabها ۱۵٪ قطر. حداقل فاصله‌ی ۱ پیکسل را اجبار می‌کنیم تا حلقه‌ی بی‌نهایت نداشته باشیم.",
        "رنگ به‌صورت RGBA **غیر**premultiplied در تنظیمات می‌ماند (رنگ انتخابی کاربر)، و ضرب در آلفا داخل شیدر انجام می‌شود.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/BrushMode.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Core.Brushes;

public enum BrushMode
{
    Paint,
    Erase,
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/BrushSettings.cs",
          lang: "csharp",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Brushes;

public sealed class BrushSettings
{
    /// <summary>Diameter in canvas pixels (>= 1).</summary>
    public float Diameter
    {
        get;
        set => field = Math.Max(1f, value);
    } = 24f;

    /// <summary>0 = fully soft, 1 = hard edge.</summary>
    public float Hardness
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 0.7f;

    /// <summary>Distance between dabs as a fraction of the diameter.</summary>
    public float Spacing
    {
        get;
        set => field = Math.Clamp(value, 0.01f, 2f);
    } = 0.15f;

    /// <summary>Straight (non-premultiplied) RGBA, each in 0..1.</summary>
    public Vector4 Color { get; set; } = new(0.08f, 0.08f, 0.10f, 1f);

    public BrushMode Mode { get; set; } = BrushMode.Paint;

    /// <summary>Spacing in canvas pixels; never below 1 px so loops always terminate.</summary>
    public float SpacingInPixels => MathF.Max(1f, Diameter * Spacing);

    /// <summary>Snapshot used by a stroke so UI changes cannot alter it mid-stroke.</summary>
    public BrushSettings Clone() => (BrushSettings)MemberwiseClone();
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Dab.cs",
          lang: "csharp",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Brushes;

/// <summary>One stamp of the brush at a canvas position.</summary>
public readonly record struct Dab(Vector2 Position, float Diameter);

/// <summary>Dabs produced together, with the (immutable-by-convention) brush that made them.</summary>
public sealed record DabBatch(BrushSettings Brush, IReadOnlyList<Dab> Dabs);
`,
        },
      ],
    },
    {
      title: "گام ۲ — StrokeInterpolator و تست‌هایش",
      body: [
        "کلید الگوریتم، فیلد `_untilNextDab` است: فاصله‌ای که تا dab بعدی باقی مانده. اگر قطعه‌ی ماوس از dab بعدی کوتاه‌تر باشد، باقی‌مانده را کم می‌کنیم و به رویداد بعدی منتقل می‌شود. بدون این «carry»، سرعت ماوس روی فاصله‌ی dabها اثر می‌گذاشت (حرکت کند = dab متراکم، سریع = نقطه‌چین).",
        "تست مهم: تقسیم یک خط به دو رویداد یا یک رویداد باید **دقیقاً** همان dabها را بدهد.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/StrokeInterpolator.cs",
          lang: "csharp",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Brushes;

/// <summary>Converts sparse pointer samples into evenly spaced dabs.</summary>
public sealed class StrokeInterpolator
{
    private Vector2 _last;
    private float _untilNextDab;

    public bool IsActive { get; private set; }

    public void Begin(Vector2 start, BrushSettings brush, List<Dab> output)
    {
        IsActive = true;
        _last = start;
        _untilNextDab = brush.SpacingInPixels;
        output.Add(new Dab(start, brush.Diameter));
    }

    public void Extend(Vector2 to, BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;

        Vector2 delta = to - _last;
        float length = delta.Length();
        if (length <= 1e-6f) return;

        Vector2 direction = delta / length;
        float travelled = 0f;

        while (length - travelled >= _untilNextDab)
        {
            travelled += _untilNextDab;
            output.Add(new Dab(_last + direction * travelled, brush.Diameter));
            _untilNextDab = brush.SpacingInPixels;
        }

        _untilNextDab -= length - travelled; // carry the remainder into the next segment
        _last = to;
    }

    public void End() => IsActive = false;
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/StrokeInterpolatorTests.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;

namespace PaintApp.Core.Tests;

public class StrokeInterpolatorTests
{
    // diameter 20 * spacing 0.1 = 2 px between dabs
    private static BrushSettings TwoPixelBrush() => new() { Diameter = 20f, Spacing = 0.1f };

    [Fact]
    public void Begin_EmitsOneDabAtStart()
    {
        var dabs = new List<Dab>();
        new StrokeInterpolator().Begin(new Vector2(5, 7), TwoPixelBrush(), dabs);

        Assert.Single(dabs);
        Assert.Equal(new Vector2(5, 7), dabs[0].Position);
    }

    [Fact]
    public void StraightLine_ProducesEvenlySpacedDabs()
    {
        var brush = TwoPixelBrush();
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();

        stroke.Begin(Vector2.Zero, brush, dabs);
        stroke.Extend(new Vector2(10, 0), brush, dabs);

        Assert.Equal(6, dabs.Count); // x = 0,2,4,6,8,10
        for (int i = 0; i < dabs.Count; i++)
            Assert.Equal(i * 2f, dabs[i].Position.X, 1e-4f);
    }

    [Fact]
    public void SplittingTheSegment_DoesNotChangeDabPositions()
    {
        var brush = TwoPixelBrush();
        var whole = new List<Dab>();
        var split = new List<Dab>();

        var a = new StrokeInterpolator();
        a.Begin(Vector2.Zero, brush, whole);
        a.Extend(new Vector2(10, 0), brush, whole);

        var b = new StrokeInterpolator();
        b.Begin(Vector2.Zero, brush, split);
        b.Extend(new Vector2(3, 0), brush, split);
        b.Extend(new Vector2(3.5f, 0), brush, split);
        b.Extend(new Vector2(10, 0), brush, split);

        Assert.Equal(whole.Count, split.Count);
        for (int i = 0; i < whole.Count; i++)
            Assert.Equal(whole[i].Position.X, split[i].Position.X, 1e-3f);
    }

    [Fact]
    public void StandingStill_EmitsNothing()
    {
        var brush = TwoPixelBrush();
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(new Vector2(4, 4), brush, dabs);

        stroke.Extend(new Vector2(4, 4), brush, dabs);

        Assert.Single(dabs);
    }

    [Fact]
    public void ExtendBeforeBegin_IsIgnored()
    {
        var dabs = new List<Dab>();
        new StrokeInterpolator().Extend(new Vector2(10, 10), TwoPixelBrush(), dabs);
        Assert.Empty(dabs);
    }

    [Fact]
    public void HundredPixelLine_Diameter10_Spacing025_Emits41Dabs()
    {
        var brush = new BrushSettings { Diameter = 10f, Spacing = 0.25f }; // 2.5 px
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();

        stroke.Begin(Vector2.Zero, brush, dabs);
        stroke.Extend(new Vector2(100, 0), brush, dabs);

        Assert.Equal(41, dabs.Count);
    }

    [Fact]
    public void TinyBrush_NeverSpacesBelowOnePixel()
    {
        var brush = new BrushSettings { Diameter = 1f, Spacing = 0.01f };
        Assert.Equal(1f, brush.SpacingInPixels);
    }

    [Fact]
    public void Settings_AreClamped()
    {
        var brush = new BrushSettings { Diameter = -5f, Hardness = 9f };
        Assert.Equal(1f, brush.Diameter);
        Assert.Equal(1f, brush.Hardness);
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۳ — BrushRenderer: instancing روی GPU",
      body: [
        "دو بافر داریم: بافر ثابت چهار گوشه‌ی مستطیل (−۱ تا ۱) و بافر instance که برای هر dab سه عدد دارد: `x, y, diameter`. با `VertexAttribDivisor(1, 1)` به GPU می‌گوییم attribute شماره‌ی ۱ فقط به‌ازای هر instance جلو برود، نه هر رأس.",
        "شیدر قطعه فاصله‌ی `d` از مرکز را (۰ تا ۱) حساب می‌کند. `soft` عرض ناحیه‌ی محوشدن است: حداقل `۱٫۵ × fwidth(d)` تا حتی براش کاملاً سخت هم لبه‌ی ضدالیاس (anti-aliased) داشته باشد.",
        "خروجی `vec4(rgb × a, a)` است؛ یعنی premultiplied. حالت blend بسته به `BrushMode` انتخاب می‌شود.",
      ],
      files: [
        {
          path: "src/PaintApp.Rendering/BrushRenderer.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;

namespace PaintApp.Rendering;

/// <summary>Draws batches of dabs into a render target with instanced quads.</summary>
public sealed class BrushRenderer : IDisposable
{
    private const int FloatsPerDab = 3; // x, y, diameter

    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // -1..1
        layout(location = 1) in vec3 aDab;      // x, y, diameter in canvas px
        uniform vec2 uCanvas;
        out vec2 vLocal;
        void main()
        {
            vLocal = aCorner;
            vec2 p = aDab.xy + aCorner * (aDab.z * 0.5);
            gl_Position = vec4(p.x / uCanvas.x * 2.0 - 1.0, 1.0 - p.y / uCanvas.y * 2.0, 0.0, 1.0);
        }
        """;

    private const string FragmentSource = """
        #version 330 core
        in vec2 vLocal;
        uniform vec4 uColor;        // straight RGBA
        uniform float uHardness;    // 0..1
        out vec4 FragColor;
        void main()
        {
            float d = length(vLocal);                                   // 0 at center, 1 at rim
            float soft = max(1.0 - uHardness, 1.5 * fwidth(d));         // width of the fade band
            float mask = smoothstep(0.0, 1.0, clamp((1.0 - d) / soft, 0.0, 1.0));
            float a = uColor.a * mask;
            FragColor = vec4(uColor.rgb * a, a);                        // premultiplied
        }
        """;

    private readonly ShaderProgram _shader;
    private readonly int _vao;
    private readonly int _cornerVbo;
    private readonly int _instanceVbo;
    private float[] _scratch = new float[256 * FloatsPerDab];

    /// <summary>Create while the GL context is current.</summary>
    public BrushRenderer()
    {
        _shader = new ShaderProgram(VertexSource, FragmentSource);

        _vao = GL.GenVertexArray();
        GL.BindVertexArray(_vao);

        float[] corners = [-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f];
        _cornerVbo = GL.GenBuffer();
        GL.BindBuffer(BufferTarget.ArrayBuffer, _cornerVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, corners.Length * sizeof(float), corners, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), 0);

        _instanceVbo = GL.GenBuffer();
        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, FloatsPerDab, VertexAttribPointerType.Float, false, FloatsPerDab * sizeof(float), 0);
        GL.VertexAttribDivisor(1, 1); // advance once per instance
    }

    public void Draw(RenderTarget target, DabBatch batch)
    {
        int count = batch.Dabs.Count;
        if (count == 0) return;

        if (_scratch.Length < count * FloatsPerDab)
            _scratch = new float[count * FloatsPerDab * 2];

        for (int i = 0; i < count; i++)
        {
            Dab dab = batch.Dabs[i];
            _scratch[i * FloatsPerDab + 0] = dab.Position.X;
            _scratch[i * FloatsPerDab + 1] = dab.Position.Y;
            _scratch[i * FloatsPerDab + 2] = dab.Diameter;
        }

        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, count * FloatsPerDab * sizeof(float), _scratch, BufferUsageHint.StreamDraw);

        target.Bind();
        GL.Enable(EnableCap.Blend);
        if (batch.Brush.Mode == BrushMode.Paint)
            GL.BlendFunc(BlendingFactor.One, BlendingFactor.OneMinusSrcAlpha);   // out = src + dst*(1-src.a)
        else
            GL.BlendFunc(BlendingFactor.Zero, BlendingFactor.OneMinusSrcAlpha);  // out = dst*(1-src.a)

        _shader.Use();
        _shader.SetVector2("uCanvas", new Vector2(target.Width, target.Height));
        _shader.SetVector4("uColor", batch.Brush.Color);
        _shader.SetFloat("uHardness", batch.Brush.Hardness);

        GL.BindVertexArray(_vao);
        GL.DrawArraysInstanced(PrimitiveType.TriangleStrip, 0, 4, count);
        GL.Disable(EnableCap.Blend);
    }

    public void Dispose()
    {
        _shader.Dispose();
        GL.DeleteBuffer(_cornerVbo);
        GL.DeleteBuffer(_instanceVbo);
        GL.DeleteVertexArray(_vao);
    }
}
`,
        },
      ],
      callouts: [
        {
          kind: "info",
          title: "چرا ترتیب dabها حفظ می‌شود؟",
          text: "در یک draw call، OpenGL موظف است primitiveها را به ترتیب پردازش کند؛ به همین دلیل dabهای هم‌پوشان در یک batch درست روی هم می‌نشینند. (برای مستندات دقیق ترتیب blend به مشخصات OpenGL مراجعه کنید؛ من این بند را در متن مشخصات بررسی نکرده‌ام و متکی بر رفتار رایج است.)",
        },
      ],
    },
    {
      title: "گام ۴ — رابط کاربری و ورودی ماوس",
      body: [
        "نوار ابزار ساده با دو RadioButton (قلم/پاک‌کن) و دو Slider. رویدادهای ماوس را به کنترل GL وصل می‌کنیم. دو نکته‌ی مهم:",
        "۱) `GetPosition` مختصات را بر حسب DIP می‌دهد ولی `ViewTransform` در پیکسل‌های فریم‌بافر کار می‌کند؛ ضریب `FrameBufferWidth / ActualWidth` را اعمال می‌کنیم. ۲) با `CaptureMouse` حتی اگر ماوس از کنترل بیرون رفت ضربه ادامه پیدا کند.",
        "در متد `OnMouseMove` از **collection expression arguments** در C# 15 برای ساخت لیست با ظرفیت اولیه استفاده شده است.",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/MainWindow.xaml",
          lang: "xaml",
          note: "تغییر نسبت به درس ۱: نوار ابزار + رویدادهای ماوس.",
          code: r`
<Window x:Class="PaintApp.Wpf.MainWindow"
        xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:gl="clr-namespace:OpenTK.Wpf;assembly=GLWpfControl"
        Title="PaintApp" Width="1280" Height="800" Background="#202024">
    <DockPanel>
        <Border DockPanel.Dock="Top" Background="#2A2A30" Padding="10,8">
            <StackPanel Orientation="Horizontal" TextElement.Foreground="White">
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
          note: "تغییر نسبت به درس ۱: صف DabBatch، ورودی ماوس و فراخوانی BrushRenderer.",
          code: r`
using System.Numerics;
using System.Windows;
using System.Windows.Input;
using OpenTK.Wpf;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Rendering;

namespace PaintApp.Wpf;

public partial class MainWindow : Window
{
    private static readonly CanvasSize DocumentSize = new(2048, 1536);

    private readonly ViewTransform _view = new();
    private readonly BrushSettings _brush = new();          // what the UI currently says
    private readonly StrokeInterpolator _stroke = new();
    private readonly List<DabBatch> _pending = [];          // produced on input, consumed in Render

    private BrushSettings _strokeBrush = new();             // frozen copy for the active stroke
    private CanvasRenderer? _renderer;
    private BrushRenderer? _brushRenderer;
    private bool _fitRequested = true;

    public MainWindow()
    {
        InitializeComponent();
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

        if (_fitRequested)
        {
            _view.FitToViewport(new Vector2(width, height), DocumentSize);
            _fitRequested = false;
        }

        foreach (DabBatch batch in _pending)
            _brushRenderer.Draw(_renderer.Canvas, batch);
        _pending.Clear();

        _renderer.Draw(GlControl.Framebuffer, width, height, _view);
    }

    // ---------- input ----------

    private Vector2 ToCanvas(MouseEventArgs e)
    {
        Point p = e.GetPosition(GlControl); // device-independent units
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
        List<Dab> dabs = [with(capacity: 16)]; // C# 15 collection expression arguments
        produce(dabs);
        if (dabs.Count == 0) return;

        _pending.Add(new DabBatch(_strokeBrush, dabs));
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
        _stroke.End();
        GlControl.ReleaseMouseCapture();
    }

    private void OnLostMouseCapture(object sender, MouseEventArgs e) => _stroke.End();
}
`,
        },
      ],
      callouts: [
        {
          kind: "net",
          title: "C# 15 — collection expression arguments",
          text: "عبارت `[with(capacity: 16)]` فقط در .NET 11 / C# 15 کامپایل می‌شود. معادل برای نسخه‌های قدیمی: `new List<Dab>(16)`. کاربردش اینجا جزئی است؛ فقط برای نشان‌دادن جایی است که واقعاً مفید می‌شود (ساخت مجموعه با ظرفیت/comparer بدون ترک سینتکس collection expression).",
        },
        {
          kind: "unverified",
          title: "اجرای واقعی",
          text: "کدهای WPF/GL این درس روی لینوکس **کامپایل** شده‌اند ولی روی ویندوز با GPU **اجرا نشده‌اند**. به‌ویژه این‌که رویدادهای ماوس روی `GLWpfControl` (FrameworkElement با رندر سفارشی) در hit-testing دریافت می‌شوند را اجرا نکرده‌ام. اگر رویداد نیامد، پشت کنترل یک `Border` با Background شفاف-نه-null (مثلاً Transparent) بگذارید.",
        },
      ],
    },
  ],
  changes: [
    "جدید: `BrushMode`, `BrushSettings`, `Dab`, `DabBatch`, `StrokeInterpolator` (Core) و `BrushRenderer` (Rendering).",
    "تغییر: `MainWindow.xaml` (نوار ابزار، رویدادهای ماوس) و `MainWindow.xaml.cs` (صف dab، ورودی، رسم).",
    "بدون تغییر: `ViewTransform`, `CanvasRenderer`, `RenderTarget`, `ShaderProgram`.",
    "تست‌ها: ۸ تست جدید برای interpolator و تنظیمات براش.",
  ],
  testing: {
    manual: [
      "با قلم یک خط تند و یک خط کند بکشید: فاصله‌ی نقطه‌ها (چگالی) باید یکنواخت دیده شود.",
      "سختی را روی ۰ و ۱ امتحان کنید: لبه‌ی نرم و تیز؛ هر دو بدون دندانه‌ی پله‌ای.",
      "با پاک‌کن روی بخشی از نقاشی بکشید: باید کاغذ سفید دیده شود، نه رنگ سفید جدید (برای اطمینان: بعداً در درس لایه‌ها شفاف می‌ماند).",
      "پنجره را تغییر اندازه دهید و بکشید: نقطه‌ی رسم زیر مکان‌نما باشد (بدون جابه‌جایی).",
    ],
    automated: [
      "تست‌های StrokeInterpolator: dab ابتدا، فاصله‌ی یکنواخت، ثابت‌ماندن نتیجه با تقسیم قطعه، حرکت نکردن، قبل از Begin، شمارش ۴۱ dab، حداقل spacing.",
      "تست تنظیمات: clamp قطر و سختی.",
    ],
    commonErrors: [
      {
        error: "فقط نقطه‌چین می‌کشد",
        cause: "interpolator استفاده نشده؛ فقط در هر رویداد MouseMove یک dab می‌گذاریم.",
        fix: "همیشه از `StrokeInterpolator.Extend` استفاده کنید تا بین دو رویداد dab بسازد.",
      },
      {
        error: "پاک‌کن، رنگ سیاه/سفید می‌کشد",
        cause: "حالت blend برای Erase تنظیم نشده یا هنوز `BlendFunc(One, OneMinusSrcAlpha)` فعال است.",
        fix: "برای پاک‌کن `BlendFunc(Zero, OneMinusSrcAlpha)` را بزنید.",
      },
      {
        error: "هاله‌ی تیره دور براش نرم",
        cause: "شیدر رنگ را در آلفا ضرب نمی‌کند ولی blend از نوع premultiplied است (یا برعکس).",
        fix: "قرارداد را یکی کنید: خروجی `vec4(rgb*a, a)` + `One, OneMinusSrcAlpha`.",
      },
      {
        error: "ضربه تا حرکت بعدی ماوس دیده نمی‌شود",
        cause: "پس از ثبت dab، `InvalidateVisual()` صدا زده نشده (RenderContinuously=false).",
        fix: "هر جا چیزی عوض می‌شود، رسم بعدی را درخواست کنید.",
      },
      {
        error: "کلیک کردن جای دیگری می‌نشیند (در نمایشگر ۱۵۰٪)",
        cause: "مختصات DIP مستقیم به ViewTransform داده شده.",
        fix: "ضریب `FrameBufferWidth / ActualWidth` را اعمال کنید.",
      },
    ],
    debug: [
      "برای دیدن dabها، موقتاً Spacing را ۱٫۰ و Hardness را ۱ کنید؛ دایره‌ها جدا دیده می‌شوند و فاصله‌گذاری را می‌شود با چشم سنجید.",
      "تعداد dab هر batch را در Debug.WriteLine بنویسید؛ اگر با کوچک‌ترین حرکت هزاران dab می‌آید، spacing یا قطر اشتباه است.",
    ],
  },
  projectManagement: {
    title: "تقسیم کار به برش‌های کوچک و Pull Request",
    points: [
      "Issue بزرگ «براش» را به سه Issue کوچک بشکنید: (۱) interpolator + تست، (۲) رندرر GPU، (۳) UI. هر کدام یک PR مستقل.",
      "اول تست و منطق Core را commit کنید؛ وقتی بخش GPU خراب شد، می‌دانید منطق سالم است.",
      "**Spike**: اگر مطمئن نیستید (مثلاً blend پاک‌کن)، یک شاخه‌ی آزمایشی کوتاه بسازید، جواب را بیاموزید و بعد دوباره تمیز پیاده کنید. شاخه‌ی spike را merge نکنید.",
      "Refactor کوچک امروز: `MainWindow` دیگر منطق interpolation ندارد؛ فقط ورودی را به Core می‌دهد. وقتی MainWindow بیش از ~۲۰۰ خط شد، نشانه‌ی استخراج یک `CanvasController` است (درس‌های بعد).",
    ],
    example: {
      path: "commands/04-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/2a-stroke-interpolator
git add -A && git commit -m "test: stroke interpolator spacing and carry"
git add -A && git commit -m "feat: stroke interpolator"
git switch -c feature/2b-brush-renderer
git add -A && git commit -m "feat: instanced dab renderer with premultiplied blend"
git switch -c feature/2c-brush-ui
git add -A && git commit -m "feat: brush/eraser toolbar and mouse input"
git tag lesson-02
`,
    },
  },
  exercises: [
    {
      q: "برای یک خط ۱۰۰ پیکسلی با قطر ۱۰ و spacing برابر ۰٫۲۵ چند dab تولید می‌شود؟",
      answer: "فاصله = ۱۰ × ۰٫۲۵ = ۲٫۵ پیکسل. ۱۰۰ ÷ ۲٫۵ = ۴۰ فاصله، به‌علاوه‌ی dab اول = ۴۱ dab. همین مورد در تست `HundredPixelLine_Diameter10_Spacing025_Emits41Dabs` اجرا و تأیید شده است.",
    },
    {
      q: "اگر فیلد `_untilNextDab` را حذف کنیم و در هر `Extend` همیشه از ابتدای قطعه فاصله بگیریم، چه اتفاقی می‌افتد؟",
      answer:
        "برای قطعه‌های کوتاه‌تر از spacing اصلاً dabی ساخته نمی‌شود، و برای قطعه‌های بلند فاصله‌ی dab در مرز قطعه‌ها بهم می‌خورد. چون ماوس کند قطعه‌های بسیار کوتاه می‌فرستد، با حرکت آرام خط کاملاً بریده می‌شود. carry دقیقاً برای رفع همین است؛ و تست «تقسیم قطعه» آن را حفاظت می‌کند.",
    },
    {
      q: "براش مربعی: شیدر قطعه را طوری عوض کنید که به‌جای دایره مربع بکشد.",
      hint: "به‌جای `length(vLocal)` از بزرگ‌ترین مولفه‌ی قدرمطلق استفاده کنید.",
      answer: "فاصله‌ی چبیشف (بی‌نهایت-نُرم) مربع می‌دهد. توجه: `fwidth` همچنان برای لبه‌ی نرم کار می‌کند. (این پاسخ در پروژه‌ی ساخته‌شده نیست و آزمایش نشده.)",
      answerCode: r`
float d = max(abs(vLocal.x), abs(vLocal.y)); // instead of length(vLocal)
`,
    },
  ],
  resources: [
    { title: "OpenGL Wiki — Blending (Khronos)", url: "https://www.khronos.org/opengl/wiki/Blending", kind: "official", verified: true },
    { title: "OpenGL Wiki — glBlendFuncSeparate", url: "https://wikis.khronos.org/opengl/GLAPI/glBlendFuncSeparate", kind: "official", verified: true },
    { title: "MouseEventArgs.GetPosition (Microsoft Learn)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.input.mouseeventargs.getposition", kind: "official", verified: true },
    { title: "Announcing .NET 11 — بخش C# 15 (collection expression arguments)", url: "https://devblogs.microsoft.com/dotnet/announcing-dotnet-11/", kind: "official", verified: true },
    { title: "What's new in C# 15 (Microsoft Learn)", url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-15", kind: "official", verified: true },
    { title: "OpenTK — Learn OpenTK", url: "https://opentk.net/learn/index.html", kind: "official", verified: true },
  ],
  dotnetNotes: [
    {
      version: "11",
      feature: "C# 15: collection expression arguments — [with(capacity: n)]",
      usedWhere: "MainWindow.Enqueue — ساخت List<Dab> با ظرفیت اولیه",
      url: "https://devblogs.microsoft.com/dotnet/announcing-dotnet-11/",
    },
    {
      version: "10",
      feature: "C# 14: کلیدواژه‌ی field",
      usedWhere: "BrushSettings — clamp شدن Diameter / Hardness / Spacing در setter",
      url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14",
    },
  ],
};
