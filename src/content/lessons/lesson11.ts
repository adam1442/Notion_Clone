import type { Lesson } from "../types";

const r = String.raw;

export const lesson11: Lesson = {
  id: "11-color-dynamics",
  order: 11,
  title: "Color Dynamics: رنگ هر مهر",
  subtitle: "جلوبه‌پس‌زمینه، Hue/Saturation/Brightness Jitter، Purity و «هر نوک» در برابر «هر ضربه»",
  minutes: 100,
  tags: ["Color Dynamics", "foreground/background jitter", "hue", "saturation", "brightness", "purity", "HSV", "per tip", "per stroke", "instance color"],
  problem: {
    story: [
      "تا اینجا همه‌ی dabهای یک ضربه یک رنگ داشتند (`BrushSettings.Color`). برای برگ، چمن و پاشش رنگ، نقاش‌ها می‌خواهند رنگ هر مهر کمی عوض شود: بین رنگ پیش‌زمینه و پس‌زمینه، با جابه‌جایی Hue و Saturation و Brightness، و با «Purity» (خالص‌تر/خاکستری‌تر). همچنین می‌خواهند انتخاب کنند که تغییر **برای هر نوک** باشد یا **یک‌بار برای کل ضربه**.",
      "این درس نخستین پارامتری است که یک ویژگی **جدید به خروجی موتور** اضافه می‌کند: `Dab.Color`. برخلاف درس‌های ۷–۱۰ که فقط پارامتر بودند، اینجا مرزهای مدل (Dab، DabDraft، رندرر GPU، رسترایزر CPU) باید گسترش یابد؛ همان چیزی که درس ۶ «نقطه‌ی توسعه‌ی محدود و فهرست‌شده» نامیده بود.",
    ],
    goals: [
      "`Dab.Color` اختیاری (null = رنگ براش)، `DabDraft.Color` که خط‌لوله با رنگ پیش‌زمینه مقدار می‌دهد.",
      "`ColorMath` (RGB↔HSV) با تست رفت‌وبرگشت.",
      "`ColorDynamics` (Order=۵۰۰): FG/BG با `DynamicValue`، سه jitter، Purity، PerTip.",
      "گسترش `BrushRenderer` (۱۲ float) و `CpuStrokeRaster` (رنگ هر پیکسل).",
      "UI و تصاویر قبل/بعد.",
    ],
  },
  prerequisites: ["درس ۶ تا ۹", "ریاضی HSV", "درس ۲ (premultiplied alpha)"],
  solutions: [
    {
      name: "راه‌حل الف: رنگ‌آمیزی در fragment shader (jitter با hash از gl_InstanceID)",
      description: "فقط seed و پارامترها به GPU برود و رنگ در شیدر ساخته شود.",
      pros: ["instance کوچک‌تر (بدون ۴ float رنگ)", "رنگ هر پیکسل قابل‌تغییر"],
      cons: ["پیش‌نمایش CPU و تست‌ها رنگ واقعی را ندارند", "Undo/ذخیره باید همان hash را بازتولید کنند (دو پیاده‌سازی HSV)", "منطق پارامتر از خط‌لوله‌ی CPU بیرون می‌رود"],
    },
    {
      name: "راه‌حل ب: رنگ مهر روی CPU، به‌صورت ویژگی instance به GPU",
      description: "`ColorDynamics` رنگ نهایی `Dab.Color` را می‌سازد؛ رندرر آن را مستقیم به‌کار می‌برد و فقط آلفا را از ماسک/flow حساب می‌کند.",
      pros: ["یک منبع حقیقت (تست‌پذیر، قابل‌ذخیره)", "هیچ ریاضی رنگ در شیدر نیست", "با ساختار درس ۶ هم‌خوان"],
      cons: ["۴ float بیشتر برای هر dab", "رنگ ثابت در هر مهر (نه گرادیان درون مهر)"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: رنگ‌آمیزی بعد از ضربه (پاس جدا روی بافر ضربه)",
      description: "اول سایه‌ی خاکستری ضربه، سپس رنگ‌ها در پاس دوم.",
      pros: ["پاس رنگ مستقل"],
      cons: ["رنگ هر مهر پس از ترکیب مهرها گم شده است", "پیچیده‌تر و کندتر"],
    },
  ],
  decision:
    "راه‌حل ب. با تصمیم بنیادی دوره سازگار است: CPU ویژگی‌های نهایی dab را حساب می‌کند. بهای آن ۴۸ بایت در هر dab (۱۲ float) است؛ سنجش واقعی انجام نشد.",
  design: {
    text: [
      "**ترتیب اجرا در `ColorDynamics.Apply` و فرمول‌ها (طراحی ما)**. ورودی: `C_fg` (رنگ پیش‌فرض dab از براش)، `C_bg` (پس‌زمینه). با `f` خروجی `DynamicValue` («سهم پیش‌زمینه»)، و `u*` تصادفی هر کانال:",
      "۱) **FG/BG**: `f = Min + (1−Min)·c(s)·(1 − J·u)`؛ `rgb = lerp(C_bg, C_fg, f)` (درون‌یابی در فضای sRGB غیرخطی؛ Photoshop ممکن است متفاوت عمل کند). Off و J=۰ ⇒ `f=1` ⇒ پیش‌زمینه‌ی خالص.",
      "۲) سپس به HSV می‌رویم: `h += HueJ · 0٫۵ · (2u_h − 1)` (کسر دایره؛ J=۱ یعنی ±۱۸۰°)، `s += SatJ · (2u_s − 1)`، `v += BriJ · (2u_v − 1)` با clamp به [۰,۱] (hue دوره‌ای است).",
      "۳) **Purity** `p ∈ [−1, 1]`: برای `p ≥ 0`: `s ← s + (1 − s)·p`؛ برای `p < 0`: `s ← s·(1 + p)` (۰٫۰ = بدون اثر؛ −۱ = خاکستری؛ +۱ = کاملاً اشباع).",
      "۴) بازگشت به RGB و `dab.Color = rgb`. بازه: همه‌ی مؤلفه‌ها [۰,۱]؛ همه‌ی jitterها [۰,۱]؛ Purity ∈ [−۱,۱].",
      "**هر نوک در برابر هر ضربه**: اگر `PerTip=false` تصادفی‌ها با `Index=0, Copy=0` گرفته می‌شوند (`context with { Index = 0, Copy = 0 }`)، پس تمام dabهای ضربه یک رنگ می‌گیرند و باز هم با seed تکرارپذیرند (دلیل دیگری که تصادفی counter-based لازم بود). محدودیت: در این حالت کنترل Fade بی‌معنی است (Index=۰).",
      "**اثر متقابل**: Order=۵۰۰ پس از شکل و پراکندگی؛ رنگ هیچ ویژگی هندسی را عوض نمی‌کند، پس پارامترهای قبلی را تغییر نمی‌دهد (تست استقلال). با Texture/Dual (آینده) فقط آلفا را ضرب می‌کنند. در حالت پاک‌کن رنگ نادیده گرفته می‌شود.",
      "**CPU در برابر GPU**: CPU (انتخاب): تست‌پذیر، پیش‌نمایش یکسان. GPU: instance کوچک‌تر ولی دو پیاده‌سازی HSV. **کارایی**: دو تبدیل HSV و ۴–۵ `sin/cos` برای هر dab با jitter روشن؛ ناچیز در برابر رسم. رندرر از ۸ به ۱۲ float رفت (+۵۰٪ داده‌ی instance).",
      "**محدودیت شناخته‌شده**: ترکیب چند dab با رنگ‌های متفاوت در بافر ضربه با «premultiplied over» انجام می‌شود (مهر بالاتر رنگ پایین را می‌پوشاند)؛ رنگ در `Opacity` ضرب نمی‌شود (opacity فقط آلفای نهایی را کم می‌کند).",
    ],
    diagram: r`
 DabPipeline.Emit:  draft.Color = brush.Color.rgb  (foreground)
        │
        ▼  ColorDynamics (500)    c = PerTip ? context : context{Index=0,Copy=0}
   f   = FG/BG DynamicValue(c)                      f ∈ [Min,1]
   rgb = lerp(BG, FG, f)
   hsv = HSV(rgb);  h += HJ·0.5·(2u−1);  s += SJ·(2u−1);  v += BJ·(2u−1)
   purity:  p≥0: s += (1−s)p      p<0: s *= (1+p)
   dab.Color = RGB(hsv)
        │
        ▼  ToDab → BrushRenderer (instance: x y d flow | angle round fx fy | r g b _)
           fragment:  FragColor = vec4(vColor·a, a)      a = uColor.a · mask · flow
`,
    diagramCaption: "رنگ هر مهر روی CPU ساخته و به‌صورت ویژگی instance به GPU می‌رود",
  },
  steps: [
    {
      title: "گام ۱ — گسترش Dab/DabDraft/DabPipeline و ریاضی رنگ (تست‌اول)",
      body: [
        "`Dab` یک فیلد اختیاری `Color` می‌گیرد (`Vector3?`)؛ `null` یعنی «رنگ براش». `DabDraft` فیلد `Color` دارد و `DabPipeline` آن را با رنگ پیش‌فرض براش مقداردهی می‌کند، پس هر dab خروجی رنگ دارد. تست‌های قبلی نمی‌شکنند چون سازنده‌ی ۳‌آرگومانی `DabDraft` سازگار مانده است.",
        "`ColorMath` HSV را با hue در [۰,۱) پیاده می‌کند. هر دو تبدیل با تست رفت‌وبرگشت قفل شده‌اند.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Dab.cs",
          lang: "csharp",
          note: "تغییر: Color اختیاری.",
          code: r`
using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Brushes;

/// <summary>
/// One stamp of the brush. Diameter is the length of the major axis; Roundness (0..1) is minor/major;
/// Angle is in radians, clockwise on screen. Color is straight RGB 0..1 (null = use the brush color).
/// </summary>
public readonly record struct Dab(
    Vector2 Position,
    float Diameter,
    float Flow = 1f,
    float Angle = 0f,
    float Roundness = 1f,
    bool FlipX = false,
    bool FlipY = false,
    Vector3? Color = null)
{
    /// <summary>Pixels this dab can touch (1 px margin for the anti-aliased edge). The circle around the major axis always contains the tip.</summary>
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
          path: "src/PaintApp.Core/Brushes/Engine/DabDraft.cs",
          lang: "csharp",
          note: "تغییر: Color در DabDraft.",
          code: r`
using System.Numerics;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes.Engine;

/// <summary>Mutable working copy of a dab that the parameter stages edit in order. Values may go out of range; ToDab clamps.</summary>
public struct DabDraft
{
    public Vector2 Position;
    public float Diameter;
    public float Flow;
    public float Angle;
    public float Roundness;
    public bool FlipX;
    public bool FlipY;

    /// <summary>Straight RGB 0..1; starts as the brush's foreground color.</summary>
    public Vector3 Color;

    /// <summary>How many dabs this point produces (set by the Count stage; capped by <see cref="DabPipeline.MaxCopies"/>).</summary>
    public int Count;

    public DabDraft(Vector2 position, float diameter, float flow, Vector3 color = default)
    {
        Position = position;
        Diameter = diameter;
        Flow = flow;
        Angle = 0f;
        Roundness = 1f;
        FlipX = false;
        FlipY = false;
        Color = color;
        Count = 1;
    }

    public readonly Dab ToDab() => new(
        Position,
        MathF.Max(1f, Diameter),
        Math.Clamp(Flow, 0f, 1f),
        Angle,
        Math.Clamp(Roundness, 0.01f, 1f),
        FlipX,
        FlipY,
        Vector3.Clamp(Color, Vector3.Zero, Vector3.One));
}

/// <summary>Read-only facts about the dab being produced. All random numbers must come from <see cref="Rand"/>.</summary>
/// <param name="Point">Interpolated pen sample at this dab (position, pressure, tilt, rotation).</param>
/// <param name="Direction">Direction of travel in radians (atan2(dy, dx)); 0 until the pointer has moved.</param>
/// <param name="Distance">Arc length in pixels from the stroke start to this dab.</param>
/// <param name="Index">Zero-based dab number within the stroke (copies share it).</param>
/// <param name="Rng">Stroke random source (seeded).</param>
/// <param name="Copy">0 for the first dab of a point; 1.. for extra copies (Count > 1).</param>
public readonly record struct DabContext(StrokePoint Point, float Direction, float Distance, long Index, DabRandom Rng, int Copy = 0)
{
    /// <summary>Uniform [0, 1) for this dab and copy on the given channel.</summary>
    public float Rand(int channel) => Rng.Value(Index, Copy, channel);

    /// <summary>Uniform [-1, 1).</summary>
    public float RandSigned(int channel) => Rng.Signed(Index, Copy, channel);
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Engine/DabPipeline.cs",
          lang: "csharp",
          note: "تغییر: رنگ پیش‌نویس از براش.",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Brushes.Engine;

/// <summary>Turns one pen sample into one or more dabs by running the brush's enabled stages in order.</summary>
public static class DabPipeline
{
    /// <summary>Upper bound for DabDraft.Count (protects the GPU buffer from absurd values).</summary>
    public const int MaxCopies = 64;

    /// <returns>The diameter of copy 0, which drives the spacing to the next dab.</returns>
    public static float Emit(BrushSettings brush, in DabContext context, List<Dab> output)
    {
        IReadOnlyList<IDabStage> stages = brush.Parameters.Stages;
        float pressure = context.Point.Pressure;
        var foreground = new Vector3(brush.Color.X, brush.Color.Y, brush.Color.Z);
        float spacingDiameter = 1f;
        int count = 1;

        for (int copy = 0; copy < count; copy++)
        {
            DabContext current = context with { Copy = copy };
            var draft = new DabDraft(context.Point.Position, brush.DiameterAt(pressure), brush.FlowAt(pressure), foreground);

            for (int i = 0; i < stages.Count; i++)
            {
                IDabStage stage = stages[i];
                if (stage.Enabled) stage.Apply(ref draft, in current);
            }

            Dab dab = draft.ToDab();
            output.Add(dab);

            if (copy == 0)
            {
                spacingDiameter = dab.Diameter;
                count = Math.Clamp(draft.Count, 1, MaxCopies);
            }
        }

        return spacingDiameter;
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Dynamics/ColorMath.cs",
          lang: "csharp",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>RGB/HSV conversion. RGB components and s, v in 0..1; hue in [0, 1) (fraction of the color wheel, 0 = red).</summary>
public static class ColorMath
{
    public static Vector3 RgbToHsv(Vector3 rgb)
    {
        float max = MathF.Max(rgb.X, MathF.Max(rgb.Y, rgb.Z));
        float min = MathF.Min(rgb.X, MathF.Min(rgb.Y, rgb.Z));
        float delta = max - min;

        float h = 0f;
        if (delta > 1e-6f)
        {
            if (max == rgb.X) h = ((rgb.Y - rgb.Z) / delta) % 6f;
            else if (max == rgb.Y) h = (rgb.Z - rgb.X) / delta + 2f;
            else h = (rgb.X - rgb.Y) / delta + 4f;
            h /= 6f;
            if (h < 0f) h += 1f;
        }
        float s = max <= 0f ? 0f : delta / max;
        return new Vector3(h, s, max);
    }

    public static Vector3 HsvToRgb(Vector3 hsv)
    {
        float h = hsv.X - MathF.Floor(hsv.X); // wrap: hue is periodic
        float s = Math.Clamp(hsv.Y, 0f, 1f);
        float v = Math.Clamp(hsv.Z, 0f, 1f);

        float scaled = h * 6f;
        int sector = (int)MathF.Floor(scaled) % 6;
        float f = scaled - MathF.Floor(scaled);
        float p = v * (1f - s);
        float q = v * (1f - s * f);
        float t = v * (1f - s * (1f - f));

        return sector switch
        {
            0 => new Vector3(v, t, p),
            1 => new Vector3(q, v, p),
            2 => new Vector3(p, v, t),
            3 => new Vector3(p, q, v),
            4 => new Vector3(t, p, v),
            _ => new Vector3(v, p, q),
        };
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۲ — پارامتر ColorDynamics و تست‌ها",
      body: [
        "`Background` یک `Vector3` است ولی برای اتصال اسلایدر سه ویژگی `BackgroundR/G/B` هم دارد. `Clone` پیش‌فرض کافی است جز `ForegroundBackground` که تغییرپذیر است.",
        "تست‌ها: پیش‌فرض‌ها بی‌اثر؛ FG/BG در کران‌ها؛ کنترل فشار؛ hue/saturation/brightness (مقدار و کران)؛ Purity؛ PerTip در برابر PerStroke؛ استقلال از قطر؛ رنگ پیش‌فرض dab برابر رنگ براش؛ رسترایزر رنگی.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Dynamics/ColorDynamics.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>Color Dynamics, Order 500: per-dab color between foreground and background plus HSV jitter and purity.</summary>
public sealed class ColorDynamics : BrushParameter<ColorDynamics>
{
    private static readonly int MixChannel = RandomChannel.Of("color.fgbg");
    private static readonly int HueChannel = RandomChannel.Of("color.hue");
    private static readonly int SaturationChannel = RandomChannel.Of("color.saturation");
    private static readonly int BrightnessChannel = RandomChannel.Of("color.brightness");

    public override int Order => 500;

    /// <summary>Background color (straight RGB 0..1). The foreground is the brush color.</summary>
    public Vector3 Background { get; set; } = Vector3.One;

    public float BackgroundR { get => Background.X; set => Background = new Vector3(Math.Clamp(value, 0f, 1f), Background.Y, Background.Z); }

    public float BackgroundG { get => Background.Y; set => Background = new Vector3(Background.X, Math.Clamp(value, 0f, 1f), Background.Z); }

    public float BackgroundB { get => Background.Z; set => Background = new Vector3(Background.X, Background.Y, Math.Clamp(value, 0f, 1f)); }

    /// <summary>f = share of the foreground (1 = pure foreground). Jitter = Foreground/Background Jitter; Minimum = smallest foreground share.</summary>
    public DynamicValue ForegroundBackground { get; private set; } = new();

    /// <summary>Hue jitter as a fraction of the wheel (1 = +-180 degrees).</summary>
    public float HueJitter { get; set => field = Math.Clamp(value, 0f, 1f); }

    public float SaturationJitter { get; set => field = Math.Clamp(value, 0f, 1f); }

    public float BrightnessJitter { get; set => field = Math.Clamp(value, 0f, 1f); }

    /// <summary>-1 = grayscale, 0 = unchanged, +1 = fully saturated.</summary>
    public float Purity { get; set => field = Math.Clamp(value, -1f, 1f); }

    /// <summary>true: a new random color for every dab; false: one random color for the whole stroke.</summary>
    public bool PerTip { get; set; } = true;

    public override ColorDynamics Clone()
    {
        ColorDynamics copy = base.Clone();
        copy.ForegroundBackground = ForegroundBackground.Clone();
        return copy;
    }

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        // Per stroke: draw every random number as if this were dab 0 (copy 0). Still seeded, still repeatable.
        DabContext c = PerTip ? context : context with { Index = 0, Copy = 0 };

        float foregroundShare = ForegroundBackground.Evaluate(in c, MixChannel);
        Vector3 rgb = Vector3.Lerp(Background, dab.Color, foregroundShare);

        if (HueJitter > 0f || SaturationJitter > 0f || BrightnessJitter > 0f || Purity != 0f)
        {
            Vector3 hsv = ColorMath.RgbToHsv(rgb);
            if (HueJitter > 0f) hsv.X += HueJitter * 0.5f * c.RandSigned(HueChannel);
            if (SaturationJitter > 0f) hsv.Y = Math.Clamp(hsv.Y + SaturationJitter * c.RandSigned(SaturationChannel), 0f, 1f);
            if (BrightnessJitter > 0f) hsv.Z = Math.Clamp(hsv.Z + BrightnessJitter * c.RandSigned(BrightnessChannel), 0f, 1f);

            hsv.Y = Purity >= 0f ? hsv.Y + (1f - hsv.Y) * Purity : hsv.Y * (1f + Purity);
            rgb = ColorMath.HsvToRgb(hsv);
        }

        dab.Color = rgb;
    }
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/ColorDynamicsTests.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class ColorDynamicsTests
{
    private static readonly Vector3 Red = new(1f, 0f, 0f);
    private static readonly Vector3 Blue = new(0f, 0f, 1f);

    private static DabContext Ctx(float pressure = 1f, long index = 0, ulong seed = 1) =>
        new(new StrokePoint(Vector2.Zero, pressure), 0f, 0f, index, new DabRandom(seed));

    private static Vector3 Run(ColorDynamics cd, DabContext c, Vector3 color)
    {
        var draft = new DabDraft(Vector2.Zero, 10f, 1f, color);
        cd.Apply(ref draft, in c);
        return draft.Color;
    }

    private static ColorDynamics On() => new() { Enabled = true, Background = Blue };

    [Fact]
    public void Defaults_KeepTheForeground() => Assert.Equal(Red, Run(On(), Ctx(), Red));

    [Fact]
    public void HsvRoundTrip_IsStable()
    {
        foreach (Vector3 rgb in new[] { Red, new Vector3(0f, 1f, 0f), Blue, new Vector3(0.2f, 0.5f, 0.8f), new Vector3(0.9f, 0.7f, 0.1f), new Vector3(0.5f, 0.5f, 0.5f), Vector3.Zero, Vector3.One })
        {
            Vector3 back = ColorMath.HsvToRgb(ColorMath.RgbToHsv(rgb));
            Assert.Equal(rgb.X, back.X, 1e-4f);
            Assert.Equal(rgb.Y, back.Y, 1e-4f);
            Assert.Equal(rgb.Z, back.Z, 1e-4f);
        }
    }

    [Fact]
    public void Hsv_KnownValues()
    {
        Assert.Equal(new Vector3(0f, 1f, 1f), ColorMath.RgbToHsv(Red));
        Assert.Equal(1f / 3f, ColorMath.RgbToHsv(new Vector3(0f, 1f, 0f)).X, 1e-5f);
        Assert.Equal(2f / 3f, ColorMath.RgbToHsv(Blue).X, 1e-5f);
        Assert.Equal(0f, ColorMath.RgbToHsv(new Vector3(0.4f, 0.4f, 0.4f)).Y);
        Vector3 wrapped = ColorMath.HsvToRgb(new Vector3(1.0f, 1f, 1f)); // hue 1 == hue 0
        Assert.Equal(Red, wrapped);
    }

    [Fact]
    public void ForegroundBackgroundJitter_StaysBetweenTheTwoColors_AndUsesBoth()
    {
        ColorDynamics cd = On();
        cd.ForegroundBackground.Jitter = 1f;
        float minBlue = 1f, maxBlue = 0f;
        for (int i = 0; i < 2000; i++)
        {
            Vector3 c = Run(cd, Ctx(index: i), Red);
            Assert.Equal(1f, c.X + c.Z, 1e-4f);            // on the segment red -> blue
            minBlue = MathF.Min(minBlue, c.Z);
            maxBlue = MathF.Max(maxBlue, c.Z);
        }
        Assert.True(minBlue < 0.05f && maxBlue > 0.95f);
    }

    [Fact]
    public void ForegroundBackground_ControlledByPressure()
    {
        ColorDynamics cd = On();
        cd.ForegroundBackground.Control = ControlSource.Pressure;
        Assert.Equal(Blue, Run(cd, Ctx(pressure: 0f), Red));
        Assert.Equal(Red, Run(cd, Ctx(pressure: 1f), Red));
    }

    [Fact]
    public void HueJitter_MovesTheHue_KeepsSaturationAndValue_WithinTheRange()
    {
        ColorDynamics cd = On();
        cd.HueJitter = 0.2f;     // +-0.1 of the wheel = +-36 degrees
        bool moved = false;
        for (int i = 0; i < 1000; i++)
        {
            Vector3 hsv = ColorMath.RgbToHsv(Run(cd, Ctx(index: i), Red));
            float dh = hsv.X > 0.5f ? hsv.X - 1f : hsv.X;
            Assert.InRange(dh, -0.1f - 1e-4f, 0.1f + 1e-4f);
            Assert.Equal(1f, hsv.Y, 1e-3f);
            Assert.Equal(1f, hsv.Z, 1e-3f);
            moved |= MathF.Abs(dh) > 0.05f;
        }
        Assert.True(moved);
    }

    [Fact]
    public void SaturationAndBrightnessJitter_AreBoundedAndCentered()
    {
        var mid = new Vector3(0.6f, 0.4f, 0.3f);
        Vector3 baseHsv = ColorMath.RgbToHsv(mid);
        ColorDynamics cd = On();
        cd.SaturationJitter = 0.2f;
        cd.BrightnessJitter = 0.1f;
        double sumS = 0, sumV = 0;
        for (int i = 0; i < 5000; i++)
        {
            Vector3 hsv = ColorMath.RgbToHsv(Run(cd, Ctx(index: i), mid));
            Assert.InRange(hsv.Y, baseHsv.Y - 0.2f - 1e-3f, baseHsv.Y + 0.2f + 1e-3f);
            Assert.InRange(hsv.Z, baseHsv.Z - 0.1f - 1e-3f, baseHsv.Z + 0.1f + 1e-3f);
            sumS += hsv.Y;
            sumV += hsv.Z;
        }
        Assert.Equal(baseHsv.Y, sumS / 5000, 0.01);   // sd of the mean ~0.0016
        Assert.Equal(baseHsv.Z, sumV / 5000, 0.01);
    }

    [Fact]
    public void Purity_MinusOneIsGray_PlusOneIsFullySaturated()
    {
        var muted = new Vector3(0.6f, 0.4f, 0.3f);
        ColorDynamics gray = On();
        gray.Purity = -1f;
        Vector3 g = Run(gray, Ctx(), muted);
        Assert.Equal(g.X, g.Y, 1e-4f);
        Assert.Equal(g.Y, g.Z, 1e-4f);

        ColorDynamics vivid = On();
        vivid.Purity = 1f;
        Assert.Equal(1f, ColorMath.RgbToHsv(Run(vivid, Ctx(), muted)).Y, 1e-4f);
    }

    [Fact]
    public void PerStroke_GivesOneColorForEveryDab_PerTipGivesMany()
    {
        ColorDynamics cd = On();
        cd.HueJitter = 1f;

        var perTip = new HashSet<Vector3>();
        var perStroke = new HashSet<Vector3>();
        for (int i = 0; i < 50; i++)
        {
            cd.PerTip = true;
            perTip.Add(Run(cd, Ctx(index: i, seed: 9), Red));
            cd.PerTip = false;
            perStroke.Add(Run(cd, Ctx(index: i, seed: 9), Red));
        }
        Assert.True(perTip.Count > 40);
        Assert.Single(perStroke);
    }

    [Fact]
    public void PerStroke_ColorDependsOnTheSeed()
    {
        ColorDynamics cd = On();
        cd.HueJitter = 1f;
        cd.PerTip = false;
        Assert.NotEqual(Run(cd, Ctx(seed: 1), Red), Run(cd, Ctx(seed: 2), Red));
    }

    [Fact]
    public void ColorJitter_DoesNotChangeTheSizeJitter()
    {
        static List<Dab> Draw(bool withColor)
        {
            var brush = new BrushSettings { Diameter = 20f, Spacing = 0.2f };
            ShapeDynamics sd = brush.Get<ShapeDynamics>();
            sd.Enabled = true;
            sd.Size.Jitter = 0.6f;
            if (withColor)
            {
                ColorDynamics cd = brush.Get<ColorDynamics>();
                cd.Enabled = true;
                cd.HueJitter = 1f;
                cd.SaturationJitter = 1f;
            }
            var dabs = new List<Dab>();
            var s = new StrokeInterpolator();
            s.Begin(Vector2.Zero, brush, dabs, 3);
            s.Extend(new Vector2(60, 0), brush, dabs);
            return dabs;
        }

        Assert.True(Draw(false).Select(d => d.Diameter).SequenceEqual(Draw(true).Select(d => d.Diameter)));
    }

    [Fact]
    public void Pipeline_GivesEveryDabTheBrushColor()
    {
        var brush = new BrushSettings { Color = new Vector4(0.25f, 0.5f, 0.75f, 1f) };
        var dabs = new List<Dab>();
        new StrokeInterpolator().Begin(Vector2.Zero, brush, dabs, 1);
        Assert.Equal(new Vector3(0.25f, 0.5f, 0.75f), dabs[0].Color);
    }

    [Fact]
    public void Raster_UsesThePerDabColor()
    {
        var brush = new BrushSettings { Hardness = 1f };
        var raster = new CpuStrokeRaster(40, 40);
        raster.Draw(brush, [new Dab(new Vector2(20, 20), 20f, Color: new Vector3(1f, 0f, 0f))]);
        byte[] rgba = raster.ToRgba(Vector3.One);

        int i = (20 * 40 + 20) * 4;
        Assert.Equal(255, rgba[i]);
        Assert.Equal(0, rgba[i + 1]);
        Assert.Equal(0, rgba[i + 2]);
        Assert.Equal(255, rgba[0]);   // untouched corner stays white
        Assert.Equal(255, rgba[1]);
    }

    [Fact]
    public void Clone_DoesNotShareTheMixDynamics()
    {
        ColorDynamics a = On();
        ColorDynamics b = a.Clone();
        b.ForegroundBackground.Jitter = 0.7f;
        Assert.Equal(0f, a.ForegroundBackground.Jitter);
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۳ — رنگ در رسترایزر CPU و رندرر GPU",
      body: [
        "`CpuStrokeRaster` حالا رنگ premultiplied هر پیکسل را هم نگه می‌دارد: `C ← c·a + C·(1−a)` و `α ← a + α·(1−a)` (همان «over» که GPU اجرا می‌کند). متد `ToRgba(background)` جدید است؛ نسخه‌ی دو‌پارامتری قدیمی برای سازگاری با `Program.cs` مانده و پارامتر `ink` را نادیده می‌گیرد.",
        "`BrushRenderer` ۱۲ float برای هر dab می‌فرستد؛ اگر `Dab.Color` تهی باشد رنگ براش جایگزین می‌شود. در شیدر `uColor.rgb` دیگر استفاده نمی‌شود (فقط آلفای براش). (کد GPU روی لینوکس کامپایل شد، اجرا نشد.)",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Preview/CpuStrokeRaster.cs",
          lang: "csharp",
          note: "تغییر: رنگ هر پیکسل (premultiplied).",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Preview;

/// <summary>Accumulates dabs like the stroke buffer does: premultiplied color and alpha, "over" blending.</summary>
public sealed class CpuStrokeRaster
{
    private readonly float[] _alpha;
    private readonly Vector3[] _premultiplied;

    public CpuStrokeRaster(int width, int height)
    {
        Width = width;
        Height = height;
        _alpha = new float[width * height];
        _premultiplied = new Vector3[width * height];
    }

    public int Width { get; }

    public int Height { get; }

    public float this[int x, int y] => _alpha[y * Width + x];

    public float TotalAlpha()
    {
        double sum = 0;
        foreach (float a in _alpha) sum += a;
        return (float)sum;
    }

    public void Draw(BrushSettings brush, IReadOnlyList<Dab> dabs)
    {
        TipShape? tip = brush.Parameters.TryGet<TipShape>();
        TipKind kind = tip?.Kind ?? TipKind.Round;
        TipMask? image = tip?.Image;
        var brushColor = new Vector3(brush.Color.X, brush.Color.Y, brush.Color.Z);
        var canvas = new PixelRect(0, 0, Width, Height);

        foreach (Dab dab in dabs)
        {
            PixelRect rect = dab.Bounds.Intersect(canvas);
            if (rect.IsEmpty) continue;
            Vector3 color = dab.Color ?? brushColor;

            for (int y = rect.Y; y < rect.Y + rect.Height; y++)
            {
                for (int x = rect.X; x < rect.X + rect.Width; x++)
                {
                    float coverage = TipMath.Coverage(in dab, kind, brush.Hardness, image, new Vector2(x + 0.5f, y + 0.5f));
                    if (coverage <= 0f) continue;

                    float a = coverage * dab.Flow * brush.Color.W;
                    int i = y * Width + x;
                    _premultiplied[i] = color * a + _premultiplied[i] * (1f - a);
                    _alpha[i] = AlphaMath.Over(a, _alpha[i]);
                }
            }
        }
    }

    /// <summary>Straight RGBA8 of the stroke over an opaque background.</summary>
    public byte[] ToRgba(Vector3 background)
    {
        var rgba = new byte[Width * Height * 4];
        for (int i = 0; i < _alpha.Length; i++)
        {
            Vector3 c = background * (1f - _alpha[i]) + _premultiplied[i];
            rgba[i * 4 + 0] = (byte)MathF.Round(Math.Clamp(c.X, 0f, 1f) * 255f);
            rgba[i * 4 + 1] = (byte)MathF.Round(Math.Clamp(c.Y, 0f, 1f) * 255f);
            rgba[i * 4 + 2] = (byte)MathF.Round(Math.Clamp(c.Z, 0f, 1f) * 255f);
            rgba[i * 4 + 3] = 255;
        }
        return rgba;
    }

    /// <summary>Kept for the older figure tool; <paramref name="ink"/> is ignored since lesson 11 (every dab carries its own color).</summary>
    public byte[] ToRgba(Vector3 background, Vector3 ink) => ToRgba(background);
}
`,
        },
        {
          path: "src/PaintApp.Rendering/BrushRenderer.cs",
          lang: "csharp",
          note: "تغییر: ۱۲ float؛ رنگ هر dab.",
          code: r`
using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Rendering;

/// <summary>Draws batches of dabs into a stroke buffer with instanced quads (analytic round/square tips, textured image tips, per-dab color).</summary>
public sealed class BrushRenderer : IDisposable
{
    private const int FloatsPerDab = 12; // x, y, diameter, flow | angle, roundness, flipX, flipY | r, g, b, (unused)

    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // -1..1
        layout(location = 1) in vec4 aDab;      // x, y, diameter (canvas px), flow
        layout(location = 2) in vec4 aShape;    // angle (rad, clockwise on screen), roundness, flipX, flipY
        layout(location = 3) in vec4 aColor;    // straight rgb of this dab
        uniform vec2 uCanvas;
        out vec2 vLocal;
        out float vFlow;
        out vec3 vColor;
        void main()
        {
            vec2 flip = vec2(aShape.z > 0.5 ? -1.0 : 1.0, aShape.w > 0.5 ? -1.0 : 1.0);
            vLocal = aCorner * flip;
            vFlow = aDab.w;
            vColor = aColor.rgb;

            float r = aDab.z * 0.5;
            vec2 local = aCorner * vec2(r, r * aShape.y);
            float c = cos(aShape.x);
            float s = sin(aShape.x);
            vec2 p = aDab.xy + vec2(c * local.x - s * local.y, s * local.x + c * local.y);
            gl_Position = vec4(p.x / uCanvas.x * 2.0 - 1.0, 1.0 - p.y / uCanvas.y * 2.0, 0.0, 1.0);
        }
        """;

    private const string FragmentSource = """
        #version 330 core
        in vec2 vLocal;
        in float vFlow;
        in vec3 vColor;
        uniform vec4 uColor;        // only .a (brush alpha) is used; the color comes from the dab
        uniform float uHardness;    // 0..1
        uniform int uKind;          // 0 round, 1 square, 2 image
        uniform sampler2D uTip;     // R8 alpha, row 0 = top
        out vec4 FragColor;

        float edge(float dist)
        {
            float soft = max(1.0 - uHardness, 1.5 * fwidth(dist));
            return smoothstep(0.0, 1.0, clamp((1.0 - dist) / soft, 0.0, 1.0));
        }

        void main()
        {
            float mask;
            if (uKind == 0)      mask = edge(length(vLocal));
            else if (uKind == 1) mask = edge(max(abs(vLocal.x), abs(vLocal.y)));
            else                 mask = texture(uTip, vLocal * 0.5 + 0.5).r;

            float a = uColor.a * mask * vFlow;
            FragColor = vec4(vColor * a, a);        // premultiplied
        }
        """;

    private readonly ShaderProgram _shader;
    private readonly int _vao;
    private readonly int _cornerVbo;
    private readonly int _instanceVbo;
    private readonly Dictionary<TipMask, int> _tipTextures = [];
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

        int stride = FloatsPerDab * sizeof(float);
        _instanceVbo = GL.GenBuffer();
        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        for (int attribute = 1; attribute <= 3; attribute++)
        {
            GL.EnableVertexAttribArray(attribute);
            GL.VertexAttribPointer(attribute, 4, VertexAttribPointerType.Float, false, stride, (attribute - 1) * 4 * sizeof(float));
            GL.VertexAttribDivisor(attribute, 1);
        }
    }

    /// <summary>Accumulates the batch in <paramref name="strokeBuffer"/> (always "normal" blending).</summary>
    public void Draw(RenderTarget strokeBuffer, DabBatch batch)
    {
        int count = batch.Dabs.Count;
        if (count == 0) return;

        if (_scratch.Length < count * FloatsPerDab)
            _scratch = new float[count * FloatsPerDab * 2];

        var fallback = new Vector3(batch.Brush.Color.X, batch.Brush.Color.Y, batch.Brush.Color.Z);
        for (int i = 0; i < count; i++)
        {
            Dab dab = batch.Dabs[i];
            Vector3 color = dab.Color ?? fallback;
            int o = i * FloatsPerDab;
            _scratch[o + 0] = dab.Position.X;
            _scratch[o + 1] = dab.Position.Y;
            _scratch[o + 2] = dab.Diameter;
            _scratch[o + 3] = dab.Flow;
            _scratch[o + 4] = dab.Angle;
            _scratch[o + 5] = dab.Roundness;
            _scratch[o + 6] = dab.FlipX ? 1f : 0f;
            _scratch[o + 7] = dab.FlipY ? 1f : 0f;
            _scratch[o + 8] = color.X;
            _scratch[o + 9] = color.Y;
            _scratch[o + 10] = color.Z;
            _scratch[o + 11] = 0f;
        }

        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, count * FloatsPerDab * sizeof(float), _scratch, BufferUsageHint.StreamDraw);

        TipShape? tip = batch.Brush.Parameters.TryGet<TipShape>(); // TryGet: never creates on the render thread
        TipKind kind = tip?.Kind ?? TipKind.Round;
        if (kind == TipKind.Image && tip?.Image is null) kind = TipKind.Round;

        strokeBuffer.Bind();
        GL.Enable(EnableCap.Blend);
        GL.BlendFunc(BlendingFactor.One, BlendingFactor.OneMinusSrcAlpha);

        _shader.Use();
        _shader.SetVector2("uCanvas", new Vector2(strokeBuffer.Width, strokeBuffer.Height));
        _shader.SetVector4("uColor", batch.Brush.Color);
        _shader.SetFloat("uHardness", batch.Brush.Hardness);
        _shader.SetInt("uKind", (int)kind);
        _shader.SetInt("uTip", 0);
        if (kind == TipKind.Image)
        {
            GL.ActiveTexture(TextureUnit.Texture0);
            GL.BindTexture(TextureTarget.Texture2D, TextureFor(tip!.Image!));
        }

        GL.BindVertexArray(_vao);
        GL.DrawArraysInstanced(PrimitiveType.TriangleStrip, 0, 4, count);
        GL.Disable(EnableCap.Blend);
    }

    private int TextureFor(TipMask mask)
    {
        if (_tipTextures.TryGetValue(mask, out int existing)) return existing;

        int texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, texture);
        GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1); // rows of R8 are not 4-byte aligned in general
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.R8, mask.Width, mask.Height, 0,
            PixelFormat.Red, PixelType.UnsignedByte, mask.ToArray());
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);

        _tipTextures[mask] = texture;
        return texture;
    }

    public void Dispose()
    {
        foreach (int texture in _tipTextures.Values) GL.DeleteTexture(texture);
        _tipTextures.Clear();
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
      title: "گام ۴ — UI و تصاویر قبل/بعد",
      body: [
        "پنل شامل ویرایشگر FG/BG، سه اسلایدر رنگ پس‌زمینه (RGB)، سه jitter، Purity و چک‌باکس «Apply per tip». انتخاب‌گر رنگ پس‌زمینه‌ی کامل در درس‌های بعد (UI رنگ) خواهد آمد. (WPF اجرا نشده.)",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/Panels/ColorDynamicsPanel.xaml",
          lang: "xaml",
          code: r`
<UserControl x:Class="PaintApp.Wpf.Panels.ColorDynamicsPanel"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             xmlns:c="clr-namespace:PaintApp.Wpf.Controls">
    <Border Background="#2A2A30" Padding="10" Margin="6" CornerRadius="6">
        <StackPanel>
            <CheckBox Content="Color Dynamics" IsChecked="{Binding Enabled}" Foreground="White" FontWeight="Bold" Margin="0,0,0,6" />
            <c:DynamicValueEditor DataContext="{Binding ForegroundBackground}" Header="Foreground/Background Jitter" MinimumLabel="Min foreground" />
            <c:ParamSlider Label="Background R" Minimum="0" Maximum="1" Value="{Binding BackgroundR, Mode=TwoWay}" />
            <c:ParamSlider Label="Background G" Minimum="0" Maximum="1" Value="{Binding BackgroundG, Mode=TwoWay}" />
            <c:ParamSlider Label="Background B" Minimum="0" Maximum="1" Value="{Binding BackgroundB, Mode=TwoWay}" />
            <c:ParamSlider Label="Hue jitter" Minimum="0" Maximum="1" Value="{Binding HueJitter, Mode=TwoWay}" />
            <c:ParamSlider Label="Saturation jitter" Minimum="0" Maximum="1" Value="{Binding SaturationJitter, Mode=TwoWay}" />
            <c:ParamSlider Label="Brightness jitter" Minimum="0" Maximum="1" Value="{Binding BrightnessJitter, Mode=TwoWay}" />
            <c:ParamSlider Label="Purity" Minimum="-1" Maximum="1" Value="{Binding Purity, Mode=TwoWay}" />
            <CheckBox Content="Apply per tip" IsChecked="{Binding PerTip}" Foreground="White" Margin="0,4,0,0" />
        </StackPanel>
    </Border>
</UserControl>
`,
        },
        {
          path: "src/PaintApp.Wpf/Panels/ColorDynamicsPanel.xaml.cs",
          lang: "csharp",
          code: r`
using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Panels;

public partial class ColorDynamicsPanel : UserControl
{
    public ColorDynamicsPanel()
    {
        InitializeComponent();
        ParameterPanel.Bind<ColorDynamics>(this);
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
        <p:ScatteringPanel />
        <p:ColorDynamicsPanel />
    </StackPanel>
</UserControl>
`,
        },
        {
          path: "tools/PaintApp.Preview/Figures11.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Preview;

public static class Figures11
{
    private static readonly Vector4 Foreground = new(0.85f, 0.12f, 0.15f, 1f);
    private static readonly Vector3 Background = new(0.10f, 0.35f, 0.90f);

    private static BrushSettings Brush(Action<ColorDynamics>? configure = null)
    {
        var brush = new BrushSettings { Diameter = 24, Spacing = 0.12f, Hardness = 1f, Color = Foreground, PressureControlsSize = false };
        if (configure is not null)
        {
            ColorDynamics cd = brush.Get<ColorDynamics>();
            cd.Enabled = true;
            cd.Background = Background;
            configure(cd);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l11-fg-bg", Brush(), Brush(cd => cd.ForegroundBackground.Jitter = 1f), Paths.Wave(), Seed: 2);

            yield return new Figure("l11-hue-jitter", Brush(), Brush(cd => cd.HueJitter = 0.3f), Paths.Wave(), Seed: 2);

            yield return new Figure("l11-per-stroke",
                Brush(cd => cd.HueJitter = 0.4f),
                Brush(cd => { cd.HueJitter = 0.4f; cd.PerTip = false; }),
                Paths.Wave(), Seed: 7);

            yield return new Figure("l11-purity",
                Brush(),
                Brush(cd => cd.Purity = -0.8f),
                Paths.Wave());

            yield return new Figure("l11-fg-bg-pressure",
                Brush(),
                Brush(cd => cd.ForegroundBackground.Control = ControlSource.Pressure),
                Paths.Wave(), Pressure: t => t);
        }
    }
}
`,
        },
      ],
      figures: [
        { src: "figures/l11-fg-bg.png", alt: "قبل: فقط پیش‌زمینه؛ بعد: Foreground/Background Jitter=۱", caption: "FG/BG Jitter — چپ: ۰ (قرمز خالص)، راست: ۱ (هر مهر بین قرمز و آبی)." },
        { src: "figures/l11-hue-jitter.png", alt: "قبل: بدون hue jitter؛ بعد: ۰٫۳", caption: "Hue Jitter — چپ: ۰، راست: ۰٫۳ (±۵۴° روی چرخه‌ی رنگ)." },
        { src: "figures/l11-per-stroke.png", alt: "قبل: هر نوک؛ بعد: هر ضربه", caption: "هر نوک در برابر هر ضربه — چپ: رنگ هر مهر تصادفی، راست: یک رنگ تصادفی برای کل ضربه (همان seed)." },
        { src: "figures/l11-purity.png", alt: "قبل: Purity=۰؛ بعد: Purity=−۰٫۸", caption: "Purity — چپ: ۰، راست: −۰٫۸ (کم‌رنگ و خاکستری‌تر)." },
        { src: "figures/l11-fg-bg-pressure.png", alt: "قبل: بدون کنترل؛ بعد: کنترل با فشار", caption: "FG/BG با Control=Pressure — فشار در طول ضربه زیاد می‌شود: از پس‌زمینه (آبی) به پیش‌زمینه (قرمز)." },
      ],
    },
  ],
  changes: [
    "جدید (Core): `ColorMath`، `ColorDynamics`. تغییر: `Dab` (Color)، `DabDraft` (Color)، `DabPipeline` (رنگ پیش‌فرض)، `CpuStrokeRaster` (رنگ هر پیکسل).",
    "تغییر (Rendering): `BrushRenderer` (۱۲ float، رنگ instance).",
    "جدید (Wpf): `ColorDynamicsPanel`؛ تغییر: `BrushPanels.xaml`. جدید (ابزار): `Figures11.cs`.",
    "جدید (تست): `ColorDynamicsTests` (۱۴).",
    "رفتار برای کاربر: اگر Color Dynamics خاموش باشد، هیچ تغییری دیده نمی‌شود (رنگ هر dab همان رنگ براش است).",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) Color Dynamics روشن، Hue jitter=۰٫۳: مهرها رنگ‌های نزدیک بگیرند؛ با «Apply per tip» خاموش، کل ضربه یک رنگ.",
      "رنگ پس‌زمینه را آبی کنید، FG/BG Jitter=۱: مهرها بین رنگ براش و آبی.",
      "Undo/Redo: رنگ‌ها نباید عوض شوند (به seed ضربه وابسته‌اند).",
      "تصاویر `figures/l11-*.png` را با خروجی GPU مقایسه کنید.",
    ],
    automated: [
      "ColorDynamicsTests (۱۴): بی‌اثر در پیش‌فرض، رفت‌وبرگشت و مقدارهای شناخته‌ی HSV، کران FG/BG و پوشش دو سر، کنترل فشار، hue/sat/brightness، Purity، PerStroke در برابر PerTip و وابستگی به seed، استقلال از قطر، رنگ پیش‌فرض dab، رسترایزر رنگی، Clone.",
      "۱۱۱ تست قبلی بدون تغییر.",
    ],
    commonErrors: [
      {
        error: "همه‌ی ضربه‌ها سیاه رسم می‌شوند",
        cause: "`DabDraft` با رنگ پیش‌فرض (۰,۰,۰) ساخته شده؛ `DabPipeline` رنگ براش را نداده است.",
        fix: "در `Emit` سازنده‌ی چهارپارامتری با `foreground` استفاده شود (در کد هست).",
      },
      {
        error: "رنگ‌ها با Undo/Redo عوض می‌شوند",
        cause: "seed ضربه ثبت نشده یا PerStroke با Index واقعی کار می‌کند.",
        fix: "seed را از `StrokeInterpolator.Seed` ذخیره کنید؛ در حالت PerStroke تصادفی‌ها با Index=۰ گرفته می‌شوند.",
      },
      {
        error: "hue jitter روی رنگ خاکستری اثری ندارد",
        cause: "saturation=۰ ⇒ hue بی‌معناست.",
        fix: "رفتار درست است؛ Purity مثبت یا Saturation jitter را روشن کنید.",
      },
      {
        error: "حاشیه‌ی تیره دور مهرهای رنگی",
        cause: "در لبه‌ی نرم، رنگ straight با آلفا ضرب می‌شود ولی بعضی بخش‌ها رنگ پس‌زمینه‌ی سیاه می‌گیرند.",
        fix: "رنگ را premultiplied بنویسید (در شیدر هست) و clear بافر را (۰,۰,۰,۰) نگه دارید.",
      },
    ],
    debug: [
      "برای دیدن فقط رنگ: `Hardness=1` و `Diameter` بزرگ و Spacing=۰٫۵ با `CpuStrokeRaster`.",
      "اگر GPU و CPU رنگ متفاوت دادند: یک dab تنها با `Color` مشخص رسم کنید و مقدار پیکسل را بخوانید.",
    ],
  },
  projectManagement: {
    title: "گسترش مدل داده و سازگاری عقب‌رو",
    points: [
      "**قاعده‌ی گسترش `Dab`**: فقط فیلد اختیاری با مقدار پیش‌فرض در انتها؛ ثبت در CHANGELOG؛ رندرر و رسترایزر CPU **هم‌زمان** عوض شوند (دو مرجع نباید واگرا شوند).",
      "**ADR-0008**: «رنگ هر مهر روی CPU و به‌صورت ویژگی instance». پیامد: +۴۸ بایت/dab.",
      "**ریسک فضای رنگ**: lerp در sRGB غیرخطی است؛ نتیجه با ترکیب خطی تفاوت دارد. تا تصمیم مدیریت رنگ (درس خروجی)، همین را مستند نگه دارید.",
      "**دامنه‌ی باقی‌مانده**: Transfer (Opacity jitter)، Texture، Dual، Smoothing و … هنوز نیامده‌اند؛ جدول وضعیت HANDOFF.",
    ],
    example: {
      path: "commands/11-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/11-color-dynamics
git add -A && git commit -m "test: color math and color dynamics"
git add -A && git commit -m "feat(core): Dab.Color, ColorDynamics (order 500)"
git add -A && git commit -m "feat(rendering): per-dab color instance attribute"
git add -A && git commit -m "feat(wpf): color dynamics panel; tools: figures 11"
node scripts/course.mjs figures 11
git tag lesson-11
`,
    },
  },
  exercises: [
    {
      q: "با Purity=−۰٫۵ و saturation اولیه‌ی ۰٫۸، saturation نهایی چقدر است؟",
      answer: "`s·(1+p) = 0٫۸ × 0٫۵ = 0٫۴`.",
    },
    {
      q: "Flow Jitter را به‌عنوان یک پارامتر کاملاً جدید (بدون تغییر موتور) بنویسید.",
      answer: "یک کلاس با Order=۴۰۰ که `dab.Flow *= Value.Evaluate(...)` می‌کند (کامپایل نشده). Opacity Jitter واقعی (سقف برای هر مهر) به مدل بافر ضربه‌ی دیگری نیاز دارد و در این دوره هنوز پیاده نشده است.",
      answerCode: r`
public sealed class FlowJitter : BrushParameter<FlowJitter>
{
    private static readonly int Channel = RandomChannel.Of("transfer.flow");
    public DynamicValue Flow { get; private set; } = new();
    public override int Order => 400;
    public override FlowJitter Clone() { var c = base.Clone(); c.Flow = Flow.Clone(); return c; }
    public override void Apply(ref DabDraft dab, in DabContext context) =>
        dab.Flow *= Flow.Evaluate(in context, Channel);
}
`,
    },
    {
      q: "چرا `ToDab()` رنگ را clamp می‌کند و `ColorDynamics` نمی‌کند؟",
      answer: "قاعده‌ی درس ۶: مرحله‌ها آزادند و فقط تبدیل نهایی clamp می‌کند؛ هرچند `ColorDynamics` برای HSV خودش clamp می‌کند چون hue/saturation قبل از تبدیل باید معتبر باشند.",
    },
    {
      q: "گرادیان درون هر مهر (رنگ بالا و پایین متفاوت) چه تغییری می‌خواهد؟",
      answer: "رنگ باید از ویژگی instance به دو رنگ (یا یک رنگ و یک گرادیان) تبدیل و در fragment shader بر اساس `vLocal.y` درون‌یابی شود. پیاده‌سازی نشده و آزمایش نشده است.",
    },
  ],
  resources: [
    {
      title: "Photoshop — Color dynamics options (Foreground/Background Jitter، Hue/Saturation/Brightness Jitter، Purity، Apply Per Tip؛ صفحه‌ی helpx با ابزار این محیط باز نشد)",
      url: "https://helpx.adobe.com/photoshop/using/brush-settings.html",
      kind: "official",
      verified: false,
    },
    {
      title: "Photoshop CS2 Bible — Brush Dynamics (Color Dynamics؛ فقط در نتایج جست‌وجو)",
      url: "https://flylib.com/books/en/2.816.1.13/1/",
      kind: "community",
      verified: false,
    },
    {
      title: "HSL and HSV — Wikipedia (فرمول تبدیل)",
      url: "https://en.wikipedia.org/wiki/HSL_and_HSV",
      kind: "community",
      verified: false,
    },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ای از .NET 10/11 لازم نبود؛ از `field`، `with` روی record struct و collection expression استفاده شد.",
};
