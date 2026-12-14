import type { Lesson } from "../types";

const r = String.raw;

export const lesson05: Lesson = {
  id: "05-opacity-flow",
  order: 5,
  title: "شفافیت و فلو",
  subtitle: "بافر ضربه (stroke buffer): سقف شفافیت برای کل ضربه، انباشت رنگ برای هر dab",
  minutes: 85,
  tags: ["Opacity", "Flow", "stroke buffer", "composite", "scissor", "RGBA8", "blend"],
  problem: {
    story: [
      "اگر برای شفافیت ۵۰٪ فقط آلفای هر dab را نصف کنیم، dabهای هم‌پوشان روی هم انباشته می‌شوند و بعد از ۱۰ dab آلفا تقریباً ۱۰۰٪ می‌شود: ضربه‌ی «نیمه‌شفاف» وسطش کاملاً پررنگ است. نقاش‌ها دو مفهوم متفاوت می‌خواهند:",
      "**Opacity** سقف شفافیت **کل ضربه** است (هرگز از آن بیشتر نمی‌شود، هر قدر ضربه روی خودش برگردد). **Flow** سرعت انباشت رنگ **هر dab** است (مثل ایربراش: هرچه بیشتر بکشید پررنگ‌تر).",
    ],
    goals: [
      "بافر ضربه‌ی جدا: dabها (با flow) در آن انباشته می‌شوند.",
      "پیش‌نمایش زنده‌ی ضربه روی بوم بدون دست‌زدن به بوم؛ اعمال نهایی با opacity هنگام رها کردن قلم.",
      "پاک‌کن هم همین مسیر را بگیرد (opacity و flow برای پاک‌کن).",
      "سازگاری با Undo درس ۳: بوم فقط هنگام commit تغییر می‌کند.",
    ],
  },
  prerequisites: ["درس ۲ تا ۴ (BrushRenderer، DeferredActions، CanvasHistorySurface، فشار)", "فهم premultiplied alpha از درس ۲"],
  solutions: [
    {
      name: "راه‌حل الف: آلفای هر dab = opacity (بدون بافر)",
      description: "همان کاری که تا اینجا می‌شد؛ opacity را در رنگ ضرب کنیم.",
      pros: ["هیچ بافر اضافه‌ای لازم نیست", "ساده"],
      cons: ["opacity سقف نیست؛ انباشت می‌دهد (تست زیر نشانش می‌دهد)", "flow و opacity از هم جدا نمی‌شوند"],
    },
    {
      name: "راه‌حل ب: بافر ضربه + commit با opacity",
      description:
        "dabها با آلفای flow در یک تکسچر شفاف جداگانه رسم می‌شوند. هنگام نمایش، بافر روی بوم (در شیدر) پیش‌نمایش داده می‌شود. هنگام رها کردن قلم، بافر × opacity روی بوم ترکیب و سپس پاک می‌شود.",
      pros: [
        "دقیقاً مدل ذهنی Opacity و Flow در برنامه‌های حرفه‌ای",
        "پاک‌کن و رنگ‌کننده از یک مسیر می‌گذرند",
        "بوم هنگام ضربه دست‌نخورده است ⇒ Undo/shadow ساده‌تر می‌شود",
      ],
      cons: ["یک تکسچر هم‌اندازه‌ی بوم اضافه می‌شود (+۱۲ MiB)", "یک پاس ترکیب اضافه", "پیش‌نمایش و commit باید دقیقاً یک فرمول داشته باشند"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: معادله‌ی blend از نوع MAX (یا stencil) برای «هر پیکسل فقط یک‌بار»",
      description: "به‌جای جمع‌کردن آلفا، بیشینه‌ی آلفای dabها را در هر پیکسل نگه داریم.",
      pros: ["بدون انباشت؛ سقف خودبه‌خود حفظ می‌شود", "یک پاس کمتر"],
      cons: ["Flow (انباشت) غیرممکن می‌شود", "بافر ضربه همچنان لازم است اگر پاک‌کن و پیش‌نمایش درست بخواهیم"],
    },
  ],
  decision:
    "راه‌حل ب. تنها راهی است که هم Opacity (سقف) و هم Flow (انباشت) را مستقل و درست می‌دهد. هزینه‌ی حافظه‌ی ثابت و کوچکی دارد. (در مستندات ویکی Khronos معادله‌های GL_MIN و GL_MAX برای blend ذکر شده؛ راه‌حل ج از آن‌ها استفاده می‌کند ولی Flow را ندارد.)",
  design: {
    text: [
      "سه مرحله: **۱) تجمیع**: dabها با آلفای `flow × mask` در بافر ضربه با blend عادی (One, OneMinusSrcAlpha) انباشته می‌شوند. **۲) پیش‌نمایش**: شیدر نمایش، بافر را × opacity روی بوم می‌گذارد (برای پاک‌کن: بوم × (۱ − آلفا)). **۳) commit**: همان فرمول در بوم واقعی نوشته و بافر در ناحیه‌ی تغییرکرده پاک می‌شود.",
      "چون فرمول در پیش‌نمایش و commit یکی است، آنچه در حین کشیدن می‌بینید دقیقاً همان است که بعد از رها کردن می‌ماند. هر اختلاف بین این دو، باگ است.",
      "ریاضی آلفا: `over(src, dst) = src + dst × (1 − src)`. با n dab به آلفای flow=f: `1 − (1 − f)ⁿ` — به ۱ میل می‌کند. سپس `نهایی = آلفای بافر × opacity` که هرگز از opacity بیشتر نمی‌شود. (در `AlphaMath` پیاده و تست می‌شود.)",
      "ترتیب در یک ضربه: UI → `DeferredActions` ← `DrawBatch` (بافر) ... ← `CommitStroke`: ۱) ترکیب بافر در بوم ۲) ساخت فرمان Undo از بوم/سایه ۳) پاک‌کردن پیش‌نمایش.",
    ],
    diagram: r`
 dabs (pos, diameter, flow)
        │  blend: One, OneMinusSrcAlpha
        ▼
 ┌────────────────┐   preview (display shader)    ┌──────────────┐
 │  Stroke buffer │ ────────────────────────────▶ │ Screen       │
 │  (RGBA8, premul)│   Paint: c = o·op + c(1-o.a·op)│ canvas+overlay│
 └───────┬────────┘   Erase: c = c·(1 - o.a·op)   └──────────────┘
         │ commit (on stroke end, inside scissor = dirty rect)
         ▼
 ┌────────────────┐  Paint: blend(One, 1-SrcA),  src = buffer·opacity
 │ Canvas texture │  Erase: blend(Zero,1-SrcA),  src.a = buffer.a·opacity
 └───────┬────────┘
         │ history: before (shadow) / after (canvas) ⇒ PixelPatchCommand
         ▼
   clear buffer in dirty rect
`,
    diagramCaption: "شکل ۱: بافر ضربه بین dabها و بوم. بوم فقط در commit تغییر می‌کند.",
  },
  steps: [
    {
      title: "گام ۱ — ریاضی آلفا و تنظیمات Opacity / Flow در Core",
      body: [
        "اول مدل ریاضی را با تست روشن می‌کنیم: یک تست نشان می‌دهد چرا راه‌حل الف شکست می‌خورد (۱۰ dab با آلفای ۰٫۵ تقریباً ۱۰۰٪ می‌شوند) و تست دیگر نشان می‌دهد سقف opacity در راه‌حل ب برقرار می‌ماند.",
        "`Dab` حالا فیلد `Flow` دارد (پیش‌فرض ۱، پس کدهای قبلی که `new Dab(pos, d)` می‌نویسند کامپایل می‌مانند). فلو می‌تواند از فشار هم تأثیر بگیرد.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Compositing/AlphaMath.cs",
          lang: "csharp",
          note: "مدل CPU از همان فرمولی که GPU اجرا می‌کند؛ برای تست و مستندسازی.",
          code: r`
namespace PaintApp.Core.Compositing;

/// <summary>CPU reference of the alpha formulas the shaders use (premultiplied alpha).</summary>
public static class AlphaMath
{
    /// <summary>"over" for alpha: src + dst * (1 - src).</summary>
    public static float Over(float src, float dst) => src + dst * (1f - src);

    /// <summary>Alpha in the stroke buffer after <paramref name="dabCount"/> overlapping dabs of the given flow.</summary>
    public static float Accumulate(float flow, int dabCount)
    {
        float alpha = 0f;
        for (int i = 0; i < dabCount; i++) alpha = Over(flow, alpha);
        return alpha;
    }

    /// <summary>Final alpha on the canvas for a stroke: buffer alpha scaled by the stroke opacity (cap).</summary>
    public static float Commit(float bufferAlpha, float opacity) => bufferAlpha * opacity;
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Dab.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۳: Flow (با مقدار پیش‌فرض، سازگار با کد قبلی).",
          code: r`
using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Brushes;

/// <summary>One stamp of the brush: position, diameter and how much paint it deposits (0..1).</summary>
public readonly record struct Dab(Vector2 Position, float Diameter, float Flow = 1f)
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
        {
          path: "src/PaintApp.Core/Brushes/BrushSettings.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۴: Opacity, Flow, PressureControlsFlow, FlowAt.",
          code: r`
using System.Numerics;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

public sealed class BrushSettings
{
    /// <summary>Diameter in canvas pixels at full pressure (>= 1).</summary>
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

    // ---- pressure dynamics (lesson 4) ----

    public bool PressureControlsSize { get; set; } = true;

    public float MinSizeFraction
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 0.15f;

    public PressureCurve PressureCurve { get; set; } = new(1f);

    public float DiameterAt(float pressure)
    {
        if (!PressureControlsSize) return Diameter;

        float t = PressureCurve.Apply(pressure);
        float fraction = MinSizeFraction + (1f - MinSizeFraction) * t;
        return MathF.Max(1f, Diameter * fraction);
    }

    // ---- opacity & flow (lesson 5) ----

    /// <summary>Cap for the whole stroke (applied when the stroke is committed).</summary>
    public float Opacity
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 1f;

    /// <summary>Paint deposited by each dab; overlapping dabs build up.</summary>
    public float Flow
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 1f;

    public bool PressureControlsFlow { get; set; }

    public float FlowAt(float pressure) =>
        PressureControlsFlow ? Flow * PressureCurve.Apply(pressure) : Flow;

    // ---- spacing ----

    public float SpacingInPixels => SpacingFor(Diameter);

    public float SpacingFor(float diameter) => MathF.Max(1f, diameter * Spacing);

    public BrushSettings Clone() => (BrushSettings)MemberwiseClone();
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/StrokeInterpolator.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۴: فقط ساخت Dab با Flow.",
          code: r`
using System.Numerics;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

/// <summary>Converts sparse pointer samples into evenly spaced dabs.</summary>
public sealed class StrokeInterpolator
{
    private StrokePoint _last;
    private float _untilNextDab;

    public bool IsActive { get; private set; }

    public void Begin(Vector2 start, BrushSettings brush, List<Dab> output) =>
        Begin(new StrokePoint(start), brush, output);

    public void Extend(Vector2 to, BrushSettings brush, List<Dab> output) =>
        Extend(new StrokePoint(to), brush, output);

    public void Begin(StrokePoint start, BrushSettings brush, List<Dab> output)
    {
        IsActive = true;
        _last = start;

        float diameter = brush.DiameterAt(start.Pressure);
        output.Add(new Dab(start.Position, diameter, brush.FlowAt(start.Pressure)));
        _untilNextDab = brush.SpacingFor(diameter);
    }

    public void Extend(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;

        Vector2 delta = to.Position - _last.Position;
        float length = delta.Length();
        if (length <= 1e-6f)
        {
            _last = _last with { Pressure = to.Pressure };
            return;
        }

        Vector2 direction = delta / length;
        float travelled = 0f;

        while (length - travelled >= _untilNextDab)
        {
            travelled += _untilNextDab;

            float pressure = float.Lerp(_last.Pressure, to.Pressure, travelled / length);
            float diameter = brush.DiameterAt(pressure);
            output.Add(new Dab(_last.Position + direction * travelled, diameter, brush.FlowAt(pressure)));

            _untilNextDab = brush.SpacingFor(diameter);
        }

        _untilNextDab -= length - travelled;
        _last = to;
    }

    public void End() => IsActive = false;
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/FlowOpacityTests.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Compositing;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class FlowOpacityTests
{
    [Fact]
    public void WithoutStrokeBuffer_OpacityAccumulatesPastTheCap()
    {
        // lesson-2 style: every dab painted straight on the canvas with alpha = opacity
        float alpha = AlphaMath.Accumulate(flow: 0.5f, dabCount: 10);
        Assert.True(alpha > 0.99f); // "50% opacity" became ~100%
    }

    [Fact]
    public void WithStrokeBuffer_OpacityIsAHardCap()
    {
        const float opacity = 0.5f;
        float previous = 0f;

        for (int dabs = 1; dabs <= 200; dabs++)
        {
            float final = AlphaMath.Commit(AlphaMath.Accumulate(1f, dabs), opacity);
            Assert.True(final <= opacity + 1e-6f);
            Assert.True(final >= previous);
            previous = final;
        }
    }

    [Fact]
    public void Flow_BuildsUpGradually()
    {
        Assert.Equal(0.6513216f, AlphaMath.Accumulate(0.1f, 10), 1e-4f); // 1 - 0.9^10
        Assert.True(AlphaMath.Accumulate(0.1f, 3) < AlphaMath.Accumulate(0.1f, 4));
    }

    [Fact]
    public void Settings_AreClamped()
    {
        var brush = new BrushSettings { Opacity = 3f, Flow = -1f };
        Assert.Equal(1f, brush.Opacity);
        Assert.Equal(0f, brush.Flow);
    }

    [Fact]
    public void FlowAt_UsesPressureOnlyWhenEnabled()
    {
        var brush = new BrushSettings { Flow = 0.5f };
        Assert.Equal(0.5f, brush.FlowAt(0.2f));

        brush.PressureControlsFlow = true;
        Assert.Equal(0.25f, brush.FlowAt(0.5f), 1e-5f); // gamma 1: 0.5 * 0.5
    }

    [Fact]
    public void Interpolator_StampsFlowFromBrushAndPressure()
    {
        var brush = new BrushSettings { Flow = 0.8f, PressureControlsFlow = true, PressureControlsSize = false };
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();

        stroke.Begin(new StrokePoint(Vector2.Zero, 1f), brush, dabs);
        stroke.Extend(new StrokePoint(new Vector2(50, 0), 0.5f), brush, dabs);

        Assert.Equal(0.8f, dabs[0].Flow, 1e-5f);
        Assert.True(dabs[^1].Flow < dabs[0].Flow);
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۲ — BrushRenderer: ثبت flow در بافر",
      body: [
        "دو تغییر: ۱) برای هر dab چهار عدد می‌فرستیم (`x, y, diameter, flow`). ۲) BrushRenderer دیگر به حالت پاک‌کن/قلم کاری ندارد: **همیشه** با blend عادی در بافر ضربه رسم می‌کند؛ بافر فقط «ماسک آلفا + رنگ» است و حالت پاک‌کن در مرحله‌ی commit اعمال می‌شود.",
      ],
      files: [
        {
          path: "src/PaintApp.Rendering/BrushRenderer.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۲: چهار float برای هر dab (flow)، همیشه blend عادی.",
          code: r`
using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;

namespace PaintApp.Rendering;

/// <summary>Draws batches of dabs into a stroke buffer with instanced quads.</summary>
public sealed class BrushRenderer : IDisposable
{
    private const int FloatsPerDab = 4; // x, y, diameter, flow

    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // -1..1
        layout(location = 1) in vec4 aDab;      // x, y, diameter (canvas px), flow
        uniform vec2 uCanvas;
        out vec2 vLocal;
        out float vFlow;
        void main()
        {
            vLocal = aCorner;
            vFlow = aDab.w;
            vec2 p = aDab.xy + aCorner * (aDab.z * 0.5);
            gl_Position = vec4(p.x / uCanvas.x * 2.0 - 1.0, 1.0 - p.y / uCanvas.y * 2.0, 0.0, 1.0);
        }
        """;

    private const string FragmentSource = """
        #version 330 core
        in vec2 vLocal;
        in float vFlow;
        uniform vec4 uColor;        // straight RGBA
        uniform float uHardness;    // 0..1
        out vec4 FragColor;
        void main()
        {
            float d = length(vLocal);
            float soft = max(1.0 - uHardness, 1.5 * fwidth(d));
            float mask = smoothstep(0.0, 1.0, clamp((1.0 - d) / soft, 0.0, 1.0));
            float a = uColor.a * mask * vFlow;
            FragColor = vec4(uColor.rgb * a, a);        // premultiplied
        }
        """;

    private readonly ShaderProgram _shader;
    private readonly int _vao;
    private readonly int _cornerVbo;
    private readonly int _instanceVbo;
    private float[] _scratch = new float[256 * FloatsPerDab];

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
        GL.VertexAttribDivisor(1, 1);
    }

    /// <summary>Accumulates the batch in <paramref name="strokeBuffer"/> (always "normal" blending).</summary>
    public void Draw(RenderTarget strokeBuffer, DabBatch batch)
    {
        int count = batch.Dabs.Count;
        if (count == 0) return;

        if (_scratch.Length < count * FloatsPerDab)
            _scratch = new float[count * FloatsPerDab * 2];

        for (int i = 0; i < count; i++)
        {
            Dab dab = batch.Dabs[i];
            int o = i * FloatsPerDab;
            _scratch[o + 0] = dab.Position.X;
            _scratch[o + 1] = dab.Position.Y;
            _scratch[o + 2] = dab.Diameter;
            _scratch[o + 3] = dab.Flow;
        }

        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, count * FloatsPerDab * sizeof(float), _scratch, BufferUsageHint.StreamDraw);

        strokeBuffer.Bind();
        GL.Enable(EnableCap.Blend);
        GL.BlendFunc(BlendingFactor.One, BlendingFactor.OneMinusSrcAlpha);

        _shader.Use();
        _shader.SetVector2("uCanvas", new Vector2(strokeBuffer.Width, strokeBuffer.Height));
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
    },
    {
      title: "گام ۳ — StrokePainter: بافر، پیش‌نمایش و commit",
      body: [
        "`StrokePainter` مالک بافر ضربه است. متد `Commit` بافر را با یک quad تمام‌بوم ولی **محدود به scissor (مستطیل تغییرکرده)** در بوم می‌نویسد؛ scissor هم روی `Draw` و هم روی `Clear` اثر دارد، پس فقط همان ناحیه ترکیب و پاک می‌شود.",
        "فرمول commit: رنگ premultiplied بافر × opacity. برای رنگ‌آمیزی blend `(One, OneMinusSrcAlpha)` و برای پاک‌کن `(Zero, OneMinusSrcAlpha)` (فقط آلفا مهم است).",
      ],
      files: [
        {
          path: "src/PaintApp.Rendering/StrokePainter.cs",
          lang: "csharp",
          code: r`
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;

namespace PaintApp.Rendering;

/// <summary>What the display pass needs to show an in-progress stroke without touching the canvas.</summary>
public readonly record struct StrokePreview(int Texture, float Opacity, BrushMode Mode);

/// <summary>Owns the stroke buffer: accumulates dabs, previews them, and commits them to the canvas.</summary>
public sealed class StrokePainter : IDisposable
{
    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // -1..1
        out vec2 vUv;
        void main()
        {
            vUv = aCorner * 0.5 + 0.5;          // same orientation as the canvas: no flip
            gl_Position = vec4(aCorner, 0.0, 1.0);
        }
        """;

    private const string FragmentSource = """
        #version 330 core
        in vec2 vUv;
        uniform sampler2D uBuffer;   // premultiplied
        uniform float uOpacity;
        out vec4 FragColor;
        void main()
        {
            FragColor = texture(uBuffer, vUv) * uOpacity;
        }
        """;

    private readonly BrushRenderer _dabs = new();
    private readonly RenderTarget _buffer;
    private readonly ShaderProgram _composite;
    private readonly int _vao;
    private readonly int _vbo;

    public StrokePainter(int width, int height)
    {
        _buffer = new RenderTarget(width, height);
        _buffer.Clear(0f, 0f, 0f, 0f);
        _composite = new ShaderProgram(VertexSource, FragmentSource);

        float[] corners = [-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f];
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        GL.BindVertexArray(_vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, corners.Length * sizeof(float), corners, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), 0);
    }

    public void DrawDabs(DabBatch batch) => _dabs.Draw(_buffer, batch);

    public StrokePreview PreviewFor(BrushSettings brush) => new(_buffer.Texture, brush.Opacity, brush.Mode);

    /// <summary>Writes buffer x opacity into the canvas inside <paramref name="dirty"/>, then clears that part of the buffer.</summary>
    public void Commit(RenderTarget canvas, BrushSettings brush, PixelRect dirty)
    {
        PixelRect rect = dirty.Intersect(new PixelRect(0, 0, canvas.Width, canvas.Height));
        if (rect.IsEmpty) return;

        int glY = canvas.Height - (rect.Y + rect.Height); // scissor uses a bottom-left origin

        GL.Enable(EnableCap.ScissorTest);
        GL.Scissor(rect.X, glY, rect.Width, rect.Height);

        canvas.Bind();
        GL.Enable(EnableCap.Blend);
        if (brush.Mode == BrushMode.Paint)
            GL.BlendFunc(BlendingFactor.One, BlendingFactor.OneMinusSrcAlpha);
        else
            GL.BlendFunc(BlendingFactor.Zero, BlendingFactor.OneMinusSrcAlpha);

        _composite.Use();
        _composite.SetFloat("uOpacity", brush.Opacity);
        _composite.SetInt("uBuffer", 0);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _buffer.Texture);
        GL.BindVertexArray(_vao);
        GL.DrawArrays(PrimitiveType.TriangleStrip, 0, 4);
        GL.Disable(EnableCap.Blend);

        _buffer.Clear(0f, 0f, 0f, 0f); // the scissor box limits the clear to the dirty rect
        GL.Disable(EnableCap.ScissorTest);
    }

    public void Dispose()
    {
        _dabs.Dispose();
        _buffer.Dispose();
        _composite.Dispose();
        GL.DeleteBuffer(_vbo);
        GL.DeleteVertexArray(_vao);
    }
}
`,
        },
        {
          path: "src/PaintApp.Rendering/CanvasRenderer.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۱: پارامتر اختیاری preview و دو شاخه‌ی Paint/Erase در شیدر نمایش.",
          code: r`
using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;

namespace PaintApp.Rendering;

/// <summary>Owns the document texture and draws it (plus an optional stroke preview) to a target framebuffer.</summary>
public sealed class CanvasRenderer : IDisposable
{
    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // 0..1, y downward
        uniform vec4 uRect;                      // x, y, w, h in screen px (top-left origin)
        uniform vec2 uViewport;                  // framebuffer size in px
        out vec2 vUv;
        void main()
        {
            vec2 p = uRect.xy + aCorner * uRect.zw;
            gl_Position = vec4(p.x / uViewport.x * 2.0 - 1.0, 1.0 - p.y / uViewport.y * 2.0, 0.0, 1.0);
            vUv = vec2(aCorner.x, 1.0 - aCorner.y);   // canvas row 0 lives at texture top (v = 1)
        }
        """;

    // The preview must use the same formulas as StrokePainter.Commit, or what you see != what you get.
    private const string FragmentSource = """
        #version 330 core
        in vec2 vUv;
        uniform sampler2D uCanvas;      // premultiplied alpha
        uniform sampler2D uOverlay;     // stroke buffer
        uniform float uOverlayOpacity;
        uniform int uOverlayMode;       // 0 none, 1 paint, 2 erase
        uniform vec3 uPaper;
        out vec4 FragColor;
        void main()
        {
            vec4 c = texture(uCanvas, vUv);
            if (uOverlayMode == 1)
            {
                vec4 o = texture(uOverlay, vUv) * uOverlayOpacity;
                c = o + c * (1.0 - o.a);
            }
            else if (uOverlayMode == 2)
            {
                float a = texture(uOverlay, vUv).a * uOverlayOpacity;
                c = c * (1.0 - a);
            }
            FragColor = vec4(c.rgb + uPaper * (1.0 - c.a), 1.0);
        }
        """;

    private readonly ShaderProgram _shader;
    private readonly int _vao;
    private readonly int _vbo;

    public CanvasSize Size { get; }
    public RenderTarget Canvas { get; }

    public CanvasRenderer(CanvasSize size)
    {
        Size = size;
        _shader = new ShaderProgram(VertexSource, FragmentSource);

        float[] corners = [0f, 0f, 1f, 0f, 0f, 1f, 1f, 1f];
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        GL.BindVertexArray(_vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, corners.Length * sizeof(float), corners, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), 0);

        Canvas = new RenderTarget(size.Width, size.Height);
        Canvas.Clear(0f, 0f, 0f, 0f);
    }

    /// <param name="targetFramebuffer">Use GLWpfControl.Framebuffer, NOT 0.</param>
    public void Draw(int targetFramebuffer, int viewportWidth, int viewportHeight, ViewTransform view, StrokePreview? preview = null)
    {
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, targetFramebuffer);
        GL.Viewport(0, 0, viewportWidth, viewportHeight);
        GL.Disable(EnableCap.Blend);
        GL.Disable(EnableCap.ScissorTest);
        GL.ClearColor(0.125f, 0.125f, 0.14f, 1f);
        GL.Clear(ClearBufferMask.ColorBufferBit);

        _shader.Use();
        _shader.SetVector2("uViewport", new Vector2(viewportWidth, viewportHeight));
        _shader.SetVector4("uRect", new Vector4(view.Offset.X, view.Offset.Y, Size.Width * view.Zoom, Size.Height * view.Zoom));
        _shader.SetVector3("uPaper", new Vector3(1f, 1f, 1f));
        _shader.SetInt("uCanvas", 0);
        _shader.SetInt("uOverlay", 1);

        int mode = preview is null ? 0 : preview.Value.Mode == BrushMode.Erase ? 2 : 1;
        _shader.SetInt("uOverlayMode", mode);
        _shader.SetFloat("uOverlayOpacity", preview?.Opacity ?? 0f);

        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, preview?.Texture ?? Canvas.Texture);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, Canvas.Texture);

        GL.BindVertexArray(_vao);
        GL.DrawArrays(PrimitiveType.TriangleStrip, 0, 4);
    }

    public void Dispose()
    {
        Canvas.Dispose();
        _shader.Dispose();
        GL.DeleteBuffer(_vbo);
        GL.DeleteVertexArray(_vao);
    }
}
`,
        },
      ],
      callouts: [
        {
          kind: "warn",
          title: "پیش‌نمایش ≠ نتیجه = باگ",
          text: "دو فرمول در دو شیدر (نمایش و commit) باید هم‌ارز بمانند. اگر یکی را عوض کردید، دیگری را هم عوض کنید و در بازبینی کد صریحاً بپرسید.",
        },
      ],
    },
    {
      title: "گام ۴ — اتصال به پنجره و کنترل‌های Opacity / Flow",
      body: [
        "`_brushRenderer` با `_painter` (StrokePainter) جایگزین می‌شود. فیلد `_previewBrush` تعیین می‌کند آیا پیش‌نمایش نمایش داده شود: در اولین `DrawBatch` هر ضربه ست و در `CommitStroke` پاک می‌شود، هر دو داخل Render؛ بنابراین دو ضربه‌ی پشت‌سرهم قبل از اولین رسم هم قاطی نمی‌شوند.",
        "ترتیب داخل `CommitStroke` مهم است: ۱) `_painter.Commit` بوم را تغییر می‌دهد ۲) سپس `_surface.CommitStroke` پیکسل‌های «قبل» (سایه) و «بعد» (بوم) را مقایسه می‌کند. اگر ترتیب عکس شود، Undo چیزی برنمی‌گرداند.",
        "نوار ابزار به `WrapPanel` تبدیل شده تا در پنجره‌های باریک سرریز نکند.",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/MainWindow.xaml",
          lang: "xaml",
          note: "تغییر نسبت به درس ۴: Opacity، Flow، «Pressure → flow» و WrapPanel.",
          code: r`
<Window x:Class="PaintApp.Wpf.MainWindow"
        xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:gl="clr-namespace:OpenTK.Wpf;assembly=GLWpfControl"
        Title="PaintApp" Width="1360" Height="820" Background="#202024">
    <DockPanel>
        <Border DockPanel.Dock="Top" Background="#2A2A30" Padding="10,8">
            <WrapPanel Orientation="Horizontal" TextElement.Foreground="White">
                <Button x:Name="UndoButton" Content="Undo (Ctrl+Z)" IsEnabled="False" Padding="10,2" Margin="0,0,6,4" Click="OnUndoClick" />
                <Button x:Name="RedoButton" Content="Redo (Ctrl+Y)" IsEnabled="False" Padding="10,2" Margin="0,0,24,4" Click="OnRedoClick" />
                <RadioButton x:Name="PaintRadio" Content="Brush" IsChecked="True" Margin="0,0,12,4" VerticalAlignment="Center" />
                <RadioButton x:Name="EraseRadio" Content="Eraser" Margin="0,0,24,4" VerticalAlignment="Center" />
                <TextBlock Text="Size" Margin="0,0,8,4" VerticalAlignment="Center" />
                <Slider x:Name="SizeSlider" Minimum="1" Maximum="200" Value="24" Width="110" Margin="0,0,16,4" VerticalAlignment="Center" />
                <TextBlock Text="Hardness" Margin="0,0,8,4" VerticalAlignment="Center" />
                <Slider x:Name="HardnessSlider" Minimum="0" Maximum="1" Value="0.7" Width="90" Margin="0,0,16,4" VerticalAlignment="Center" />
                <TextBlock Text="Opacity" Margin="0,0,8,4" VerticalAlignment="Center" />
                <Slider x:Name="OpacitySlider" Minimum="0" Maximum="1" Value="1" Width="90" Margin="0,0,16,4" VerticalAlignment="Center" />
                <TextBlock Text="Flow" Margin="0,0,8,4" VerticalAlignment="Center" />
                <Slider x:Name="FlowSlider" Minimum="0.02" Maximum="1" Value="1" Width="90" Margin="0,0,24,4" VerticalAlignment="Center" />
                <CheckBox x:Name="PressureCheck" Content="Pressure → size" IsChecked="True" Margin="0,0,12,4" VerticalAlignment="Center" Foreground="White" />
                <CheckBox x:Name="PressureFlowCheck" Content="Pressure → flow" Margin="0,0,12,4" VerticalAlignment="Center" Foreground="White" />
                <TextBlock Text="Min size" Margin="0,0,8,4" VerticalAlignment="Center" />
                <Slider x:Name="MinSizeSlider" Minimum="0" Maximum="1" Value="0.15" Width="80" Margin="0,0,16,4" VerticalAlignment="Center" />
                <TextBlock Text="Gamma" Margin="0,0,8,4" VerticalAlignment="Center" />
                <Slider x:Name="GammaSlider" Minimum="0.3" Maximum="3" Value="1" Width="80" Margin="0,0,0,4" VerticalAlignment="Center" />
            </WrapPanel>
        </Border>

        <gl:GLWpfControl x:Name="GlControl"
                         Render="OnGlRender"
                         SizeChanged="OnGlSizeChanged"
                         MouseDown="OnMouseDown"
                         MouseMove="OnMouseMove"
                         MouseUp="OnMouseUp"
                         LostMouseCapture="OnLostMouseCapture"
                         StylusDown="OnStylusDown"
                         StylusMove="OnStylusMove"
                         StylusUp="OnStylusUp" />
    </DockPanel>
</Window>
`,
        },
        {
          path: "src/PaintApp.Wpf/MainWindow.xaml.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۴: StrokePainter، پیش‌نمایش، commit دومرحله‌ای (بوم سپس تاریخچه).",
          code: r`
using System.Numerics;
using System.Windows;
using System.Windows.Input;
using OpenTK.Wpf;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Threading;
using PaintApp.Rendering;

namespace PaintApp.Wpf;

public partial class MainWindow : Window
{
    private static readonly CanvasSize DocumentSize = new(2048, 1536);

    private readonly ViewTransform _view = new();
    private readonly BrushSettings _brush = new();
    private readonly StrokeInterpolator _stroke = new();
    private readonly PressureSmoother _smoother = new(0.5f);
    private readonly DeferredActions _gpu = new();
    private readonly UndoStack _history = new();

    private BrushSettings _strokeBrush = new();
    private BrushSettings? _previewBrush;            // non-null while a stroke is waiting for its commit
    private PixelRect _strokeDirty;
    private CanvasRenderer? _renderer;
    private StrokePainter? _painter;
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
        _painter ??= new StrokePainter(DocumentSize.Width, DocumentSize.Height);
        _surface ??= new CanvasHistorySurface(_renderer.Canvas);

        if (_fitRequested)
        {
            _view.FitToViewport(new Vector2(width, height), DocumentSize);
            _fitRequested = false;
        }

        _gpu.RunAll();

        StrokePreview? preview = _previewBrush is null ? null : _painter.PreviewFor(_previewBrush);
        _renderer.Draw(GlControl.Framebuffer, width, height, _view, preview);
    }

    private void DrawBatch(DabBatch batch)
    {
        if (_painter is null) return;

        _previewBrush = batch.Brush;
        _painter.DrawDabs(batch);
        foreach (Dab dab in batch.Dabs)
            _strokeDirty = _strokeDirty.Union(dab.Bounds);
    }

    private void CommitStroke(BrushSettings brush)
    {
        if (_painter is null || _renderer is null || _surface is null) return;

        _painter.Commit(_renderer.Canvas, brush, _strokeDirty);                 // 1) canvas changes
        string name = brush.Mode == BrushMode.Erase ? "Erase" : "Brush stroke";
        IHistoryCommand? command = _surface.CommitStroke(name, _strokeDirty);   // 2) history sees before/after

        _strokeDirty = PixelRect.Empty;
        _previewBrush = null;
        if (command is not null) _history.Push(command);
    }

    // ---------- coordinates ----------

    private Vector2 ToCanvas(double dipX, double dipY)
    {
        double scale = GlControl.ActualWidth > 0 ? GlControl.FrameBufferWidth / GlControl.ActualWidth : 1.0;
        return _view.ScreenToCanvas(new Vector2((float)(dipX * scale), (float)(dipY * scale)));
    }

    private void ApplyUiToBrush()
    {
        _brush.Diameter = (float)SizeSlider.Value;
        _brush.Hardness = (float)HardnessSlider.Value;
        _brush.Mode = EraseRadio.IsChecked == true ? BrushMode.Erase : BrushMode.Paint;
        _brush.Opacity = (float)OpacitySlider.Value;
        _brush.Flow = (float)FlowSlider.Value;
        _brush.PressureControlsSize = PressureCheck.IsChecked == true;
        _brush.PressureControlsFlow = PressureFlowCheck.IsChecked == true;
        _brush.MinSizeFraction = (float)MinSizeSlider.Value;
        _brush.PressureCurve = new PressureCurve((float)GammaSlider.Value);
    }

    // ---------- stroke lifecycle (shared by mouse and stylus) ----------

    private void BeginStroke(StrokePoint first)
    {
        ApplyUiToBrush();
        _strokeBrush = _brush.Clone();
        _smoother.Reset();
        EnqueueDabs(dabs => _stroke.Begin(first, _strokeBrush, dabs));
    }

    private void ExtendStroke(IEnumerable<StrokePoint> points)
    {
        if (!_stroke.IsActive) return;
        EnqueueDabs(dabs =>
        {
            foreach (StrokePoint p in points)
                _stroke.Extend(p, _strokeBrush, dabs);
        });
    }

    private void EnqueueDabs(Action<List<Dab>> produce)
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
        BrushSettings brush = _strokeBrush;
        _gpu.Enqueue(() => CommitStroke(brush));
        GlControl.InvalidateVisual();
    }

    // ---------- mouse ----------

    private StrokePoint MousePoint(MouseEventArgs e)
    {
        Point p = e.GetPosition(GlControl);
        return new StrokePoint(ToCanvas(p.X, p.Y), 1f);
    }

    private void OnMouseDown(object sender, MouseButtonEventArgs e)
    {
        if (e.StylusDevice is not null || e.ChangedButton != MouseButton.Left) return;
        GlControl.CaptureMouse();
        BeginStroke(MousePoint(e));
    }

    private void OnMouseMove(object sender, MouseEventArgs e)
    {
        if (e.StylusDevice is not null) return;
        ExtendStroke([MousePoint(e)]);
    }

    private void OnMouseUp(object sender, MouseButtonEventArgs e)
    {
        if (e.StylusDevice is not null || !_stroke.IsActive || e.ChangedButton != MouseButton.Left) return;
        ExtendStroke([MousePoint(e)]);
        EndStroke();
        GlControl.ReleaseMouseCapture();
    }

    private void OnLostMouseCapture(object sender, MouseEventArgs e) => EndStroke();

    // ---------- stylus ----------

    private List<StrokePoint> StylusPoints(StylusEventArgs e)
    {
        StylusPointCollection collected = e.GetStylusPoints(GlControl);
        var result = new List<StrokePoint>(collected.Count);
        foreach (StylusPoint sp in collected)
            result.Add(new StrokePoint(ToCanvas(sp.X, sp.Y), _smoother.Smooth(sp.PressureFactor)));
        return result;
    }

    private void OnStylusDown(object sender, StylusDownEventArgs e)
    {
        List<StrokePoint> points = StylusPoints(e);
        if (points.Count == 0) return;

        GlControl.CaptureStylus();
        BeginStroke(points[0]);
        ExtendStroke(points.Skip(1));
        e.Handled = true;
    }

    private void OnStylusMove(object sender, StylusEventArgs e)
    {
        if (!_stroke.IsActive) return;
        ExtendStroke(StylusPoints(e));
        e.Handled = true;
    }

    private void OnStylusUp(object sender, StylusEventArgs e)
    {
        if (!_stroke.IsActive) return;
        ExtendStroke(StylusPoints(e));
        EndStroke();
        GlControl.ReleaseStylusCapture();
        e.Handled = true;
    }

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
          kind: "unverified",
          title: "اجرا نشده",
          text: "کامپایل و تست‌های Core انجام شده؛ اجرای GPU نه. به‌ویژه آزمایش نشده: scissor روی `Clear` (طبق مشخصات OpenGL اثر دارد ولی من روی سخت‌افزار ندیده‌ام)، و یکسان‌بودن بصری پیش‌نمایش و commit. اگر اختلاف دیدید، ابتدا خروجی `uOverlayMode` را بررسی کنید.",
        },
      ],
    },
  ],
  changes: [
    "جدید: `AlphaMath` (Core)، `StrokePainter` و `StrokePreview` (Rendering)، `FlowOpacityTests`.",
    "تغییر: `Dab` (Flow)، `BrushSettings` (Opacity/Flow/PressureControlsFlow)، `StrokeInterpolator` (Flow)، `BrushRenderer` (چهار float، فقط blend عادی در بافر)، `CanvasRenderer` (پیش‌نمایش در شیدر)، `MainWindow`.",
    "رفتار جدید: بوم هنگام کشیدن تغییر نمی‌کند؛ فقط هنگام رها کردن قلم commit می‌شود.",
    "بدون تغییر: `CanvasHistorySurface`, `UndoStack`, `DeferredActions`, `ViewTransform`.",
  ],
  testing: {
    manual: [
      "Opacity=۰٫۵، Flow=۱: ضربه‌ای که چند بار روی خودش برمی‌گردد باید همه‌جا یک‌دست ۵۰٪ باشد (نه تیره‌تر).",
      "Opacity=۱، Flow=۰٫۱: هرچه روی یک جا بیشتر بکشید پررنگ‌تر شود (ایربراش).",
      "پاک‌کن با Opacity=۰٫۵: فقط نیمی از رنگ پاک شود.",
      "حین کشیدن پیش‌نمایش را ببینید و بعد از رها کردن ظاهر تغییر نکند (پرش رنگ نباشد).",
      "Undo/Redo بعد از ضربه‌ی نیمه‌شفاف: دقیقاً همان ظاهر برگردد.",
    ],
    automated: [
      "FlowOpacityTests (۶): نشان‌دادن مشکل راه‌حل الف، سقف opacity، انباشت flow (۱−۰٫۹¹⁰)، clamp، اثر فشار روی flow، ثبت flow در dab.",
      "تست‌های همه‌ی درس‌های قبل همچنان باید سبز بمانند (تغییرات سازگار عقب‌رو).",
      "تست یکپارچه‌ی GPU: ندارد. پیشنهاد: ساخت یک برنامه‌ی کنسولی با پنجره‌ی مخفی GLFW (OpenTK.Windowing) و مقایسه‌ی پیکسل‌ها با AlphaMath.",
    ],
    commonErrors: [
      {
        error: "ضربه‌ی قبلی شبح‌وار دوباره ظاهر می‌شود",
        cause: "بافر ضربه بعد از commit پاک نشده یا scissor قبل از Clear غیرفعال بوده.",
        fix: "Clear را قبل از `Disable(ScissorTest)` انجام دهید (در کد درست است).",
      },
      {
        error: "Undo چیزی برنمی‌گرداند",
        cause: "ترتیب عوض شده: ابتدا CommitStroke تاریخچه و بعد ترکیب بافر در بوم.",
        fix: "اول `_painter.Commit`، بعد `_surface.CommitStroke`.",
      },
      {
        error: "با Flow خیلی کم (مثلاً ۲٪) ضربه دیده نمی‌شود یا پله‌پله است",
        cause: "بافر RGBA8 است؛ آلفای هر dab در ۸ بیت گرد می‌شود و انباشت ریز از بین می‌رود.",
        fix: "حداقل Flow را محدود کنید (اسلایدر ۰٫۰۲) یا بافر ضربه را RGBA16F بسازید (تمرین ۳).",
      },
      {
        error: "پیش‌نمایش روشن‌تر/تیره‌تر از نتیجه‌ی نهایی است",
        cause: "فرمول شیدر نمایش با commit یکی نیست (مثلاً ضرب opacity دوبار یا فراموش شده).",
        fix: "هر دو را کنار هم بخوانید: paint → `buffer×opacity` روی بوم، erase → `canvas×(1−buffer.a×opacity)`.",
      },
      {
        error: "پاک‌کن با opacity کمتر از ۱ کاملاً پاک می‌کند",
        cause: "در commit برای erase مقدار opacity ضرب نشده یا blend اشتباه است.",
        fix: "برای erase از `(Zero, OneMinusSrcAlpha)` استفاده کنید و آلفا را در `uOpacity` ضرب کنید.",
      },
    ],
    debug: [
      "برای دیدن بافر ضربه: موقتاً بعد از commit آن را پاک نکنید یا quad کوچکی از آن را در گوشه‌ی صفحه نشان دهید.",
      "رنگ‌های premultiplied را با چشم نمی‌شود قضاوت کرد؛ در شیدر موقتاً خروجی را `vec4(vec3(a), 1)` کنید تا فقط آلفا را ببینید.",
      "اگر نتیجه‌ی GPU با AlphaMath نمی‌خواند، ابتدا با flow=۱ و opacity=۱ شروع و یک پارامتر را در هر بار تغییر دهید.",
    ],
  },
  projectManagement: {
    title: "بدهی فنی و تصمیم‌های ثبت‌شده",
    points: [
      "**ثبت بدهی فنی**: محدودیت RGBA8 برای Flow کم را به‌صورت یک Issue با برچسب `tech-debt` ثبت کنید (نه فقط در ذهن). Issue شامل مثال بازتولید و راه‌حل پیشنهادی (RGBA16F) باشد.",
      "**ADR کوتاه**: «چرا بافر ضربه؟» در یک صفحه: مسئله، گزینه‌ها (همین درس)، تصمیم و پیامدها (+۱۲ MiB حافظه، یک پاس اضافه).",
      "**Definition of Done برای تغییرات بصری**: پیوست کردن دو عکس (قبل/بعد) در PR، چون تست خودکار GPU نداریم.",
      "**Feature flag ساده**: اگر مطمئن نبودید، یک کلید در تنظیمات (`UseStrokeBuffer`) بگذارید تا بتوانید به رفتار قبلی برگردید؛ بعد از دو درس حذفش کنید تا مسیر مرده نماند.",
    ],
    example: {
      path: "commands/07-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/5-opacity-flow
git add -A && git commit -m "test: alpha math, opacity cap vs accumulation"
git add -A && git commit -m "feat(core): Opacity/Flow settings; Flow on Dab"
git add -A && git commit -m "feat(rendering): stroke buffer, preview and commit passes"
git add -A && git commit -m "feat(wpf): opacity/flow controls; two-step commit"
git commit --allow-empty -m "docs: ADR-0002 stroke buffer; tech-debt issue for RGBA8 flow banding"
git tag lesson-05
`,
    },
  },
  exercises: [
    {
      q: "با Flow=۰٫۱ و Opacity=۱، ده dab کاملاً هم‌پوشان چه آلفایی می‌سازند؟",
      answer: "۱ − ۰٫۹¹⁰ ≈ ۰٫۶۵۱۳۲. این عدد در تست `Flow_BuildsUpGradually` اجرا و تأیید شده است.",
    },
    {
      q: "چرا `Commit` یک quad تمام‌بوم با scissor می‌کشد و quad به اندازه‌ی dirty rect نمی‌سازد؟ هر روش چه مزیتی دارد؟",
      answer:
        "quad تمام‌بوم + scissor ساده است (هندسه ثابت، یک VBO)، و scissor مانع اجرای fragment shader بیرون از ناحیه می‌شود، پس هزینه‌ی پیکسلی هم‌ارز است؛ هزینه‌ی رأس ناچیز. Quad به اندازه‌ی dirty rect باید هر بار VBO بسازد/به‌روز کند. بعلاوه scissor روی `Clear` هم اثر می‌گذارد؛ با روش quad برای پاک‌کردن بافر دوباره scissor لازم می‌شد.",
    },
    {
      q: "بافر ضربه را RGBA16F کنید تا Flow کم دقیق شود.",
      hint: "سازنده‌ی RenderTarget را یک پارامتر `PixelInternalFormat` بدهید. نوع داده‌ی `TexImage2D` را هم متناسب انتخاب کنید.",
      answer:
        "طرح: یک پارامتر فرمت داخلی (`Rgba16f`) به RenderTarget بدهید و در StrokePainter از آن برای بافر استفاده کنید. نکته‌ی مهم: پاس commit بافر را با sampler می‌خواند و خروجی را به بوم RGBA8 می‌نویسد؛ فقط انباشت بافر دقیق‌تر می‌شود. این پاسخ در پروژه نیست و آزمایش (حتی کامپایل) نشده است؛ پشتیبانی RGBA16F به‌عنوان رنگ‌رندرپذیر در سخت‌افزار هدف را بررسی کنید.",
      answerCode: r`
// RenderTarget ctor: add (PixelInternalFormat format = PixelInternalFormat.Rgba8)
// GL.TexImage2D(..., format, width, height, 0, PixelFormat.Rgba, PixelType.UnsignedByte, IntPtr.Zero);
// StrokePainter: _buffer = new RenderTarget(width, height, PixelInternalFormat.Rgba16f);
`,
    },
  ],
  resources: [
    { title: "OpenGL Wiki — Blending (Khronos) — شامل GL_MIN / GL_MAX", url: "https://www.khronos.org/opengl/wiki/Blending", kind: "official", verified: true },
    { title: "OpenGL Wiki — glBlendFuncSeparate", url: "https://wikis.khronos.org/opengl/GLAPI/glBlendFuncSeparate", kind: "official", verified: true },
    { title: "OpenGL Wiki — Framebuffer Object", url: "https://www.khronos.org/opengl/wiki/Framebuffer_Object", kind: "official", verified: true },
    { title: "OpenTK — Learn OpenTK", url: "https://opentk.net/learn/index.html", kind: "official", verified: true },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "این درس عمدتاً به OpenGL و طراحی وابسته است و قابلیت جدیدی از .NET 10 یا 11 نیاز نداشت.",
};
