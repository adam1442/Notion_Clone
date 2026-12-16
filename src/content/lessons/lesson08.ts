import type { Lesson } from "../types";

const r = String.raw;

export const lesson08: Lesson = {
  id: "08-control-size",
  order: 8,
  title: "منابع کنترل، منحنی پاسخ و Size Dynamics",
  subtitle: "فشار، tilt، چرخش قلم، جهت و fade؛ منحنی پاسخ؛ Size Jitter و Minimum Diameter",
  minutes: 110,
  tags: ["control source", "pressure", "tilt", "rotation", "direction", "fade", "response curve", "jitter", "minimum diameter", "Shape Dynamics"],
  problem: {
    story: [
      "تا اینجا فقط «فشار → اندازه» داشتیم و آن هم سخت‌کد در `BrushSettings`. نقاش‌ها می‌خواهند هر پارامتر را به یک **منبع کنترل** وصل کنند (فشار، کج‌بودن قلم، چرخش بدنه‌ی قلم، جهت حرکت، یا محوشدن در طول ضربه)، پاسخ را با یک **منحنی** شکل بدهند، و روی آن **تصادف** (Jitter) اضافه کنند. حداقل مقدار هم لازم است تا نوک ناپدید نشود (Minimum Diameter).",
      "طبق مستندات توصیفی Photoshop هر Jitter با یک منوی Control همراه است: Off، Fade (با تعداد گام، هر گام یک نوک)، Pen Pressure، Pen Tilt، Stylus Wheel، Rotation، Direction؛ و «Minimum Diameter» درصدی از قطر است که اندازه از آن کوچک‌تر نمی‌شود. فرمول داخلی Photoshop عمومی نیست؛ فرمول این درس «طراحی ما» است.",
      "این درس یک مکانیزم عمومی (`DynamicValue`) می‌سازد که درس‌های بعد (زاویه، roundness، scatter، opacity، رنگ، تکسچر) بی‌تغییر از آن استفاده می‌کنند، و نخستین مصرف‌کننده‌اش را: **اندازه** در گروه Shape Dynamics.",
    ],
    goals: [
      "`ControlSource` با شش منبع: Off، Pressure، Tilt، PenRotation، Direction، Fade (Stylus Wheel/Dial پشتیبانی نمی‌شود).",
      "`ResponseCurve`: منحنی تکه‌خطی قابل‌تست با پریست‌ها و ساخت از نقاط دلخواه.",
      "`DynamicValue`: یک پارامتر پویا = کنترل + منحنی + حداقل + jitter؛ قابل‌استفاده‌ی مجدد.",
      "`ShapeDynamics` (نسخه‌ی ۱: فقط Size) با Order=۲۰۰.",
      "خواندن tilt و twist از `StylusPoint` (بدون سیم‌کشی در MainWindow؛ آزمایش نشده).",
      "UI: ویرایشگر `DynamicValue` و پنل Shape Dynamics.",
    ],
  },
  prerequisites: ["درس ۶ (خط‌لوله و تصادفی seedدار)", "درس ۷ (TipShape و ابزار تصویر)", "درس ۴ (فشار و منحنی gamma)"],
  solutions: [
    {
      name: "راه‌حل الف: برای هر پارامتر فیلدهای جدا (SizeControl، SizeJitter، SizeMin، …)",
      description: "هر پارامتر پویا چهار-پنج property روی کلاس خودش داشته باشد و منطق در هر کلاس تکرار شود.",
      pros: ["ساده برای یک پارامتر", "بدون کلاس کمکی"],
      cons: ["با ~۱۵ پارامتر پویا، منطق منحنی/کنترل ۱۵ بار کپی می‌شود", "باگ فرمول باید ۱۵ جا اصلاح شود", "UI و پریست هم ۱۵ بار تکرار"],
    },
    {
      name: "راه‌حل ب: یک شیء DynamicValue قابل‌ترکیب + منبع کنترل شمارشی + منحنی تکه‌خطی",
      description:
        "فرمول یکتا: `f = Min + (1 − Min) · منحنی(منبع) · (1 − Jitter · u)` با `u` تصادفی کانال‌دار. هر پارامتر یک (یا چند) `DynamicValue` دارد و `f` را در مقدار پایه ضرب یا به آن اضافه می‌کند.",
      pros: ["یک فرمول و یک مجموعه تست برای همه", "UI یک‌بار نوشته می‌شود (`DynamicValueEditor`)", "بازه‌ی خروجی تضمین‌شده [Min, 1]"],
      cons: ["مقدار دوقطبی (مثل زاویه ±) به نگاشت جدا نیاز دارد (درس ۹)", "یک شیء اضافه و `Clone` عمیق لازم است"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: گراف داده‌ی عمومی (گره‌ها و اتصال منبع به هر خروجی)",
      description: "هر منبع یک گره و هر پارامتر یک ورودی باشد؛ کاربر آزادانه سیم‌کشی کند (مثل نرم‌افزارهای مدولار).",
      pros: ["بیشترین انعطاف"],
      cons: ["UI و تست بسیار سنگین‌تر", "برای نیاز فعلی (یک منبع برای هر پارامتر، مثل Photoshop) زیاد است"],
    },
  ],
  decision:
    "راه‌حل ب. همان مدل ذهنی کاربران Photoshop (یک Control برای هر Jitter) را با کمترین پیچیدگی می‌دهد. اگر روزی چند منبع هم‌زمان خواستیم، `DynamicValue` را می‌شود به فهرست منبع‌ها تعمیم داد بدون دست‌زدن به مرحله‌ها. گراف (ج) را رد کردیم چون هزینه‌اش با ارزش فعلی نمی‌خواند.",
  design: {
    text: [
      "**فرمول (طراحی ما)**: ورودی خام منبع `s ∈ [0,1]`؛ منحنی پاسخ `c = C(s)`؛ تصادف `u ∈ [0,1)` از `DabRandom` با کانال اختصاصی پارامتر؛ نتیجه `f = Min + (1 − Min) · c · (1 − J·u)` که `Min` و `J` در [0,1] هستند. پس **f همیشه در [Min, 1]** است: jitter و کنترل فقط بخش «بالای حداقل» را کم می‌کنند و هرگز زیر Min نمی‌روند. وقتی Control=Off، `c = 1` (منحنی نادیده گرفته می‌شود). وقتی `J = 0` هیچ عدد تصادفی‌ای مصرف نمی‌شود (و چون تصادفی بدون حالت است، این هم چیزی را جابه‌جا نمی‌کند).",
      "**منبع‌ها و بازه‌ها**: Pressure = فشار خام ∈[0,1]؛ Tilt = بزرگی کج‌شدن ∈[0,1] (۰ = عمود)؛ PenRotation = `(چرخش mod 2π)/2π`؛ Direction = `(جهت حرکت mod 2π)/2π` (برای زاویه معنی‌دار است: `زاویه = c × 360°`)؛ Fade = `۱ − min(Index / گام‌ها, 1)` یعنی از ۱ در dab اول تا ۰ در dab شماره‌ی «گام‌ها». هر گام یک dab است (`Index`، نه پیکسل).",
      "**منحنی پاسخ**: تکه‌خطی از نقاط `(x,y)` با x صعودی از ۰ تا ۱. پریست‌ها: Linear، EaseIn (`x²`)، EaseOut (`1−(1−x)²`)، SCurve (`smoothstep`) که از ۱۶ قطعه نمونه می‌شوند؛ خطای تقریب برای `x²` حداکثر ۰٫۰۰۱ است. برای سازگاری با درس ۴: `Gamma(g)` همان `x^g` است.",
      "**ترتیب و اثر متقابل**: `ShapeDynamics` با Order=۲۰۰ بعد از `TipShape` (۱۰۰) اجرا می‌شود و قطر را **ضرب** می‌کند: `قطر نهایی = قطر پایه (شامل فشار قدیمی درس ۴) × f`. اگر هم «Pressure → size» نوار ابزار و هم Control=Pressure روشن باشند، فشار دو بار اعمال می‌شود (اثر مربعی)؛ در UI هشدار بدهید یا یکی را خاموش کنید. Spacing از قطر **نهایی** نسخه‌ی ۰ می‌آید (درس ۶)، پس dabهای کوچک‌تر نزدیک‌تر می‌شوند.",
      "**دو پیاده‌سازی (CPU/GPU)**: (۱) CPU (انتخاب): `DynamicValue.Evaluate` در حلقه‌ی ساخت dab. مزایا: قطر نهایی برای spacing لازم است، تست‌پذیر، Undo همان dabها را بازپخش می‌کند. هزینه: چند ده عمل ممیز شناور به‌ازای هر dab (ناچیز). (۲) GPU: ارسال مقادیر خام (فشار، index، seed) در instance و محاسبه‌ی `f` در vertex shader. مزایا: کمتر آپلود. معایب: قطر نهایی به CPU برنمی‌گردد پس spacing نادرست می‌شود، و تست‌پذیری پایین می‌آید. تصمیم: فقط CPU؛ فایل `commands/08-dynamic.glsl` فقط نمایش معادل GLSL است (استفاده نمی‌شود).",
      "**کارایی**: `Evaluate` بدون تخصیص حافظه است؛ منحنی با جست‌وجوی خطی روی ≤۱۷ نقطه (می‌شود باینری کرد). سنجش واقعی انجام نشد.",
    ],
    diagram: r`
 DabContext ──► ControlSources.Read(source)  ──► s ∈ [0,1]
 (pressure, tilt, rotation,                         │
  direction, index)                                 ▼
                                          ResponseCurve  C(s) = c
                                                    │
 DabRandom.Value(index, copy, channel) ──► u        ▼
                                          f = Min + (1 − Min) · c · (1 − J·u)      f ∈ [Min, 1]
                                                    │
                                                    ▼
                         ShapeDynamics (Order 200):  dab.Diameter *= f
`,
    diagramCaption: "یک فرمول مشترک برای همه‌ی پارامترهای پویا",
  },
  steps: [
    {
      title: "گام ۱ — ControlSource و ResponseCurve (تست‌اول)",
      body: [
        "تست‌ها قرارداد را قفل می‌کنند: نقاط معتبر، مقدار در نقاط انتهایی، نمونه‌برداری، خطای تقریب پریست‌ها و هم‌خوانی `Gamma` با `PressureCurve` درس ۴.",
        "`ResponseCurve` تغییرناپذیر است (آرایه‌ی نقاط کپی می‌شود)، پس چند `DynamicValue` و Cloneها می‌توانند آن را به‌اشتراک بگذارند.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Dynamics/ControlSource.cs",
          lang: "csharp",
          code: r`
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

public enum ControlSource
{
    Off,
    Pressure,
    Tilt,
    PenRotation,
    Direction,
    Fade,
}

public static class ControlSources
{
    /// <summary>Raw control value in [0, 1]. Off returns 1 (full effect, no control).</summary>
    public static float Read(ControlSource source, in DabContext context, int fadeSteps) => source switch
    {
        ControlSource.Pressure => Math.Clamp(context.Point.Pressure, 0f, 1f),
        ControlSource.Tilt => Math.Clamp(context.Point.Tilt, 0f, 1f),
        ControlSource.PenRotation => Wrap01(context.Point.Rotation / MathF.Tau),
        ControlSource.Direction => Wrap01(context.Direction / MathF.Tau),
        ControlSource.Fade => 1f - Math.Clamp(context.Index / (float)Math.Max(1, fadeSteps), 0f, 1f),
        _ => 1f,
    };

    /// <summary>Fractional part in [0, 1), also for negative inputs (-0.25 -> 0.75).</summary>
    public static float Wrap01(float x) => x - MathF.Floor(x);
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Dynamics/ResponseCurve.cs",
          lang: "csharp",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Brushes.Dynamics;

public enum CurvePreset
{
    Linear,
    EaseIn,
    EaseOut,
    SCurve,
}

/// <summary>Piecewise-linear map [0,1] -> [0,1] through sorted points (x strictly increasing, first x = 0, last x = 1). Immutable.</summary>
public sealed class ResponseCurve
{
    private readonly Vector2[] _points;

    private ResponseCurve(Vector2[] points) => _points = points;

    public static ResponseCurve Linear { get; } = new([new Vector2(0f, 0f), new Vector2(1f, 1f)]);

    public IReadOnlyList<Vector2> Points => _points;

    public static ResponseCurve FromPoints(IEnumerable<Vector2> points)
    {
        Vector2[] list = points.ToArray();
        if (list.Length < 2) throw new ArgumentException("At least two points are required.", nameof(points));
        if (list[0].X != 0f || list[^1].X != 1f) throw new ArgumentException("The curve must start at x = 0 and end at x = 1.", nameof(points));

        for (int i = 0; i < list.Length; i++)
        {
            if (list[i].Y < 0f || list[i].Y > 1f) throw new ArgumentException("y must be within 0..1.", nameof(points));
            if (i > 0 && list[i].X <= list[i - 1].X) throw new ArgumentException("x must be strictly increasing.", nameof(points));
        }
        return new ResponseCurve(list);
    }

    public static ResponseCurve Sampled(Func<float, float> f, int segments = 16)
    {
        var points = new Vector2[segments + 1];
        for (int i = 0; i <= segments; i++)
        {
            float x = i / (float)segments;
            points[i] = new Vector2(x, Math.Clamp(f(x), 0f, 1f));
        }
        return new ResponseCurve(points);
    }

    /// <summary>y = x^g (same family as PressureCurve of lesson 4; g is clamped to 0.1..4). Near x = 0 with g &lt; 1 the 16-segment approximation is coarse.</summary>
    public static ResponseCurve Gamma(float g) => Sampled(x => MathF.Pow(x, Math.Clamp(g, 0.1f, 4f)));

    public static ResponseCurve Preset(CurvePreset preset) => preset switch
    {
        CurvePreset.EaseIn => Sampled(x => x * x),
        CurvePreset.EaseOut => Sampled(x => 1f - (1f - x) * (1f - x)),
        CurvePreset.SCurve => Sampled(x => x * x * (3f - 2f * x)),
        _ => Linear,
    };

    public float Evaluate(float x)
    {
        x = Math.Clamp(x, 0f, 1f);
        for (int i = 1; i < _points.Length; i++)
        {
            if (x <= _points[i].X)
            {
                Vector2 a = _points[i - 1];
                Vector2 b = _points[i];
                return float.Lerp(a.Y, b.Y, (x - a.X) / (b.X - a.X));
            }
        }
        return _points[^1].Y;
    }
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/ResponseCurveTests.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class ResponseCurveTests
{
    [Fact]
    public void Linear_IsTheIdentity()
    {
        foreach (float x in new[] { 0f, 0.25f, 0.5f, 1f }) Assert.Equal(x, ResponseCurve.Linear.Evaluate(x), 1e-6f);
    }

    [Fact]
    public void Evaluate_ClampsItsInput_AndInterpolatesBetweenPoints()
    {
        var curve = ResponseCurve.FromPoints([new Vector2(0, 0), new Vector2(0.5f, 1f), new Vector2(1, 0.5f)]);
        Assert.Equal(0f, curve.Evaluate(-3f), 1e-6f);
        Assert.Equal(0.5f, curve.Evaluate(0.25f), 1e-6f);
        Assert.Equal(1f, curve.Evaluate(0.5f), 1e-6f);
        Assert.Equal(0.75f, curve.Evaluate(0.75f), 1e-6f);
        Assert.Equal(0.5f, curve.Evaluate(9f), 1e-6f);
    }

    [Fact]
    public void FromPoints_RejectsInvalidInput()
    {
        Assert.Throws<ArgumentException>(() => ResponseCurve.FromPoints([new Vector2(0, 0)]));
        Assert.Throws<ArgumentException>(() => ResponseCurve.FromPoints([new Vector2(0.1f, 0), new Vector2(1, 1)]));
        Assert.Throws<ArgumentException>(() => ResponseCurve.FromPoints([new Vector2(0, 0), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.6f), new Vector2(1, 1)]));
        Assert.Throws<ArgumentException>(() => ResponseCurve.FromPoints([new Vector2(0, 0), new Vector2(1, 1.5f)]));
    }

    [Fact]
    public void Presets_HaveTheExpectedShape()
    {
        Assert.Equal(0.25f, ResponseCurve.Preset(CurvePreset.EaseIn).Evaluate(0.5f), 1e-4f);
        Assert.Equal(0.75f, ResponseCurve.Preset(CurvePreset.EaseOut).Evaluate(0.5f), 1e-4f);
        Assert.Equal(0.5f, ResponseCurve.Preset(CurvePreset.SCurve).Evaluate(0.5f), 1e-4f);
        Assert.True(MathF.Abs(0.53f * 0.53f - ResponseCurve.Preset(CurvePreset.EaseIn).Evaluate(0.53f)) < 0.0011f); // approximation error bound
    }

    [Theory]
    [InlineData(1f)]
    [InlineData(2f)]
    [InlineData(3f)]
    public void Gamma_MatchesTheLesson4PressureCurve(float gamma)
    {
        var old = new PressureCurve(gamma);
        ResponseCurve curve = ResponseCurve.Gamma(gamma);
        for (float p = 0f; p <= 1f; p += 0.05f)
            Assert.Equal(old.Apply(p), curve.Evaluate(p), 0.004f);
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۲ — DynamicValue و ShapeDynamics (Size)",
      body: [
        "`DynamicValue` فرمول مشترک را پیاده می‌کند. تست‌ها حدود را اثبات می‌کنند: `f ∈ [Min, 1]`، میانگین jitter≈ `1 − J/2` برای `Min=0`، تکرارپذیری با seed و **ناپایداری صفر** وقتی `J=0`.",
        "`ShapeDynamics` نسخه‌ی ۱ فقط `Size` دارد؛ در درس ۹ همین فایل کامل بازنویسی می‌شود (زاویه، roundness، flip). چون `DynamicValue` تغییرپذیر است، `Clone` را override می‌کنیم تا ضربه‌ی در حال رسم با تغییر اسلایدر عوض نشود (قاعده‌ی درس ۶).",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Dynamics/DynamicValue.cs",
          lang: "csharp",
          note: "هسته‌ی مشترک همه‌ی پارامترهای پویا.",
          code: r`
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>
/// One dynamic parameter: control source + response curve + minimum + jitter.
/// f = Min + (1 - Min) * curve(source) * (1 - Jitter * u), always within [Min, 1]. Our design, not Photoshop's internal formula.
/// Mutable (bound to the UI): owners must clone it in their own Clone().
/// </summary>
public sealed class DynamicValue
{
    public ControlSource Control { get; set; } = ControlSource.Off;

    /// <summary>Randomness, 0..1.</summary>
    public float Jitter
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    }

    /// <summary>Lower bound of the result, 0..1 (e.g. Minimum Diameter).</summary>
    public float Minimum
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    }

    /// <summary>For Control = Fade: number of dabs until the control reaches 0 (1..9999).</summary>
    public int FadeSteps
    {
        get;
        set => field = Math.Clamp(value, 1, 9999);
    } = 25;

    /// <summary>UI-friendly way to pick <see cref="Curve"/>. Setting <see cref="Curve"/> directly leaves this value stale.</summary>
    public CurvePreset CurvePreset
    {
        get;
        set
        {
            field = value;
            Curve = ResponseCurve.Preset(value);
        }
    }

    public ResponseCurve Curve { get; set; } = ResponseCurve.Linear;

    /// <summary>The multiplier f for this dab. <paramref name="channel"/> comes from <see cref="RandomChannel.Of"/>.</summary>
    public float Evaluate(in DabContext context, int channel)
    {
        float c = Control == ControlSource.Off
            ? 1f
            : Curve.Evaluate(ControlSources.Read(Control, in context, FadeSteps));
        float u = Jitter > 0f ? context.Rand(channel) : 0f; // J = 0 draws nothing (and nothing else shifts: the RNG is stateless)
        return Minimum + (1f - Minimum) * c * (1f - Jitter * u);
    }

    /// <summary>Shallow copy is enough: <see cref="ResponseCurve"/> is immutable.</summary>
    public DynamicValue Clone() => (DynamicValue)MemberwiseClone();
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Dynamics/ShapeDynamics.cs",
          lang: "csharp",
          note: "نسخه‌ی ۱: فقط Size. درس ۹ کامل‌ترش می‌کند.",
          code: r`
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>Shape Dynamics, Order 200: runs after the tip. Version 1 of lesson 8 has Size only.</summary>
public sealed class ShapeDynamics : BrushParameter<ShapeDynamics>
{
    private static readonly int SizeChannel = RandomChannel.Of("shape.size");

    public override int Order => 200;

    /// <summary>Size multiplier. <see cref="DynamicValue.Minimum"/> is the "Minimum Diameter" (fraction of the base diameter).</summary>
    public DynamicValue Size { get; private set; } = new();

    public override ShapeDynamics Clone()
    {
        ShapeDynamics copy = base.Clone();
        copy.Size = Size.Clone();
        return copy;
    }

    public override void Apply(ref DabDraft dab, in DabContext context) =>
        dab.Diameter *= Size.Evaluate(in context, SizeChannel);
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/DynamicValueTests.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class DynamicValueTests
{
    private static readonly int Channel = RandomChannel.Of("test.dynamic");

    private static DabContext Ctx(float pressure = 1f, float tilt = 0f, float rotation = 0f, float direction = 0f, long index = 0, ulong seed = 1) =>
        new(new StrokePoint(Vector2.Zero, pressure, tilt, rotation), direction, 0f, index, new DabRandom(seed));

    private static float Eval(DynamicValue v, DabContext c) => v.Evaluate(in c, Channel);

    [Fact]
    public void Off_WithoutJitter_IsFullEffect() => Assert.Equal(1f, Eval(new DynamicValue(), Ctx(pressure: 0.1f)), 1e-6f);

    [Fact]
    public void Pressure_MapsBetweenMinimumAndOne()
    {
        var v = new DynamicValue { Control = ControlSource.Pressure, Minimum = 0.2f };
        Assert.Equal(0.2f, Eval(v, Ctx(pressure: 0f)), 1e-6f);
        Assert.Equal(0.6f, Eval(v, Ctx(pressure: 0.5f)), 1e-6f);
        Assert.Equal(1f, Eval(v, Ctx(pressure: 1f)), 1e-6f);
    }

    [Fact]
    public void Curve_ShapesTheControl()
    {
        var v = new DynamicValue { Control = ControlSource.Pressure, Minimum = 0.2f, CurvePreset = CurvePreset.EaseIn };
        Assert.Equal(0.2f + 0.8f * 0.25f, Eval(v, Ctx(pressure: 0.5f)), 1e-4f);
    }

    [Fact]
    public void Fade_GoesFromOneToMinimumOverTheGivenNumberOfDabs()
    {
        var v = new DynamicValue { Control = ControlSource.Fade, FadeSteps = 10, Minimum = 0.1f };
        Assert.Equal(1f, Eval(v, Ctx(index: 0)), 1e-6f);
        Assert.Equal(0.55f, Eval(v, Ctx(index: 5)), 1e-5f);
        Assert.Equal(0.1f, Eval(v, Ctx(index: 10)), 1e-6f);
        Assert.Equal(0.1f, Eval(v, Ctx(index: 500)), 1e-6f);
    }

    [Fact]
    public void Tilt_Direction_AndRotation_AreNormalizedToUnitRange()
    {
        Assert.Equal(0.3f, Eval(new DynamicValue { Control = ControlSource.Tilt }, Ctx(tilt: 0.3f)), 1e-6f);
        Assert.Equal(0.5f, Eval(new DynamicValue { Control = ControlSource.Direction }, Ctx(direction: MathF.PI)), 1e-5f);
        Assert.Equal(0.75f, Eval(new DynamicValue { Control = ControlSource.PenRotation }, Ctx(rotation: -MathF.PI / 2f)), 1e-5f);
    }

    [Fact]
    public void Jitter_StaysWithinBounds_AndNeverGoesBelowMinimum()
    {
        var v = new DynamicValue { Jitter = 0.5f, Minimum = 0.3f };
        for (int i = 0; i < 2000; i++)
        {
            float f = Eval(v, Ctx(index: i));
            Assert.InRange(f, 0.3f + 0.7f * 0.5f - 1e-5f, 1f); // [Min + (1-Min)(1-J), 1]
        }
    }

    [Fact]
    public void FullJitter_HasMeanOneHalf_AndIsRepeatable()
    {
        var v = new DynamicValue { Jitter = 1f };
        double sum = 0;
        for (int i = 0; i < 20000; i++) sum += Eval(v, Ctx(index: i, seed: 5));
        Assert.InRange(sum / 20000, 0.49, 0.51);
        Assert.Equal(Eval(v, Ctx(index: 77, seed: 5)), Eval(v, Ctx(index: 77, seed: 5)));
        Assert.NotEqual(Eval(v, Ctx(index: 77, seed: 5)), Eval(v, Ctx(index: 77, seed: 6)));
    }

    [Fact]
    public void Properties_AreClamped()
    {
        var v = new DynamicValue { Jitter = 4f, Minimum = -1f, FadeSteps = 0 };
        Assert.Equal(1f, v.Jitter);
        Assert.Equal(0f, v.Minimum);
        Assert.Equal(1, v.FadeSteps);
    }

    [Fact]
    public void ShapeDynamics_ScalesTheDiameter_AndSpacingFollows()
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f, PressureControlsSize = false };
        ShapeDynamics sd = brush.Get<ShapeDynamics>();
        sd.Enabled = true;
        sd.Size.Control = ControlSource.Fade;
        sd.Size.FadeSteps = 4;
        sd.Size.Minimum = 0.25f;

        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(Vector2.Zero, brush, dabs, 1);
        stroke.Extend(new Vector2(60, 0), brush, dabs);

        Assert.Equal(20f, dabs[0].Diameter, 1e-4f);                 // index 0: f = 1
        Assert.Equal(16.25f, dabs[1].Diameter, 1e-4f);              // index 1: c = 0.75, f = 0.25 + 0.75 * 0.75 = 0.8125
    }

    [Fact]
    public void ShapeDynamics_Clone_DoesNotShareTheDynamicValue()
    {
        var a = new ShapeDynamics();
        ShapeDynamics b = a.Clone();
        b.Size.Jitter = 0.9f;
        Assert.Equal(0f, a.Size.Jitter);
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۳ — خواندن tilt/twist از قلم و UI (ویرایشگر DynamicValue)",
      body: [
        "`StylusPointReader` مقدار tilt را با دامنه‌ای که خود دستگاه اعلام می‌کند نرمال می‌کند (نه فرض ثابت درجه). Twist نیز با `Minimum/Maximum` به رادیان تبدیل می‌شود. **این کد آزمایش نشده است** (دستگاه و ویندوز نداشتم) و در `MainWindow.xaml.cs` سیم‌کشی نشده؛ یک خط تغییر دستی لازم است (فایل نمایشی پایین).",
        "نکته‌ی مهم: روی ماوس، `StylusDevice` تهی است و tilt=۰، rotation=۰؛ پس هر کنترل Tilt/Rotation در ماوس ثابت می‌ماند. UI باید در آینده هشدار بدهد (مثل آیکن هشدار Photoshop برای کنترل‌های بدون سخت‌افزار).",
        "`DynamicValueEditor` یک UserControl با `DataContext = DynamicValue` است و در هر پنل (اندازه، زاویه، …) بازاستفاده می‌شود.",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/StylusPointReader.cs",
          lang: "csharp",
          note: "آزمایش نشده روی دستگاه واقعی. مقادیر را بر اساس بازه‌ی اعلامی دستگاه نرمال می‌کند.",
          code: r`
using System.Windows.Input;

namespace PaintApp.Wpf;

public static class StylusPointReader
{
    /// <summary>Tilt magnitude in 0..1 (0 = perpendicular) and barrel rotation in radians; both 0 if the device does not report them.</summary>
    public static (float Tilt, float Rotation) ReadTiltAndRotation(StylusPoint point)
    {
        float tilt = 0f;
        if (point.HasProperty(StylusPointProperties.XTiltOrientation) && point.HasProperty(StylusPointProperties.YTiltOrientation))
        {
            float x = NormalizeSigned(point, StylusPointProperties.XTiltOrientation);
            float y = NormalizeSigned(point, StylusPointProperties.YTiltOrientation);
            tilt = Math.Clamp(MathF.Sqrt(x * x + y * y), 0f, 1f);
        }

        float rotation = 0f;
        if (point.HasProperty(StylusPointProperties.TwistOrientation))
        {
            StylusPointPropertyInfo info = point.Description.GetPropertyInfo(StylusPointProperties.TwistOrientation);
            float range = info.Maximum - info.Minimum;
            if (range > 0f)
                rotation = (point.GetPropertyValue(StylusPointProperties.TwistOrientation) - info.Minimum) / range * MathF.Tau;
        }
        return (tilt, rotation);
    }

    /// <summary>Value divided by the largest absolute value the device can report, so -1..1.</summary>
    private static float NormalizeSigned(StylusPoint point, StylusPointProperty property)
    {
        StylusPointPropertyInfo info = point.Description.GetPropertyInfo(property);
        int extent = Math.Max(Math.Abs(info.Minimum), Math.Abs(info.Maximum));
        return extent == 0 ? 0f : point.GetPropertyValue(property) / (float)extent;
    }
}
`,
        },
        {
          path: "commands/08-mainwindow-wiring.txt",
          lang: "text",
          snippetOnly: true,
          note: "ویرایش دستی (در پروژه نیست): در MainWindow.xaml.cs، جایی که StrokePoint از StylusPoint ساخته می‌شود.",
          code: r`
// before (lesson 4/5):   new StrokePoint(position, smoothedPressure)
// after  (lesson 8):
var (tilt, rotation) = StylusPointReader.ReadTiltAndRotation(sp);
var point = new StrokePoint(position, smoothedPressure, tilt, rotation);
`,
        },
        {
          path: "src/PaintApp.Wpf/Controls/DynamicValueEditor.xaml",
          lang: "xaml",
          code: r`
<UserControl x:Class="PaintApp.Wpf.Controls.DynamicValueEditor"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             xmlns:c="clr-namespace:PaintApp.Wpf.Controls"
             x:Name="Root">
    <StackPanel Margin="0,4,0,8">
        <TextBlock Text="{Binding Header, ElementName=Root}" Foreground="White" FontWeight="SemiBold" Margin="0,0,0,2" />
        <c:ParamSlider Label="Jitter" Minimum="0" Maximum="1" Value="{Binding Jitter, Mode=TwoWay}" />
        <Grid Margin="0,2">
            <Grid.ColumnDefinitions>
                <ColumnDefinition Width="112" />
                <ColumnDefinition Width="*" />
            </Grid.ColumnDefinitions>
            <TextBlock Text="Control" Foreground="#DDDDDD" VerticalAlignment="Center" />
            <ComboBox x:Name="SourceBox" Grid.Column="1" SelectedItem="{Binding Control, Mode=TwoWay}" />
        </Grid>
        <c:ParamSlider Label="Fade steps" Minimum="1" Maximum="500" Value="{Binding FadeSteps, Mode=TwoWay}" />
        <Grid Margin="0,2">
            <Grid.ColumnDefinitions>
                <ColumnDefinition Width="112" />
                <ColumnDefinition Width="*" />
            </Grid.ColumnDefinitions>
            <TextBlock Text="Curve" Foreground="#DDDDDD" VerticalAlignment="Center" />
            <ComboBox x:Name="CurveBox" Grid.Column="1" SelectedItem="{Binding CurvePreset, Mode=TwoWay}" />
        </Grid>
        <c:ParamSlider Label="{Binding MinimumLabel, ElementName=Root}" Minimum="0" Maximum="1" Value="{Binding Minimum, Mode=TwoWay}" />
    </StackPanel>
</UserControl>
`,
        },
        {
          path: "src/PaintApp.Wpf/Controls/DynamicValueEditor.xaml.cs",
          lang: "csharp",
          code: r`
using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Controls;

/// <summary>DataContext = a DynamicValue. Header and MinimumLabel are plain text properties (e.g. "Size Jitter" / "Minimum Diameter").</summary>
public partial class DynamicValueEditor : UserControl
{
    public static readonly DependencyProperty HeaderProperty =
        DependencyProperty.Register(nameof(Header), typeof(string), typeof(DynamicValueEditor), new PropertyMetadata(""));

    public static readonly DependencyProperty MinimumLabelProperty =
        DependencyProperty.Register(nameof(MinimumLabel), typeof(string), typeof(DynamicValueEditor), new PropertyMetadata("Minimum"));

    public DynamicValueEditor()
    {
        InitializeComponent();
        SourceBox.ItemsSource = Enum.GetValues<ControlSource>();
        CurveBox.ItemsSource = Enum.GetValues<CurvePreset>();
    }

    public string Header { get => (string)GetValue(HeaderProperty); set => SetValue(HeaderProperty, value); }

    public string MinimumLabel { get => (string)GetValue(MinimumLabelProperty); set => SetValue(MinimumLabelProperty, value); }
}
`,
        },
        {
          path: "src/PaintApp.Wpf/Panels/ShapeDynamicsPanel.xaml",
          lang: "xaml",
          code: r`
<UserControl x:Class="PaintApp.Wpf.Panels.ShapeDynamicsPanel"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             xmlns:c="clr-namespace:PaintApp.Wpf.Controls">
    <Border Background="#2A2A30" Padding="10" Margin="6" CornerRadius="6">
        <StackPanel>
            <CheckBox Content="Shape Dynamics" IsChecked="{Binding Enabled}" Foreground="White" FontWeight="Bold" Margin="0,0,0,6" />
            <c:DynamicValueEditor DataContext="{Binding Size}" Header="Size Jitter / Control" MinimumLabel="Min diameter" />
        </StackPanel>
    </Border>
</UserControl>
`,
        },
        {
          path: "src/PaintApp.Wpf/Panels/ShapeDynamicsPanel.xaml.cs",
          lang: "csharp",
          code: r`
using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Panels;

public partial class ShapeDynamicsPanel : UserControl
{
    public ShapeDynamicsPanel()
    {
        InitializeComponent();
        ParameterPanel.Bind<ShapeDynamics>(this);
    }
}
`,
        },
        {
          path: "src/PaintApp.Wpf/Panels/BrushPanels.xaml",
          lang: "xaml",
          note: "تغییر: یک خط برای پنل جدید.",
          code: r`
<UserControl x:Class="PaintApp.Wpf.Panels.BrushPanels"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             xmlns:p="clr-namespace:PaintApp.Wpf.Panels">
    <StackPanel>
        <p:TipShapePanel />
        <p:ShapeDynamicsPanel />
    </StackPanel>
</UserControl>
`,
        },
      ],
    },
    {
      title: "گام ۴ — تصویر قبل/بعد (فشار، fade، jitter) و معادل GLSL",
      body: [
        "ابزار تصویر یک ورودی اختیاری گرفت: تابع فشار نسبت به طول مسیر (`Pressure`)، تا بتوانیم اثر کنترل Pressure را بدون قلم واقعی نشان دهیم. `Program.cs` کامل بازنویسی شده است (تغییر فقط در `Figure` و `Render`).",
        "برای نمونه‌ی فشار، `PressureControlsSize=false` گذاشته‌ایم تا اثر دوبار اعمال نشود (هشدار بخش طراحی).",
        "فایل GLSL فقط برای مقایسه است: معادل تابع `Evaluate` بدون منحنی تکه‌خطی (به‌جای آن `pow`). استفاده نمی‌شود.",
      ],
      files: [
        {
          path: "tools/PaintApp.Preview/Program.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۷: Figure.Pressure اختیاری؛ Render از StrokePoint استفاده می‌کند.",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Preview;

/// <summary>One before/after picture: the same stroke path drawn with two brushes (CPU reference renderer).
/// Pressure maps the position along the path (0..1) to a pen pressure; null means a mouse (pressure 1).</summary>
public sealed record Figure(string Name, BrushSettings Before, BrushSettings After, Vector2[] Path, ulong Seed = 1, Func<float, float>? Pressure = null);

internal static class Program
{
    private const int PanelWidth = 360;
    private const int PanelHeight = 110;
    private const int Gap = 8;

    private static int Main(string[] args)
    {
        string outDir = args.Length > 0 ? args[0] : "figures";
        Directory.CreateDirectory(outDir);

        int count = 0;
        IEnumerable<Type> sets = typeof(Program).Assembly.GetTypes()
            .Where(t => t.Name.StartsWith("Figures", StringComparison.Ordinal))
            .OrderBy(t => t.Name, StringComparer.Ordinal);

        foreach (Type set in sets)
        {
            if (set.GetProperty("All")?.GetValue(null) is not IEnumerable<Figure> figures) continue;
            foreach (Figure figure in figures)
            {
                Save(Path.Combine(outDir, figure.Name + ".png"), figure);
                count++;
            }
        }

        Console.WriteLine($"{count} figures written to {Path.GetFullPath(outDir)}");
        return count == 0 ? 1 : 0;
    }

    private static void Save(string file, Figure figure)
    {
        int width = PanelWidth * 2 + Gap;
        var rgba = new byte[width * PanelHeight * 4];
        for (int i = 0; i < rgba.Length; i += 4)
        {
            rgba[i] = rgba[i + 1] = rgba[i + 2] = 190; // gap color
            rgba[i + 3] = 255;
        }

        Blit(rgba, width, Render(figure.Before, figure), 0);
        Blit(rgba, width, Render(figure.After, figure), PanelWidth + Gap);
        PngWriter.Write(file, width, PanelHeight, rgba);
    }

    private static byte[] Render(BrushSettings brush, Figure figure)
    {
        Vector2[] path = figure.Path;
        StrokePoint At(int i) => new(path[i], figure.Pressure?.Invoke(i / (float)Math.Max(1, path.Length - 1)) ?? 1f);

        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(At(0), brush, dabs, figure.Seed);
        for (int i = 1; i < path.Length; i++) stroke.Extend(At(i), brush, dabs);
        stroke.End();

        var raster = new CpuStrokeRaster(PanelWidth, PanelHeight);
        raster.Draw(brush, dabs);
        return raster.ToRgba(Vector3.One, new Vector3(brush.Color.X, brush.Color.Y, brush.Color.Z));
    }

    private static void Blit(byte[] target, int targetWidth, byte[] panel, int offsetX)
    {
        for (int y = 0; y < PanelHeight; y++)
            Buffer.BlockCopy(panel, y * PanelWidth * 4, target, (y * targetWidth + offsetX) * 4, PanelWidth * 4);
    }
}

/// <summary>Stroke paths shared by the figures.</summary>
public static class Paths
{
    /// <summary>A dense sine wave (a mouse-like sample every 4 px).</summary>
    public static Vector2[] Wave(float amplitude = 26f, float cycles = 1.25f)
    {
        var points = new List<Vector2>();
        for (float x = 30; x <= 330; x += 4)
            points.Add(new Vector2(x, 55f + amplitude * MathF.Sin((x - 30) / 300f * cycles * MathF.Tau)));
        return [.. points];
    }

    /// <summary>Only seven samples: shows what the interpolation does between them.</summary>
    public static Vector2[] Zigzag() =>
        [new(30, 85), new(80, 25), new(130, 85), new(180, 25), new(230, 85), new(280, 25), new(330, 85)];
}
`,
        },
        {
          path: "tools/PaintApp.Preview/Figures08.cs",
          lang: "csharp",
          code: r`
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Preview;

public static class Figures08
{
    private static BrushSettings Brush(Action<ShapeDynamics>? configure = null)
    {
        var brush = new BrushSettings { Diameter = 34, Spacing = 0.1f, Hardness = 1f, PressureControlsSize = false };
        if (configure is not null)
        {
            ShapeDynamics sd = brush.Get<ShapeDynamics>();
            sd.Enabled = true;
            configure(sd);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l08-size-jitter",
                Brush(),
                Brush(sd => { sd.Size.Jitter = 0.8f; sd.Size.Minimum = 0.1f; }),
                Paths.Wave(), Seed: 3);

            yield return new Figure("l08-fade-minimum",
                Brush(sd => { sd.Size.Control = ControlSource.Fade; sd.Size.FadeSteps = 70; }),
                Brush(sd => { sd.Size.Control = ControlSource.Fade; sd.Size.FadeSteps = 70; sd.Size.Minimum = 0.35f; }),
                Paths.Wave());

            yield return new Figure("l08-pressure-curve",
                Brush(sd => { sd.Size.Control = ControlSource.Pressure; sd.Size.Minimum = 0.1f; }),
                Brush(sd => { sd.Size.Control = ControlSource.Pressure; sd.Size.Minimum = 0.1f; sd.Size.CurvePreset = CurvePreset.EaseIn; }),
                Paths.Wave(), Pressure: t => t);

            yield return new Figure("l08-direction-size",
                Brush(sd => { sd.Size.Control = ControlSource.Pressure; sd.Size.Minimum = 0.1f; }),
                Brush(sd => { sd.Size.Control = ControlSource.Direction; sd.Size.Minimum = 0.1f; }),
                Paths.Wave(), Pressure: t => 1f - 0.7f * MathF.Abs(MathF.Sin(t * MathF.PI * 2f)));
        }
    }
}
`,
        },
        {
          path: "commands/08-dynamic.glsl",
          lang: "glsl",
          snippetOnly: true,
          note: "فقط نمایشی (استفاده نمی‌شود، آزمایش نشده): معادل GLSL برای مقایسه‌ی CPU/GPU.",
          code: r`
// f = Min + (1 - Min) * c * (1 - J * u)
float dynamicValue(float control01, float curveGamma, float minimum, float jitter, float u)
{
    float c = pow(clamp(control01, 0.0, 1.0), curveGamma);   // the CPU version uses a piecewise-linear curve
    return minimum + (1.0 - minimum) * c * (1.0 - jitter * u);
}
`,
        },
      ],
      figures: [
        {
          src: "figures/l08-size-jitter.png",
          alt: "قبل: بدون jitter؛ بعد: Size Jitter=۰٫۸ با Minimum=۰٫۱",
          caption: "Size Jitter — چپ: ۰، راست: ۰٫۸ (seed ثابت ⇒ همیشه همین شکل).",
        },
        {
          src: "figures/l08-fade-minimum.png",
          alt: "قبل: Fade تا صفر؛ بعد: Fade با حداقل قطر ۳۵٪",
          caption: "Fade (۷۰ گام) و Minimum Diameter — چپ: Min=۰ (نوک محو می‌شود)، راست: Min=۰٫۳۵ (از آن کوچک‌تر نمی‌شود).",
        },
        {
          src: "figures/l08-pressure-curve.png",
          alt: "قبل: فشار با منحنی خطی؛ بعد: منحنی EaseIn",
          caption: "منحنی پاسخ — فشارِ افزایشی در طول ضربه. چپ: Linear، راست: EaseIn (x²): ابتدای ضربه باریک‌تر می‌ماند.",
        },
        {
          src: "figures/l08-direction-size.png",
          alt: "قبل: کنترل فشار؛ بعد: کنترل جهت حرکت",
          caption: "منبع کنترل — چپ: Pressure (فشار موج‌دار)، راست: Direction (قطر با جهت حرکت عوض می‌شود).",
        },
      ],
    },
  ],
  changes: [
    "جدید (Core): `ControlSource`/`ControlSources`، `ResponseCurve`/`CurvePreset`، `DynamicValue`، `ShapeDynamics` (فقط Size).",
    "جدید (Wpf): `StylusPointReader` (آزمایش نشده)، `DynamicValueEditor`، `ShapeDynamicsPanel`؛ تغییر: `BrushPanels.xaml`.",
    "تغییر (ابزار): `Program.cs` (Pressure اختیاری)؛ جدید: `Figures08.cs`.",
    "جدید (تست): `ResponseCurveTests` (۸ با Theory)، `DynamicValueTests` (۱۰).",
    "بدون تغییر: `BrushSettings` (فشار→اندازه‌ی درس ۴ هنوز پایه است؛ بدهی فنی ثبت شد)، رندرر و GPU (هیچ تغییری لازم نبود چون Dab تغییر نکرد).",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) Shape Dynamics را روشن کنید، Control=Fade و Fade steps=۴۰: ضربه باید به‌تدریج باریک شود؛ با Min diameter=۰٫۳ ته‌ضربه نقطه نشود.",
      "Size Jitter=۰٫۸ روی ماوس: قطر dabها بی‌نظم؛ همان ضربه را Undo/Redo کنید: شکل نباید عوض شود (seed ضربه ثبت می‌شود).",
      "روی قلم واقعی: Control=Pen Tilt و کج‌کردن قلم. روی ماوس هیچ تغییری نباید ببینید (tilt=۰).",
    ],
    automated: [
      "ResponseCurveTests: هویت، clamp و درون‌یابی، اعتبارسنجی نقاط، پریست‌ها، هم‌خوانی `Gamma` با `PressureCurve` درس ۴ (Theory برای γ=۱،۲،۳).",
      "DynamicValueTests: Off، Pressure، منحنی، Fade (سه نقطه + بعد از پایان)، نرمال‌سازی Tilt/Direction/Rotation منفی، حدود jitter و Min، میانگین/تکرارپذیری، clamp ویژگی‌ها، `ShapeDynamics` روی خط‌لوله، Clone عمیق.",
      "۷۴ تست قبلی بدون تغییر.",
    ],
    commonErrors: [
      {
        error: "با Control=Pressure روی ماوس اندازه همیشه «کامل» است",
        cause: "ماوس pressure=۱ می‌دهد؛ منبع Pressure همیشه ۱ است.",
        fix: "رفتار درست است. برای آزمودن بدون قلم از Fade یا Direction استفاده کنید.",
      },
      {
        error: "اندازه با فشار «مربعی» (خیلی سریع) تغییر می‌کند",
        cause: "هم «Pressure → size» نوار ابزار (درس ۴) و هم Control=Pressure روشن‌اند: دو بار اعمال.",
        fix: "یکی را خاموش کنید (تصمیم آینده: حذف مسیر قدیمی و انتقال به DynamicValue).",
      },
      {
        error: "Min diameter اثری ندارد",
        cause: "وقتی Control=Off و Jitter=۰ باشد، `f = Min + (1−Min)·1·1 = 1`؛ حداقل فقط وقتی دیده می‌شود که چیزی f را پایین ببرد.",
        fix: "طبق طراحی است. یک کنترل یا jitter روشن کنید.",
      },
    ],
    debug: [
      "برای دیدن منحنی واقعی یک پارامتر: `Enumerable.Range(0, 11).Select(i => curve.Evaluate(i / 10f))` را در Immediate Window ببینید.",
      "برای یافتن تأثیر هر مرحله: `Enabled=false` کردن یکی‌یکی و مقایسه‌ی خروجی `CpuStrokeRaster` (تصاویر `Figures*`).",
    ],
  },
  projectManagement: {
    title: "بدهی فنی، ریسک سخت‌افزار و ردیابی",
    points: [
      "**بدهی فنی ثبت‌شده**: مسیر قدیمی فشار→اندازه/فلو (`BrushSettings`) و `PressureCurve` هنوز وجود دارند. Issue: «مهاجرت به `DynamicValue` و حذف مسیر قدیمی» با معیار پذیرش: تست‌های درس ۴ با همان اعداد سبز بمانند.",
      "**ریسک سخت‌افزار**: tilt/twist فقط با قلم‌های سازگار و با درایور درست گزارش می‌شود؛ دامنه‌ی مقدارها وابسته به درایور است (به همین دلیل از `PropertyInfo` نرمال می‌کنیم). تا تست روی حداقل دو دستگاه انجام نشده، «پشتیبانی tilt» را در وضعیت «آزمایش نشده» نگه دارید.",
      "**ADR-0005**: «یک فرمول مشترک برای همه‌ی پارامترهای پویا» (راه‌حل‌های همین درس).",
      "**تعریف تمام‌شدن برای هر پارامتر**: فرمول در متن + تست حدود + تصویر قبل/بعد + ردیف جدول وضعیت در HANDOFF.",
    ],
    example: {
      path: "commands/08-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/8-control-size
git add -A && git commit -m "test: response curve and dynamic value"
git add -A && git commit -m "feat(core): ControlSource, ResponseCurve, DynamicValue, ShapeDynamics.Size"
git add -A && git commit -m "feat(wpf): DynamicValueEditor, Shape Dynamics panel, StylusPointReader"
git commit --allow-empty -m "docs: ADR-0005 shared dynamic formula; issue: migrate legacy pressure"
node scripts/course.mjs figures 8
git tag lesson-08
`,
    },
  },
  exercises: [
    {
      q: "اگر `Control=Fade` و `FadeSteps=10` و `Min=0٫۱` باشد، `f` در dab شماره‌ی ۳ چقدر است؟",
      answer: "`c = 1 − 3/10 = 0٫۷` و `f = 0٫۱ + 0٫۹ × 0٫۷ = 0٫۷۳`. (همین فرمول در تست `Fade_GoesFromOneToMinimumOverTheGivenNumberOfDabs` برای index=۵ اجرا شده است.)",
    },
    {
      q: "یک منحنی سفارشی «معکوس» بسازید (فشار بیشتر ⇒ اندازه‌ی کمتر).",
      answer: "نقاط (0,1) و (1,0). `FromPoints` اجازه می‌دهد y نزولی باشد؛ فقط x باید صعودی باشد. (کامپایل نشده.)",
      answerCode: r`
var inverse = ResponseCurve.FromPoints([new Vector2(0f, 1f), new Vector2(1f, 0f)]);
brush.Get<ShapeDynamics>().Size.Curve = inverse;
`,
    },
    {
      q: "چرا jitter را به‌صورت `(1 − J·u)` ضرب کردیم و `± J·u` اضافه نکردیم؟",
      answer: "برای مقدارهای مثبت‌ذاتی (قطر، فلو، opacity) جابه‌جایی دوطرفه می‌تواند به منفی یا بیشتر از ۱ برود؛ ضرب در `(1 − J·u) ∈ [1−J, 1]` همیشه در بازه می‌ماند و Min را نمی‌شکند. برای زاویه (دوقطبی) در درس ۹ `±` استفاده می‌کنیم.",
    },
    {
      q: "ویرایشگر منحنی با نقاط قابل‌کشیدن (Canvas) بنویسید.",
      hint: "هسته‌ی آن همین `ResponseCurve.FromPoints` است؛ UI فقط فهرست نقاط را عوض می‌کند و منحنی تازه می‌سازد.",
      answer: "طرح: یک `Canvas` با `Polyline` برای منحنی و `Ellipse` برای هر نقطه؛ در `MouseMove` نقطه را در بازه‌ی x همسایه‌ها clamp کنید، سپس `DynamicValue.Curve = ResponseCurve.FromPoints(points)`. پیاده نشده و آزمایش نشده است.",
    },
  ],
  resources: [
    {
      title: "Photoshop — Brush settings: Shape dynamics، Control، Minimum Diameter (متن Adobe؛ صفحه‌ی helpx با ابزار این محیط باز نشد)",
      url: "https://helpx.adobe.com/photoshop/using/brush-settings.html",
      kind: "official",
      verified: false,
    },
    {
      title: "نسخه‌ی بازنشرشده‌ی متن Adobe درباره‌ی Control/Jitter/Minimum Diameter (فقط در نتایج جست‌وجو خوانده شد)",
      url: "https://www.currypubliclibrary.org/wp-content/uploads/2023/04/PS-4-BRUSH_DYNAMICS.pdf",
      kind: "community",
      verified: false,
    },
    {
      title: "StylusPointProperties.XTiltOrientation — Microsoft Learn (صفحه خوانده شد؛ واحد/بازه‌ی مقدار در آن توضیح داده نشده بود)",
      url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.input.styluspointproperties.xtiltorientation?view=windowsdesktop-10.0",
      kind: "official",
      verified: true,
    },
    {
      title: "StylusPointProperties (فهرست ویژگی‌ها: TwistOrientation، YTiltOrientation) — Microsoft Learn (نسخه‌ی چینی در نتایج جست‌وجو دیده شد)",
      url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.input.styluspointproperties?view=windowsdesktop-10.0",
      kind: "official",
      verified: false,
    },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "از `field` (C# 14، از قبل در دوره)، switch expression و collection expression استفاده شد؛ قابلیت تازه‌ای از .NET 10/11 لازم نبود.",
};
