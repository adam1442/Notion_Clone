import type { Lesson } from "../types";

const r = String.raw;

export const lesson07: Lesson = {
  id: "07-tip-shape",
  order: 7,
  title: "شکل نوک براش (Brush Tip Shape)",
  subtitle: "نوک گرد، مربع و تصویری؛ hardness، roundness، angle، flip، spacing و درون‌یابی مسیر",
  minutes: 120,
  tags: ["tip shape", "hardness", "roundness", "angle", "flip", "spacing", "interpolation", "image tip", "GLSL", "CPU reference"],
  problem: {
    story: [
      "تا اینجا هر dab یک دایره‌ی کامل بود. نقاش‌ها با «نوک» کار می‌کنند: قلم تخت (calligraphy) یک بیضی چرخیده است، مهر برگ یک تصویر است و قلم‌مو مربعی لبه‌ی تیز می‌خواهد. این درس گروه ۱ نقشه‌ی انجین را کامل می‌کند.",
      "پارامترها: **نوع نوک** (گرد، مربع، تصویر دلخواه)، **size** (قطر، از درس ۲)، **hardness**، **roundness**، **angle**، **flip X/Y**، **spacing** و **درون‌یابی** (چگونه از نمونه‌های پراکنده‌ی ماوس مسیر می‌سازیم). «ساخت براش از انتخاب» به درس انتخاب (۲۱) موکول شده؛ ولی ظرف آن (`TipMask`) همین‌جا ساخته می‌شود.",
      "یک شرط مهندسی: همه‌ی ریاضی نوک باید روی CPU هم بدون GPU اجرا شود (`TipMath`) تا هم تست‌پذیر باشد و هم بتوانیم شکل «قبل/بعد» را بدون ویندوز و کارت گرافیک تولید کنیم. تصاویر این درس خروجی همین مرجع CPU هستند، نه عکس صفحه‌ی برنامه.",
    ],
    goals: [
      "`TipShape` به‌عنوان نخستین پارامتر خط‌لوله‌ی درس ۶ (Order=۱۰۰): kind، roundness، angle، flip، تصویر، درون‌یابی.",
      "مرجع CPU (`TipMath.Coverage`) و شیدر GLSL با فرمول یکسان؛ قطعه‌ی تصویر با تکسچر R8.",
      "درون‌یابی هموار علّی (بدون تأخیر) برای مسیرهای پراکنده.",
      "پنل UI با `ParamSlider` و بارگذاری تصویر نوک.",
      "ابزار `PaintApp.Preview` که تصاویر قبل/بعد را از مرجع CPU می‌سازد.",
    ],
  },
  prerequisites: ["درس ۶ (خط‌لوله‌ی پارامترها)", "درس ۲ (instancing و premultiplied alpha)", "ریاضی چرخش دوبعدی"],
  solutions: [
    {
      name: "راه‌حل الف: ماسک هر نوک روی CPU ساخته و به‌صورت تکسچر آپلود شود",
      description: "برای هر ترکیب (kind, hardness, roundness) یک ماسک بیت‌مپ ساخته می‌شود؛ GPU فقط آن را با چرخش sample می‌کند.",
      pros: ["یک مسیر یکسان برای نوک گرد، مربع و تصویری", "هر نوک دلخواه (حتی ترکیبی) ممکن است"],
      cons: [
        "با تغییر roundness یا hardness در هر dab (درس‌های بعد: jitter) باید ماسک دوباره ساخته/کش شود",
        "کیفیت لبه به وضوح ماسک وابسته است؛ در اندازه‌های بزرگ محو می‌شود",
        "حافظه و آپلود بیشتر",
      ],
    },
    {
      name: "راه‌حل ب: تحلیلی در fragment shader برای گرد/مربع + تکسچر فقط برای تصویر",
      description:
        "هندسه‌ی نوک (چرخش و roundness) در vertex shader روی quad اعمال می‌شود. در fragment، فاصله تا مرکز (اقلیدسی یا چبیشف) تابع لبه (hardness) را می‌دهد. فقط نوک تصویری یک تکسچر R8 می‌خواند.",
      pros: ["هر dab می‌تواند roundness/angle/hardness متفاوت داشته باشد بدون ساخت ماسک", "لبه‌ی تیز در هر اندازه (anti-alias با `fwidth`)", "حافظه‌ی ناچیز"],
      cons: ["دو مسیر در شیدر (تحلیلی و تکسچر)", "نوک‌های ترکیبی جدید باید در شیدر نوشته شوند"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: هندسه‌ی واقعی (چندضلعی) برای هر نوک",
      description: "نوک مربعی/چندضلعی با رأس واقعی رسم شود و لبه را rasterizer بدهد.",
      pros: ["لبه‌ی دقیق بدون شیدر پیچیده"],
      cons: ["hardness (محوشدگی) با هندسه ممکن نیست", "نوک تصویری را نمی‌پوشاند"],
    },
  ],
  decision:
    "راه‌حل ب. چون درس‌های بعد (Shape Dynamics) roundness و angle را برای **هر dab** تغییر می‌دهند، ماسک ازپیش‌ساخته (الف) کش‌ناپذیر می‌شود. تحلیلی بودن هم لبه‌ی شفاف می‌دهد. برای تصویر ناچاریم از تکسچر استفاده کنیم. مرجع CPU همان فرمول را اجرا می‌کند تا تست‌پذیر بماند.",
  design: {
    text: [
      "**قرارداد مختصات (طراحی ما)**: محور y صفحه به پایین است. زاویه‌ی مثبت = چرخش **ساعت‌گرد روی صفحه**، به رادیان در Core و درجه در UI. مختصات محلی نوک: `x` در امتداد محور بلند (از -۱ تا ۱ = قطر)، `y` در امتداد محور کوتاه؛ هر دو نرمال به شعاع. ردیف اول تصویر نوک، بالای نوک است (`y = -۱`).",
      "**نگاشت پیکسل → مختصات محلی (فرمول)**: با `d = pixel − center`، `x = (cosθ·dx + sinθ·dy) / r` و `y = (−sinθ·dx + cosθ·dy) / (r·ρ)` که `r = قطر/۲` و `ρ = roundness`. سپس `flipX: x ← −x` و `flipY: y ← −y`. (در شیدر معکوس این کار در vertex انجام می‌شود: quad ابتدا در `(r, r·ρ)` مقیاس و سپس با θ چرخانده می‌شود.)",
      "**فاصله و لبه**: گرد `dist = √(x²+y²)`، مربع `dist = max(|x|,|y|)`. لبه: `soft = max(1 − hardness, w)` که `w` پهنای یک پیکسل در واحد نرمال است (`fwidth(dist)`؛ در CPU `۱٫۵ / (r·min(1,ρ))`) و `mask = smoothstep(clamp((1 − dist)/soft, 0, 1))`. بازه‌ها: hardness ∈ [0,1]، roundness ∈ [0٫۰۱, ۱]، angle ∈ (−∞,∞) رادیان. نوک تصویری: `mask = alpha(tip, (x+1)/2, (y+1)/2)` و hardness اثری ندارد (محدودیت امروز).",
      "**ترتیب در خط‌لوله و اثر متقابل**: `TipShape` با Order=۱۰۰ اول اجرا می‌شود: `dab.Angle += θ`، `dab.Roundness *= ρ`، `FlipX ^= fx`. مرحله‌های بعدی (Shape Dynamics، Order ۲۰۰) روی همین مقدارها اضافه/ضرب می‌کنند: یعنی angle/roundness پایه = مقدار «نوک» و jitter حول آن. **Spacing مستقل از roundness است** (بر پایه‌ی قطر محور بلند)؛ تصمیم ما: در برابر Photoshop (که در این مورد رفتارش بررسی نشد) ساده‌تر و قابل‌پیش‌بینی است. size پایه از درس ۲ و ۴ می‌آید و **قبل** از TipShape اعمال شده است.",
      "**Spacing**: فاصله‌ی dabها = `max(1px, قطر × spacing)`، `spacing ∈ [0٫۰۱, ۲]` (درس ۲). دو روش: (۱) کسری از قطر (انتخاب شد: نوک بزرگ‌تر ⇒ فاصله‌ی بزرگ‌تر ⇒ ظاهر پایدار)، (۲) فاصله‌ی ثابت پیکسلی (برای ابزارهای دقیق مفید است؛ تمرین ۳).",
      "**درون‌یابی (طراحی ما: Hermite علّی)**: برای پاره‌خط `P₁→P₂` با طول `L`: `P(t) = h₀₀P₁ + h₁₀·m₁ + h₀₁P₂ + h₁₁·m₂` که `m₁ = جهت پاره‌خط قبلی × L` و `m₂ = جهت این پاره‌خط × L`. منحنی از همه‌ی نمونه‌ها می‌گذرد، C¹ است (چون `m₂` هر پاره‌خط همان `m₁` بعدی است) و **بدون تأخیر** (نیازی به نمونه‌ی بعدی ندارد). نسخه‌ی Catmull–Rom کلاسیک نمونه‌ی بعدی را می‌خواهد ⇒ یک نمونه تأخیر و نیاز به flush در `End`؛ رد شد. هزینه: خمیدگی (overshoot) پس از پیچ تند؛ در تصویر دیده می‌شود.",
      "**CPU در برابر GPU (مقایسه)**: *CPU*: تست‌پذیر، یک تابع، ولی برای هر پیکسل هر dab اجرا می‌شود (~۱۰⁴–۱۰⁶ پیکسل/dab) و فقط برای تست و پیش‌نمایش به‌کار می‌رود. *GPU*: همان فرمول در fragment shader، موازی و با `fwidth` برای anti-alias دقیق. **انتخاب**: GPU برای رسم، CPU مرجع برای تست/تصویر. ریسک: اختلاف جزئی در لبه (پهنای anti-alias) بین دو پیاده‌سازی؛ در مرجع CPU تقریب `fwidth` است و **مقایسه‌ی پیکسل‌به‌پیکسل با GPU انجام نشده**.",
      "**کارایی**: هزینه‌ی fragment برای هر نوک ≈ یک `length` + `smoothstep`؛ نوک تصویری یک sample. quad به اندازه‌ی `(r, r·ρ)` است، پس نوک‌های باریک overdraw کمتری دارند. instance از ۴ به ۸ float رسید (۳۲ بایت/dab): ۱۰⁵ dab ≈ ۳٫۲ MB آپلود (اندازه‌گیری نشده).",
    ],
    diagram: r`
 Dab(pos, D, flow, θ, ρ, flipX, flipY)            TipShape (Order 100)
        │                                          angle += θ₀ ; roundness *= ρ₀ ; flip ^= f₀
        ▼
 Vertex shader:  local = corner · (r, r·ρ)  →  rotate(θ)  →  + pos
                 vLocal = corner · (±1, ±1)                      (flip)
        │
        ▼
 Fragment shader:  kind 0  dist = |vLocal|           ┐
                   kind 1  dist = max(|x|,|y|)       ├─► mask = smoothstep(edge(dist, hardness))
                   kind 2  mask = tex(tip, vLocal/2+½)┘
                   a = color.a · mask · flow  →  premultiplied → stroke buffer
`,
    diagramCaption: "هندسه در vertex، لبه در fragment؛ همان فرمول در TipMath (CPU) برای تست",
  },
  steps: [
    {
      title: "گام ۱ — مدل نوک: TipMask، TipShape و فرمول مرجع CPU",
      body: [
        "اول ریاضی با تست: `TipMath.Coverage` پوشش (۰ تا ۱) یک dab را در مرکز یک پیکسل می‌دهد. همین تابع مرجع شیدر است.",
        "`TipMask` ماسک آلفای بایتی تک‌کاناله است (تغییرناپذیر: در سازنده کپی می‌شود). `Sample` دو‌خطی با clamp لبه است. `FromFunction` برای ساخت نوک‌های رویه‌ای (ستاره، مثلث) و تست استفاده می‌شود؛ بعدها ساخت‌ماسک از «انتخاب» (درس ۲۱) هم همین را می‌سازد.",
        "`TipShape` یک `BrushParameter` است که به‌طور پیش‌فرض **روشن** است (نوک همیشه هست) و تنها مقدارهای پایه‌ی زاویه/roundness/flip را روی پیش‌نویس می‌نویسد.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Tip/TipMask.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Core.Brushes.Tip;

/// <summary>
/// Single-channel alpha image used as a brush tip. Row 0 is the TOP of the tip (local y = -1).
/// Immutable: the constructor copies the data.
/// </summary>
public sealed class TipMask
{
    private readonly byte[] _alpha;

    public int Width { get; }

    public int Height { get; }

    public TipMask(int width, int height, ReadOnlySpan<byte> alpha)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(width);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(height);
        if (alpha.Length != width * height)
            throw new ArgumentException($"Expected {width * height} bytes, got {alpha.Length}.", nameof(alpha));

        Width = width;
        Height = height;
        _alpha = alpha.ToArray();
    }

    public ReadOnlySpan<byte> Alpha => _alpha;

    /// <summary>A copy of the pixels (for GPU upload).</summary>
    public byte[] ToArray() => (byte[])_alpha.Clone();

    /// <summary>Bilinear sample, u and v in 0..1 over the whole image (texel centers at half-texels), clamped at the edges. Returns 0..1.</summary>
    public float Sample(float u, float v)
    {
        float x = u * Width - 0.5f;
        float y = v * Height - 0.5f;
        int x0 = (int)MathF.Floor(x);
        int y0 = (int)MathF.Floor(y);
        float fx = x - x0;
        float fy = y - y0;

        float top = float.Lerp(Texel(x0, y0), Texel(x0 + 1, y0), fx);
        float bottom = float.Lerp(Texel(x0, y0 + 1), Texel(x0 + 1, y0 + 1), fx);
        return float.Lerp(top, bottom, fy);
    }

    private float Texel(int x, int y) =>
        _alpha[Math.Clamp(y, 0, Height - 1) * Width + Math.Clamp(x, 0, Width - 1)] / 255f;

    /// <summary>Builds a square mask from f(x, y) in -1..1 (y = -1 is the top), result clamped to 0..1.</summary>
    public static TipMask FromFunction(int size, Func<float, float, float> alphaAt)
    {
        var data = new byte[size * size];
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                float nx = (x + 0.5f) / size * 2f - 1f;
                float ny = (y + 0.5f) / size * 2f - 1f;
                data[y * size + x] = (byte)MathF.Round(Math.Clamp(alphaAt(nx, ny), 0f, 1f) * 255f);
            }
        }
        return new TipMask(size, size, data);
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Tip/TipShape.cs",
          lang: "csharp",
          note: "نخستین پارامتر واقعی خط‌لوله؛ مقدارهای پایه‌ی نوک.",
          code: r`
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Tip;

public enum TipKind
{
    Round = 0,
    Square = 1,
    Image = 2,
}

public enum PathInterpolation
{
    /// <summary>Straight segments between pen samples.</summary>
    Linear,

    /// <summary>Causal Hermite curve through the samples (no latency).</summary>
    Smooth,
}

/// <summary>Base shape of the brush tip. Order 100: runs before every dynamics stage. Hardness, size and spacing live on BrushSettings.</summary>
public sealed class TipShape : BrushParameter<TipShape>
{
    public const float DegreesToRadians = MathF.PI / 180f;

    public override int Order => 100;

    /// <summary>The tip is always part of a brush, so this group starts enabled.</summary>
    public override bool Enabled { get; set; } = true;

    public TipKind Kind { get; set; } = TipKind.Round;

    /// <summary>Minor/major axis ratio, 0.01..1.</summary>
    public float Roundness
    {
        get;
        set => field = Math.Clamp(value, 0.01f, 1f);
    } = 1f;

    /// <summary>Base rotation in degrees (clockwise on screen). The UI shows degrees; Dab stores radians.</summary>
    public float AngleDegrees { get; set; }

    public bool FlipX { get; set; }

    public bool FlipY { get; set; }

    /// <summary>Used when Kind is Image. Immutable, so a shallow Clone is enough.</summary>
    public TipMask? Image { get; set; }

    public PathInterpolation Interpolation { get; set; } = PathInterpolation.Linear;

    /// <summary>Checkbox-friendly view of <see cref="Interpolation"/>.</summary>
    public bool SmoothPath
    {
        get => Interpolation == PathInterpolation.Smooth;
        set => Interpolation = value ? PathInterpolation.Smooth : PathInterpolation.Linear;
    }

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        dab.Angle += AngleDegrees * DegreesToRadians;
        dab.Roundness *= Roundness;
        dab.FlipX ^= FlipX;
        dab.FlipY ^= FlipY;
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Tip/TipMath.cs",
          lang: "csharp",
          note: "مرجع CPU. شیدر BrushRenderer همین فرمول است.",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Brushes.Tip;

/// <summary>CPU reference of the tip shader. Pure functions: easy to test.</summary>
public static class TipMath
{
    /// <summary>Maps a canvas pixel to tip-local coordinates: x along the major axis, y along the minor axis, both normalized to the radius.</summary>
    public static Vector2 ToLocal(in Dab dab, Vector2 pixel)
    {
        float radius = dab.Diameter * 0.5f;
        Vector2 d = pixel - dab.Position;
        float c = MathF.Cos(dab.Angle);
        float s = MathF.Sin(dab.Angle);

        float x = (c * d.X + s * d.Y) / radius;
        float y = (-s * d.X + c * d.Y) / (radius * dab.Roundness);
        if (dab.FlipX) x = -x;
        if (dab.FlipY) y = -y;
        return new Vector2(x, y);
    }

    /// <summary>Edge profile: 1 inside, 0 outside, smooth ramp of width max(1 - hardness, pixelWidth) just inside dist = 1.</summary>
    public static float Edge(float dist, float hardness, float pixelWidth)
    {
        float soft = MathF.Max(1f - hardness, pixelWidth);
        float t = Math.Clamp((1f - dist) / soft, 0f, 1f);
        return t * t * (3f - 2f * t);
    }

    /// <summary>Tip coverage 0..1 at the center of <paramref name="pixel"/> (before flow and color).</summary>
    public static float Coverage(in Dab dab, TipKind kind, float hardness, TipMask? image, Vector2 pixel)
    {
        Vector2 p = ToLocal(in dab, pixel);

        if (kind == TipKind.Image)
        {
            if (image is null || MathF.Abs(p.X) > 1f || MathF.Abs(p.Y) > 1f) return 0f;
            return image.Sample((p.X + 1f) * 0.5f, (p.Y + 1f) * 0.5f);
        }

        float dist = kind == TipKind.Square ? MathF.Max(MathF.Abs(p.X), MathF.Abs(p.Y)) : p.Length();
        float radius = dab.Diameter * 0.5f;
        float pixelWidth = 1.5f / (radius * MathF.Min(1f, dab.Roundness)); // CPU stand-in for 1.5 * fwidth(dist)
        return Edge(dist, hardness, pixelWidth);
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/Preview/CpuStrokeRaster.cs",
          lang: "csharp",
          note: "رسترایزر مرجع CPU: برای تست و تولید تصاویر. جایگزین GPU نیست.",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Preview;

/// <summary>Accumulates dabs into a float alpha buffer the same way the stroke buffer does (alpha "over", premultiplied color).</summary>
public sealed class CpuStrokeRaster
{
    private readonly float[] _alpha;

    public CpuStrokeRaster(int width, int height)
    {
        Width = width;
        Height = height;
        _alpha = new float[width * height];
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
        var canvas = new PixelRect(0, 0, Width, Height);

        foreach (Dab dab in dabs)
        {
            PixelRect rect = dab.Bounds.Intersect(canvas);
            if (rect.IsEmpty) continue;

            for (int y = rect.Y; y < rect.Y + rect.Height; y++)
            {
                for (int x = rect.X; x < rect.X + rect.Width; x++)
                {
                    float coverage = TipMath.Coverage(in dab, kind, brush.Hardness, image, new Vector2(x + 0.5f, y + 0.5f));
                    if (coverage <= 0f) continue;

                    float a = coverage * dab.Flow * brush.Color.W;
                    int i = y * Width + x;
                    _alpha[i] = AlphaMath.Over(a, _alpha[i]);
                }
            }
        }
    }

    /// <summary>Straight RGBA8 of the ink over an opaque background.</summary>
    public byte[] ToRgba(Vector3 background, Vector3 ink)
    {
        var rgba = new byte[Width * Height * 4];
        for (int i = 0; i < _alpha.Length; i++)
        {
            float a = _alpha[i];
            Vector3 c = background * (1f - a) + ink * a;
            rgba[i * 4 + 0] = (byte)MathF.Round(Math.Clamp(c.X, 0f, 1f) * 255f);
            rgba[i * 4 + 1] = (byte)MathF.Round(Math.Clamp(c.Y, 0f, 1f) * 255f);
            rgba[i * 4 + 2] = (byte)MathF.Round(Math.Clamp(c.Z, 0f, 1f) * 255f);
            rgba[i * 4 + 3] = 255;
        }
        return rgba;
    }
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/TipShapeTests.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class TipShapeTests
{
    private static readonly Vector2 Center = new(200, 200);

    // diameter 100 -> radius 50
    private static Dab D(float angle = 0f, float roundness = 1f) => new(Center, 100f, 1f, angle, roundness);

    private static float Cov(Dab d, float dx, float dy, TipKind kind = TipKind.Round, float hardness = 1f, TipMask? image = null) =>
        TipMath.Coverage(in d, kind, hardness, image, Center + new Vector2(dx, dy));

    [Fact]
    public void HardRoundTip_IsSolidInsideAndEmptyOutside()
    {
        Assert.Equal(1f, Cov(D(), 0, 0), 1e-4f);
        Assert.Equal(1f, Cov(D(), 25, 0), 1e-4f);
        Assert.Equal(0f, Cov(D(), 60, 0), 1e-4f);
    }

    [Fact]
    public void SoftRoundTip_FallsOffSmoothly()
    {
        Assert.Equal(1f, Cov(D(), 0, 0, hardness: 0f), 1e-4f);
        Assert.Equal(0.5f, Cov(D(), 25, 0, hardness: 0f), 1e-3f);   // smoothstep(0.5)
        Assert.True(Cov(D(), 40, 0, hardness: 0f) < Cov(D(), 25, 0, hardness: 0f));
    }

    [Fact]
    public void Roundness_ShrinksTheMinorAxis()
    {
        Dab flat = D(roundness: 0.5f);              // minor radius 25
        Assert.Equal(1f, Cov(flat, 30, 0), 1e-4f);  // along the major axis
        Assert.Equal(0f, Cov(flat, 0, 30), 1e-4f);  // beyond the minor radius
    }

    [Fact]
    public void Angle_RotatesClockwiseOnScreen()
    {
        Dab turned = D(angle: MathF.PI / 2f, roundness: 0.5f); // major axis now points down (+y)
        Assert.Equal(1f, Cov(turned, 0, 40), 1e-4f);
        Assert.Equal(0f, Cov(turned, 40, 0), 1e-4f);
    }

    [Fact]
    public void SquareTip_CoversTheCornerARoundTipMisses()
    {
        Assert.Equal(1f, Cov(D(), 45, 45, TipKind.Square), 1e-4f);
        Assert.Equal(0f, Cov(D(), 45, 45, TipKind.Round), 1e-4f);
    }

    [Fact]
    public void ImageTip_FlipXMirrorsTheMask()
    {
        TipMask left = TipMask.FromFunction(16, (x, _) => x < 0f ? 1f : 0f);
        Assert.Equal(1f, Cov(D(), -25, 0, TipKind.Image, image: left), 1e-3f);
        Assert.Equal(0f, Cov(D(), 25, 0, TipKind.Image, image: left), 1e-3f);

        Dab flipped = D() with { FlipX = true };
        Assert.Equal(0f, Cov(flipped, -25, 0, TipKind.Image, image: left), 1e-3f);
        Assert.Equal(1f, Cov(flipped, 25, 0, TipKind.Image, image: left), 1e-3f);
    }

    [Fact]
    public void ImageTip_RowZeroIsTheTop_AndAngleTurnsIt()
    {
        TipMask top = TipMask.FromFunction(16, (_, y) => y < 0f ? 1f : 0f);
        Assert.Equal(1f, Cov(D(), 0, -25, TipKind.Image, image: top), 1e-3f);
        Assert.Equal(0f, Cov(D(), 0, 25, TipKind.Image, image: top), 1e-3f);

        Dab upsideDown = D(angle: MathF.PI);
        Assert.Equal(1f, Cov(upsideDown, 0, 25, TipKind.Image, image: top), 1e-3f);
    }

    [Fact]
    public void ImageTip_WithoutMask_IsEmpty() => Assert.Equal(0f, Cov(D(), 0, 0, TipKind.Image));

    [Fact]
    public void Raster_AreaScalesWithRoundness_AndNotWithAngle()
    {
        static float Area(float angle, float roundness)
        {
            var brush = new BrushSettings { Hardness = 1f };
            var raster = new CpuStrokeRaster(100, 100);
            raster.Draw(brush, [new Dab(new Vector2(50, 50), 60f, 1f, angle, roundness)]);
            return raster.TotalAlpha();
        }

        float round = Area(0f, 1f);
        Assert.InRange(round, 0.88f * MathF.PI * 30 * 30, 1.02f * MathF.PI * 30 * 30); // edge ramp sits inside the radius
        Assert.InRange(Area(0f, 0.5f) / round, 0.45f, 0.55f);
        Assert.Equal(Area(0f, 0.5f), Area(0.7f, 0.5f), Area(0f, 0.5f) * 0.02f);
    }

    [Fact]
    public void TipShape_WritesBaseValues_AndMultipliesRoundness()
    {
        var tip = new TipShape { AngleDegrees = 90f, Roundness = 0.5f, FlipX = true };
        var draft = new DabDraft(Vector2.Zero, 10f, 1f) { Roundness = 0.8f };
        var context = new DabContext(new StrokePoint(Vector2.Zero), 0f, 0f, 0, new DabRandom(1));

        tip.Apply(ref draft, in context);

        Assert.Equal(MathF.PI / 2f, draft.Angle, 1e-5f);
        Assert.Equal(0.4f, draft.Roundness, 1e-5f);
        Assert.True(draft.FlipX);
        Assert.False(draft.FlipY);
    }

    [Fact]
    public void Interpolator_PutsTheTipOnEveryDab_AndSpacingIgnoresRoundness()
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f };
        TipShape tip = brush.Get<TipShape>();
        tip.Roundness = 0.4f;
        tip.AngleDegrees = 30f;

        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(Vector2.Zero, brush, dabs, 1);
        stroke.Extend(new Vector2(10, 0), brush, dabs);

        Assert.Equal(6, dabs.Count); // 0,2,...,10: same as a round brush
        Assert.All(dabs, d =>
        {
            Assert.Equal(0.4f, d.Roundness, 1e-5f);
            Assert.Equal(30f * TipShape.DegreesToRadians, d.Angle, 1e-5f);
        });
    }

    [Fact]
    public void TipMask_ValidatesItsData_AndSamplesBilinearly()
    {
        Assert.Throws<ArgumentException>(() => new TipMask(2, 2, new byte[3]));

        var gradient = new TipMask(2, 1, new byte[] { 0, 255 });
        Assert.Equal(0.5f, gradient.Sample(0.5f, 0.5f), 1e-4f); // halfway between the two texel centers
        Assert.Equal(1f, gradient.Sample(1f, 0.5f), 1e-4f);     // clamped at the edge
    }

    // ---- interpolation ----

    private static List<Dab> Run(BrushSettings brush, params Vector2[] path)
    {
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(path[0], brush, dabs, 1);
        for (int i = 1; i < path.Length; i++) stroke.Extend(path[i], brush, dabs);
        return dabs;
    }

    private static (BrushSettings Linear, BrushSettings Smooth) Pair()
    {
        var linear = new BrushSettings { Diameter = 20f, Spacing = 0.1f };
        BrushSettings smooth = linear.Clone();
        smooth.Get<TipShape>().Interpolation = PathInterpolation.Smooth;
        return (linear, smooth);
    }

    [Fact]
    public void SmoothPath_OnAStraightLine_EqualsLinear()
    {
        var (linear, smooth) = Pair();
        List<Dab> a = Run(linear, Vector2.Zero, new Vector2(31, 0));
        List<Dab> b = Run(smooth, Vector2.Zero, new Vector2(31, 0));

        Assert.Equal(a.Count, b.Count);
        for (int i = 0; i < a.Count; i++)
        {
            Assert.Equal(a[i].Position.X, b[i].Position.X, 1e-3f);
            Assert.Equal(a[i].Position.Y, b[i].Position.Y, 1e-3f);
        }
    }

    [Fact]
    public void SmoothPath_RoundsACorner_LinearStaysOnThePolyline()
    {
        var (linear, smooth) = Pair();
        List<Dab> a = Run(linear, Vector2.Zero, new Vector2(10, 0), new Vector2(10, 10));
        List<Dab> b = Run(smooth, Vector2.Zero, new Vector2(10, 0), new Vector2(10, 10));

        Assert.All(a, d => Assert.True(d.Position.X <= 10.001f));
        Assert.Contains(b, d => d.Position.X > 10.5f); // the curve bulges past the corner (max ~ +1.48 px)
    }

    [Fact]
    public void Hermite_PassesThroughItsEndpoints()
    {
        var p1 = new Vector2(3, 4);
        var p2 = new Vector2(13, 9);
        Assert.Equal(p1, PathSmoothing.Hermite(p1, new Vector2(5, 0), p2, new Vector2(0, 5), 0f));
        Assert.Equal(p2, PathSmoothing.Hermite(p1, new Vector2(5, 0), p2, new Vector2(0, 5), 1f));
    }
}
`,
        },
      ],
      figures: [
        {
          src: "figures/l07-hardness.png",
          alt: "قبل: نوک گرد با hardness=۱؛ بعد: hardness=۰٫۲",
          caption: "Hardness — چپ: ۱٫۰ (لبه‌ی تیز)، راست: ۰٫۲ (لبه‌ی نرم). خروجی مرجع CPU، نه عکس صفحه‌ی برنامه.",
        },
        {
          src: "figures/l07-square.png",
          alt: "قبل: نوک گرد؛ بعد: نوک مربع با زاویه ۳۰ درجه",
          caption: "نوع نوک — چپ: گرد، راست: مربع با angle=۳۰°.",
        },
      ],
      callouts: [
        {
          kind: "unverified",
          title: "مقایسه با Photoshop",
          text: "جهت مثبت زاویه، شکل دقیق لبه‌ی hardness و اثر متقابل roundness و spacing در Photoshop از مستندات Adobe استنباط نشده است (صفحه‌ی helpx با ابزار این محیط باز نشد). این‌ها «طراحی ما» هستند.",
        },
      ],
    },
    {
      title: "گام ۲ — درون‌یابی هموار علّی و بازنویسی StrokeInterpolator",
      body: [
        "برای حالت `Smooth`، هر پاره‌خط به قطعه‌های ≈۳ پیکسلی شکسته می‌شود (حداکثر ۶۴ قطعه)، روی منحنی Hermite نمونه می‌شود، و همان walker خطی قبلی روی این چندخطی dab می‌گذارد. بنابراین فاصله‌گذاری، جهت و مسافت (درس ۶) خودکار **روی منحنی** محاسبه می‌شوند.",
        "حالت `Linear` همان رفتار قبلی است. تست‌ها نشان می‌دهند روی خط راست دو حالت یکی‌اند و در پیچ، منحنی از گوشه عبور می‌کند.",
        "هشدار: `Smooth` مسیر را از نمونه‌های فعلی می‌سازد؛ در سرعت‌های خیلی کم (نمونه‌های نزدیک) تغییر جهت‌های نویزی بزرگ‌نمایی نمی‌شوند ولی در پیچ‌های تند با فاصله‌ی نمونه‌ی زیاد overshoot دارد (تا ~۱۵٪ طول پاره‌خط).",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/PathSmoothing.cs",
          lang: "csharp",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Brushes;

public static class PathSmoothing
{
    /// <summary>Cubic Hermite curve: passes through p1 (t = 0) and p2 (t = 1) with tangents m1 and m2 (position units per unit t).</summary>
    public static Vector2 Hermite(Vector2 p1, Vector2 m1, Vector2 p2, Vector2 m2, float t)
    {
        if (t <= 0f) return p1;
        if (t >= 1f) return p2;

        float t2 = t * t;
        float t3 = t2 * t;
        float h00 = 2f * t3 - 3f * t2 + 1f;
        float h10 = t3 - 2f * t2 + t;
        float h01 = -2f * t3 + 3f * t2;
        float h11 = t3 - t2;
        return h00 * p1 + h10 * m1 + h01 * p2 + h11 * m2;
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/StrokeInterpolator.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۶: Extend یا مستقیم (Walk) یا هموار (ExtendSmooth).",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

/// <summary>Converts sparse pointer samples into evenly spaced dabs (and runs them through the brush's parameter pipeline).</summary>
public sealed class StrokeInterpolator
{
    private const float SmoothStepLength = 3f; // px per sub-segment of a smoothed segment
    private const int MaxSmoothSteps = 64;

    private StrokePoint _last;
    private float _untilNextDab;
    private float _direction;   // radians; direction of the latest non-empty segment
    private float _distance;    // arc length from the stroke start to _last
    private long _index;        // next dab number
    private DabRandom _random;
    private Vector2 _previousDirection;
    private bool _hasPreviousDirection;

    public bool IsActive { get; private set; }

    /// <summary>Seed of the current (or last) stroke. Store it with the stroke to replay it exactly.</summary>
    public ulong Seed => _random.Seed;

    public void Begin(Vector2 start, BrushSettings brush, List<Dab> output, ulong? seed = null) =>
        Begin(new StrokePoint(start), brush, output, seed);

    public void Extend(Vector2 to, BrushSettings brush, List<Dab> output) =>
        Extend(new StrokePoint(to), brush, output);

    public void Begin(StrokePoint start, BrushSettings brush, List<Dab> output, ulong? seed = null)
    {
        IsActive = true;
        _last = start;
        _direction = 0f;
        _distance = 0f;
        _index = 0;
        _hasPreviousDirection = false;
        _random = new DabRandom(seed ?? (ulong)Random.Shared.NextInt64());

        float diameter = Emit(start, 0f, brush, output);
        _untilNextDab = brush.SpacingFor(diameter);
    }

    public void Extend(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;

        if (brush.Parameters.TryGet<TipShape>() is { Interpolation: PathInterpolation.Smooth })
            ExtendSmooth(to, brush, output);
        else
            Walk(to, brush, output);
    }

    public void End() => IsActive = false;

    /// <summary>Hermite curve from the last point to <paramref name="to"/>; the start tangent is the previous segment's direction.</summary>
    private void ExtendSmooth(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        StrokePoint from = _last;
        Vector2 chord = to.Position - from.Position;
        float length = chord.Length();
        if (length <= 1e-6f)
        {
            Walk(to, brush, output);
            return;
        }

        Vector2 current = chord / length;
        Vector2 previous = _hasPreviousDirection ? _previousDirection : current;
        int steps = Math.Clamp((int)MathF.Ceiling(length / SmoothStepLength), 1, MaxSmoothSteps);

        for (int i = 1; i <= steps; i++)
        {
            float t = i / (float)steps;
            StrokePoint sample = i == steps
                ? to
                : new StrokePoint(
                    PathSmoothing.Hermite(from.Position, previous * length, to.Position, current * length, t),
                    float.Lerp(from.Pressure, to.Pressure, t),
                    float.Lerp(from.Tilt, to.Tilt, t),
                    float.Lerp(from.Rotation, to.Rotation, t));
            Walk(sample, brush, output);
        }

        _previousDirection = current;
        _hasPreviousDirection = true;
    }

    /// <summary>Places dabs along the straight segment from the last point to <paramref name="to"/>.</summary>
    private void Walk(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        Vector2 delta = to.Position - _last.Position;
        float length = delta.Length();
        if (length <= 1e-6f)
        {
            _last = _last with { Pressure = to.Pressure, Tilt = to.Tilt, Rotation = to.Rotation };
            return;
        }

        Vector2 direction = delta / length;
        _direction = MathF.Atan2(delta.Y, delta.X);
        float travelled = 0f;

        while (length - travelled >= _untilNextDab)
        {
            travelled += _untilNextDab;
            float t = travelled / length;

            var point = new StrokePoint(
                _last.Position + direction * travelled,
                float.Lerp(_last.Pressure, to.Pressure, t),
                float.Lerp(_last.Tilt, to.Tilt, t),
                float.Lerp(_last.Rotation, to.Rotation, t));

            float diameter = Emit(point, _distance + travelled, brush, output);
            _untilNextDab = brush.SpacingFor(diameter);
        }

        _untilNextDab -= length - travelled;
        _distance += length;
        _last = to;
    }

    private float Emit(StrokePoint point, float distance, BrushSettings brush, List<Dab> output)
    {
        var context = new DabContext(point, _direction, distance, _index++, _random);
        return DabPipeline.Emit(brush, in context, output);
    }
}
`,
        },
      ],
      figures: [
        {
          src: "figures/l07-interpolation.png",
          alt: "قبل: مسیر زیگزاگ با درون‌یابی خطی؛ بعد: درون‌یابی هموار",
          caption: "درون‌یابی — چپ: خطی، راست: Hermite علّی؛ مسیر یکسان با ۷ نمونه.",
        },
        {
          src: "figures/l07-spacing.png",
          alt: "قبل: spacing=۰٫۱؛ بعد: spacing=۱٫۲",
          caption: "Spacing — چپ: ۰٫۱ (خط پیوسته)، راست: ۱٫۲ (مُهرهای جدا).",
        },
      ],
    },
    {
      title: "گام ۳ — شیدر و رندرر: چرخش، roundness، flip و نوک تصویری",
      body: [
        "`BrushRenderer` اکنون ۸ float برای هر dab می‌گیرد: `(x, y, diameter, flow)` و `(angle, roundness, flipX, flipY)`. quad در vertex shader به `(r, r·ρ)` مقیاس و با θ چرخانده می‌شود؛ `vLocal` همان مختصات محلی `TipMath` است.",
        "نوک تصویری: تکسچر R8 با فیلتر خطی و `ClampToEdge`. حتماً `UnpackAlignment = 1` بگذارید وگرنه عرض‌هایی که مضرب ۴ نیستند خراب آپلود می‌شوند. آپلود یک‌بار برای هر `TipMask` انجام و کش می‌شود (کلید: نمونه‌ی ماسک؛ ماسک تغییرناپذیر است).",
        "این فایل‌ها روی لینوکس فقط کامپایل شده‌اند؛ **روی GPU اجرا نشده‌اند**. بعد از اجرا اول بررسی کنید: جهت چرخش (ساعت‌گرد؟)، بالا/پایین بودن تصویر نوک و یکسان بودن لبه‌ها با تصاویر مرجع CPU.",
      ],
      files: [
        {
          path: "src/PaintApp.Rendering/BrushRenderer.cs",
          lang: "csharp",
          note: "تغییر: ۸ float برای هر dab؛ شیدرهای جدید؛ تکسچر نوک تصویری.",
          code: r`
using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Rendering;

/// <summary>Draws batches of dabs into a stroke buffer with instanced quads (analytic round/square tips, textured image tips).</summary>
public sealed class BrushRenderer : IDisposable
{
    private const int FloatsPerDab = 8; // x, y, diameter, flow | angle, roundness, flipX, flipY

    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // -1..1
        layout(location = 1) in vec4 aDab;      // x, y, diameter (canvas px), flow
        layout(location = 2) in vec4 aShape;    // angle (rad, clockwise on screen), roundness, flipX, flipY
        uniform vec2 uCanvas;
        out vec2 vLocal;
        out float vFlow;
        void main()
        {
            vec2 flip = vec2(aShape.z > 0.5 ? -1.0 : 1.0, aShape.w > 0.5 ? -1.0 : 1.0);
            vLocal = aCorner * flip;
            vFlow = aDab.w;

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
        uniform vec4 uColor;        // straight RGBA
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
            FragColor = vec4(uColor.rgb * a, a);        // premultiplied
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
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 4, VertexAttribPointerType.Float, false, stride, 0);
        GL.VertexAttribDivisor(1, 1);
        GL.EnableVertexAttribArray(2);
        GL.VertexAttribPointer(2, 4, VertexAttribPointerType.Float, false, stride, 4 * sizeof(float));
        GL.VertexAttribDivisor(2, 1);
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
            _scratch[o + 4] = dab.Angle;
            _scratch[o + 5] = dab.Roundness;
            _scratch[o + 6] = dab.FlipX ? 1f : 0f;
            _scratch[o + 7] = dab.FlipY ? 1f : 0f;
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
      figures: [
        {
          src: "figures/l07-roundness-angle.png",
          alt: "قبل: نوک گرد؛ بعد: roundness=۰٫۲۵ و angle=۴۰ درجه",
          caption: "Roundness و Angle — چپ: ۱٫۰ و ۰°، راست: ۰٫۲۵ و ۴۰° (قلم تخت).",
        },
      ],
      callouts: [
        {
          kind: "warn",
          title: "نکته‌ی GPU",
          text: "`GL.TexImage2D` با آرایه‌ی `byte[]` از سربار generic استفاده می‌کند و فقط در زمان ساخت تکسچر اجرا می‌شود. اگر تصویر نوک بسیار بزرگ (مثلاً ۲۰۴۸²) بگیرید، mipmap لازم می‌شود تا هنگام کوچک‌نمایی aliasing نبینید (تمرین ۲).",
        },
      ],
    },
    {
      title: "گام ۴ — UI: پنل Tip Shape، بارگذاری تصویر و ابزار تصاویر قبل/بعد",
      body: [
        "پنل فقط XAML + چند خط کد است چون `ParamSlider` و `ParameterPanel.Bind<TipShape>` (درس ۶) کار را می‌کنند. اسلایدر Spacing مستقیم به `Brush.Spacing` پنجره وصل است (`IBrushHost`).",
        "`TipMaskLoader`: اگر تصویر آلفا دارد از آن استفاده می‌کند؛ وگرنه «تیره = رنگ» (آلفا = ۲۵۵ − روشنایی). تصویر غیرمربع به مربع کشیده می‌شود؛ تصویر مربع بسازید یا roundness بدهید.",
        "`MainWindow.xaml` فقط یک‌بار تغییر می‌کند: ستون راست `BrushPanels`. درس‌های بعد فقط `BrushPanels.xaml` را ویرایش می‌کنند. (هر دو فایل WPF اجرا نشده‌اند.)",
        "ابزار `PaintApp.Preview` هر کلاسی با نام `Figures*` و ویژگی ایستای `All` را پیدا می‌کند و تصاویر «قبل | بعد» را با `CpuStrokeRaster` می‌سازد. افزودن تصویر جدید = یک فایل جدید، بدون تغییر `Program.cs`. اجرا: `node scripts/course.mjs figures 7`.",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/Panels/TipShapePanel.xaml",
          lang: "xaml",
          code: r`
<UserControl x:Class="PaintApp.Wpf.Panels.TipShapePanel"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             xmlns:c="clr-namespace:PaintApp.Wpf.Controls">
    <Border Background="#2A2A30" Padding="10" Margin="6" CornerRadius="6">
        <StackPanel TextElement.Foreground="White">
            <TextBlock Text="Brush Tip Shape" FontWeight="Bold" Margin="0,0,0,6" />
            <ComboBox x:Name="KindBox" SelectedItem="{Binding Kind, Mode=TwoWay}" Margin="0,0,0,4" />
            <Button Content="Load tip image..." Click="OnLoadImage" HorizontalAlignment="Left" Padding="8,2" Margin="0,0,0,6" />
            <c:ParamSlider Label="Roundness" Minimum="0.01" Maximum="1" Value="{Binding Roundness, Mode=TwoWay}" />
            <c:ParamSlider Label="Angle (deg)" Minimum="-180" Maximum="180" Value="{Binding AngleDegrees, Mode=TwoWay}" />
            <c:ParamSlider Label="Spacing" Minimum="0.01" Maximum="1.5"
                           Value="{Binding Brush.Spacing, Mode=TwoWay, RelativeSource={RelativeSource AncestorType=Window}}" />
            <StackPanel Orientation="Horizontal" Margin="0,4,0,0">
                <CheckBox Content="Flip X" IsChecked="{Binding FlipX}" Margin="0,0,12,0" Foreground="White" />
                <CheckBox Content="Flip Y" IsChecked="{Binding FlipY}" Margin="0,0,12,0" Foreground="White" />
                <CheckBox Content="Smooth path" IsChecked="{Binding SmoothPath}" Foreground="White" />
            </StackPanel>
        </StackPanel>
    </Border>
</UserControl>
`,
        },
        {
          path: "src/PaintApp.Wpf/Panels/TipShapePanel.xaml.cs",
          lang: "csharp",
          code: r`
using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Wpf.Panels;

public partial class TipShapePanel : UserControl
{
    public TipShapePanel()
    {
        InitializeComponent();
        KindBox.ItemsSource = Enum.GetValues<TipKind>();
        ParameterPanel.Bind<TipShape>(this);
    }

    private void OnLoadImage(object sender, RoutedEventArgs e)
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = "Images|*.png;*.jpg;*.jpeg;*.bmp" };
        if (dialog.ShowDialog() != true || DataContext is not TipShape tip) return;

        tip.Image = TipMaskLoader.Load(dialog.FileName, 128);
        KindBox.SelectedItem = TipKind.Image; // updates tip.Kind through the binding
    }
}
`,
        },
        {
          path: "src/PaintApp.Wpf/TipMaskLoader.cs",
          lang: "csharp",
          code: r`
using System.Windows.Media;
using System.Windows.Media.Imaging;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Wpf;

public static class TipMaskLoader
{
    /// <summary>Loads an image as a tip: uses its alpha if it has transparency, otherwise dark = ink (alpha = 255 - luminance).</summary>
    public static TipMask Load(string path, int decodeWidth)
    {
        var source = new BitmapImage();
        source.BeginInit();
        source.UriSource = new Uri(path);
        source.DecodePixelWidth = decodeWidth;
        source.CacheOption = BitmapCacheOption.OnLoad;
        source.EndInit();

        var bgra = new FormatConvertedBitmap(source, PixelFormats.Bgra32, null, 0);
        int width = bgra.PixelWidth;
        int height = bgra.PixelHeight;
        var pixels = new byte[width * height * 4];
        bgra.CopyPixels(pixels, width * 4, 0);

        bool hasAlpha = false;
        for (int i = 3; i < pixels.Length; i += 4)
        {
            if (pixels[i] < 255) { hasAlpha = true; break; }
        }

        var alpha = new byte[width * height];
        for (int i = 0; i < alpha.Length; i++)
        {
            byte b = pixels[i * 4], g = pixels[i * 4 + 1], r = pixels[i * 4 + 2], a = pixels[i * 4 + 3];
            alpha[i] = hasAlpha ? a : (byte)(255 - (0.2126f * r + 0.7152f * g + 0.0722f * b));
        }
        return new TipMask(width, height, alpha);
    }
}
`,
        },
        {
          path: "src/PaintApp.Wpf/Panels/BrushPanels.xaml",
          lang: "xaml",
          note: "فهرست پنل‌ها؛ هر درس بعدی یک خط به آن اضافه می‌کند.",
          code: r`
<UserControl x:Class="PaintApp.Wpf.Panels.BrushPanels"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             xmlns:p="clr-namespace:PaintApp.Wpf.Panels">
    <StackPanel>
        <p:TipShapePanel />
    </StackPanel>
</UserControl>
`,
        },
        {
          path: "src/PaintApp.Wpf/Panels/BrushPanels.xaml.cs",
          lang: "csharp",
          code: r`
using System.Windows.Controls;

namespace PaintApp.Wpf.Panels;

public partial class BrushPanels : UserControl
{
    public BrushPanels() => InitializeComponent();
}
`,
        },
        {
          path: "src/PaintApp.Wpf/MainWindow.xaml",
          lang: "xaml",
          note: "تغییر: ستون راست با BrushPanels. بقیه مثل درس ۵.",
          code: r`
<Window x:Class="PaintApp.Wpf.MainWindow"
        xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:gl="clr-namespace:OpenTK.Wpf;assembly=GLWpfControl"
        xmlns:p="clr-namespace:PaintApp.Wpf.Panels"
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

        <ScrollViewer DockPanel.Dock="Right" Width="320" VerticalScrollBarVisibility="Auto" Background="#202024">
            <p:BrushPanels />
        </ScrollViewer>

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
          path: "tools/PaintApp.Preview/PaintApp.Preview.csproj",
          lang: "xml",
          code: r`
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <RootNamespace>PaintApp.Preview</RootNamespace>
  </PropertyGroup>
  <ItemGroup>
    <ProjectReference Include="..\..\src\PaintApp.Core\PaintApp.Core.csproj" />
  </ItemGroup>
</Project>
`,
        },
        {
          path: "tools/PaintApp.Preview/Program.cs",
          lang: "csharp",
          note: "کشف خودکار Figures* با reflection؛ برای تصویر جدید این فایل را عوض نکنید.",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Preview;

namespace PaintApp.Preview;

/// <summary>One before/after picture: the same stroke path drawn with two brushes (CPU reference renderer).</summary>
public sealed record Figure(string Name, BrushSettings Before, BrushSettings After, Vector2[] Path, ulong Seed = 1);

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
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(figure.Path[0], brush, dabs, figure.Seed);
        for (int i = 1; i < figure.Path.Length; i++) stroke.Extend(figure.Path[i], brush, dabs);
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
          path: "tools/PaintApp.Preview/PngWriter.cs",
          lang: "csharp",
          code: r`
using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;

namespace PaintApp.Preview;

/// <summary>Minimal 8-bit RGBA PNG encoder (no external packages): signature, IHDR, one IDAT (zlib), IEND.</summary>
internal static class PngWriter
{
    private static readonly uint[] CrcTable = BuildTable();

    public static void Write(string path, int width, int height, byte[] rgba)
    {
        using FileStream file = File.Create(path);
        file.Write([137, 80, 78, 71, 13, 10, 26, 10]);

        var header = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(0, 4), width);
        BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(4, 4), height);
        header[8] = 8; // bit depth
        header[9] = 6; // color type: RGBA
        WriteChunk(file, "IHDR", header);

        using var raw = new MemoryStream();
        using (var zlib = new ZLibStream(raw, CompressionLevel.Optimal, leaveOpen: true))
        {
            for (int y = 0; y < height; y++)
            {
                zlib.WriteByte(0); // filter: none
                zlib.Write(rgba, y * width * 4, width * 4);
            }
        }
        WriteChunk(file, "IDAT", raw.ToArray());
        WriteChunk(file, "IEND", []);
    }

    private static void WriteChunk(Stream stream, string type, byte[] data)
    {
        byte[] typeBytes = Encoding.ASCII.GetBytes(type);
        Span<byte> number = stackalloc byte[4];

        BinaryPrimitives.WriteInt32BigEndian(number, data.Length);
        stream.Write(number);
        stream.Write(typeBytes);
        stream.Write(data);

        uint crc = 0xFFFFFFFFu;
        foreach (byte b in typeBytes) crc = CrcTable[(crc ^ b) & 0xFF] ^ (crc >> 8);
        foreach (byte b in data) crc = CrcTable[(crc ^ b) & 0xFF] ^ (crc >> 8);
        BinaryPrimitives.WriteUInt32BigEndian(number, ~crc);
        stream.Write(number);
    }

    private static uint[] BuildTable()
    {
        var table = new uint[256];
        for (uint n = 0; n < 256; n++)
        {
            uint c = n;
            for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
            table[n] = c;
        }
        return table;
    }
}
`,
        },
        {
          path: "tools/PaintApp.Preview/Figures07.cs",
          lang: "csharp",
          note: "تصاویر درس ۷. هر درس یک فایل FiguresNN.cs اضافه می‌کند.",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Preview;

public static class Figures07
{
    private static BrushSettings Brush(float diameter, float spacing, float hardness, Action<TipShape>? tip = null)
    {
        var brush = new BrushSettings { Diameter = diameter, Spacing = spacing, Hardness = hardness };
        tip?.Invoke(brush.Get<TipShape>());
        return brush;
    }

    private static readonly TipMask Star = TipMask.FromFunction(64, (x, y) =>
    {
        float angle = MathF.Atan2(y, x);
        float limit = 0.58f + 0.38f * MathF.Cos(5f * angle);
        return (limit - MathF.Sqrt(x * x + y * y)) / 0.08f;
    });

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l07-hardness", Brush(30, 0.08f, 1f), Brush(30, 0.08f, 0.2f), Paths.Wave());

            yield return new Figure("l07-square",
                Brush(30, 0.06f, 1f),
                Brush(30, 0.06f, 1f, t => { t.Kind = TipKind.Square; t.AngleDegrees = 30f; }),
                Paths.Wave());

            yield return new Figure("l07-roundness-angle",
                Brush(34, 0.05f, 1f),
                Brush(34, 0.05f, 1f, t => { t.Roundness = 0.25f; t.AngleDegrees = 40f; }),
                Paths.Wave());

            yield return new Figure("l07-spacing", Brush(24, 0.1f, 1f), Brush(24, 1.2f, 1f), Paths.Wave());

            yield return new Figure("l07-interpolation",
                Brush(14, 0.05f, 1f),
                Brush(14, 0.05f, 1f, t => t.SmoothPath = true),
                Paths.Zigzag());

            yield return new Figure("l07-image-tip",
                Brush(34, 1.1f, 1f),
                Brush(34, 1.1f, 1f, t => { t.Kind = TipKind.Image; t.Image = Star; }),
                Paths.Wave());

            TipMask arrow = TipMask.FromFunction(64, (x, y) => (0.8f - x) / 1.6f * 0.8f - MathF.Abs(y) > 0f && x > -0.8f && x < 0.8f ? 1f : 0f);
            yield return new Figure("l07-flip",
                Brush(30, 1.2f, 1f, t => { t.Kind = TipKind.Image; t.Image = arrow; }),
                Brush(30, 1.2f, 1f, t => { t.Kind = TipKind.Image; t.Image = arrow; t.FlipX = true; }),
                Paths.Wave(amplitude: 0f));
        }
    }
}
`,
        },
        {
          path: "PaintApp.slnx",
          lang: "xml",
          note: "تغییر: پوشه‌ی tools.",
          code: r`
<Solution>
  <Folder Name="/src/">
    <Project Path="src/PaintApp.Core/PaintApp.Core.csproj" />
    <Project Path="src/PaintApp.Rendering/PaintApp.Rendering.csproj" />
    <Project Path="src/PaintApp.Wpf/PaintApp.Wpf.csproj" />
  </Folder>
  <Folder Name="/tools/">
    <Project Path="tools/PaintApp.Preview/PaintApp.Preview.csproj" />
  </Folder>
  <Folder Name="/tests/">
    <Project Path="tests/PaintApp.Core.Tests/PaintApp.Core.Tests.csproj" />
  </Folder>
</Solution>
`,
        },
      ],
      figures: [
        {
          src: "figures/l07-image-tip.png",
          alt: "قبل: نوک گرد با spacing=۱٫۱؛ بعد: نوک تصویری ستاره",
          caption: "نوک تصویری — چپ: گرد، راست: ماسک ستاره (رویه‌ای؛ ساخته‌شده با `TipMask.FromFunction`).",
        },
        {
          src: "figures/l07-flip.png",
          alt: "قبل: مثلث رو به راست؛ بعد: با FlipX رو به چپ",
          caption: "Flip X — چپ: بدون flip (فلش رو به راست)، راست: `FlipX` (رو به چپ).",
        },
      ],
    },
  ],
  changes: [
    "جدید (Core): `TipMask`، `TipShape` (+ `TipKind`، `PathInterpolation`)، `TipMath`، `PathSmoothing`، `CpuStrokeRaster`.",
    "تغییر (Core): `StrokeInterpolator` (Walk/ExtendSmooth).",
    "تغییر (Rendering): `BrushRenderer` (۸ float، شیدرهای چرخش/roundness/flip/تصویر، تکسچر R8).",
    "جدید (Wpf): `TipShapePanel`، `BrushPanels`، `TipMaskLoader`؛ تغییر: `MainWindow.xaml` (ستون راست).",
    "جدید (ابزار): پروژه‌ی `tools/PaintApp.Preview` (تولید تصاویر قبل/بعد، PNG بدون بسته‌ی خارجی) و `PaintApp.slnx` به‌روز.",
    "جدید (تست): `TipShapeTests` (۱۵).",
    "بدون تغییر: خط‌لوله‌ی درس ۶، `StrokePainter`، Undo، `MainWindow.xaml.cs`.",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) Roundness=۰٫۲۵ و Angle=۴۰: باید قلم تخت دیده شود؛ با تغییر Angle ساعت‌گرد بچرخد.",
      "نوک مربع، hardness=۱: گوشه‌ها تیز؛ با hardness کم گوشه‌ها نرم می‌شوند.",
      "بارگذاری یک تصویر مشکی روی سفید: رنگ فقط جای مشکی بیفتد؛ تصویر بالا/پایین نشود.",
      "Spacing=۱٫۲: مهرهای جدا؛ Smooth path را روشن/خاموش کنید و با ماوس ضربه‌ی تند بزنید.",
      "تصاویر `public/figures/l07-*.png` را با خروجی GPU مقایسه کنید (لبه‌ها باید مشابه باشند، نه لزوماً یکسان).",
    ],
    automated: [
      "TipShapeTests (۱۵): پوشش گرد سخت/نرم، roundness، جهت زاویه، مربع در برابر گرد، flip و جهت ردیف صفر تصویر، تصویر بدون ماسک، مساحت رسترایزر (نسبت roundness و استقلال از زاویه)، `TipShape.Apply`، `Interpolator`، `TipMask`، Hermite (خط راست = خطی، گوشه‌ی گرد، عبور از انتهاها).",
      "۵۹ تست قبلی (درس ۱ تا ۶) بدون تغییر.",
      "تست GPU ندارد: پیشنهاد در درس ۲۶ (پنجره‌ی مخفی + مقایسه با `CpuStrokeRaster`).",
    ],
    commonErrors: [
      {
        error: "تصویر نوک وارونه (بالا/پایین) رسم می‌شود",
        cause: "ردیف صفر تصویر را بالا فرض کرده‌ایم؛ منبع تصویر یا upload ممکن است برعکس باشد.",
        fix: "در `TipMaskLoader` ردیف‌ها را بالا→پایین نگه دارید (WPF همین‌طور می‌دهد) و در شیدر `vLocal*0.5+0.5` را بدون وارونه‌سازی به‌کار ببرید.",
      },
      {
        error: "نوک تصویری سایه‌دار/مورب خوانده می‌شود",
        cause: "`UnpackAlignment` روی ۴ مانده و عرض تصویر مضرب ۴ نیست.",
        fix: "قبل از `TexImage2D` برای R8 مقدار ۱ بگذارید (در کد هست).",
      },
      {
        error: "لبه‌ی نوک مربع در حالت hardness=۱ دندانه‌دار است",
        cause: "`fwidth` در لبه‌ی quad ناپایدار است یا quad به اندازه‌ی کافی بزرگ نیست.",
        fix: "حاشیه‌ی ۱ پیکسل در `Dab.Bounds` را حفظ کنید؛ اگر باز دیدید، ضریب `1.5` را به `2.0` ببرید.",
      },
      {
        error: "خمیدگی (overshoot) زیاد در پیچ تند با Smooth path",
        cause: "نمونه‌های دور از هم و تغییر جهت ناگهانی؛ مماس‌ها به طول پاره‌خط مقیاس شده‌اند.",
        fix: "مماس را کوچک‌تر کنید (مثلاً ×۰٫۵) یا حالت Linear را برای نمونه‌های دور استفاده کنید (تمرین ۴).",
      },
      {
        error: "`tools/PaintApp.Preview` تصویری نمی‌سازد (۰ figures)",
        cause: "نام کلاس با `Figures` شروع نمی‌شود یا `All` ویژگی ایستا (public static) نیست.",
        fix: "قرارداد: `public static class FiguresNN { public static IEnumerable<Figure> All { get; } }`.",
      },
    ],
    debug: [
      "برای مقایسه‌ی CPU/GPU: همان dabها را به `CpuStrokeRaster` بدهید و به PNG بنویسید، و با اسکرین‌شات بوم GPU کنار هم ببینید.",
      "در شیدر موقتاً `FragColor = vec4(vLocal * 0.5 + 0.5, 0, 1)` بگذارید تا جهت مختصات محلی (چرخش/flip) را مستقیم ببینید.",
    ],
  },
  projectManagement: {
    title: "تصمیم‌های ثبت‌شده و ردیابی پارامترها",
    points: [
      "**ADR-0004**: «شیدر تحلیلی برای گرد/مربع، تکسچر فقط برای تصویر» (دلیل: jitter هر dab).",
      "**قرارداد جهت زاویه** (ساعت‌گرد روی صفحه) را در README و در مستندات `Dab` بنویسید؛ تغییرش بعداً فایل‌های پریست را می‌شکند (نسخه‌ی قالب).",
      "**جدول وضعیت پارامترها** را در HANDOFF هر درس به‌روز کنید (طراحی شده / کد+تست CPU / GPU آزمایش‌نشده).",
      "**Definition of Done برای هر پارامتر**: تعریف + فرمول + بازه + ترتیب + تست + تصویر قبل/بعد (از `Figures*`).",
      "**ریسک**: مرجع CPU و شیدر دو پیاده‌سازی‌اند و می‌توانند از هم دور شوند؛ تا تست مقایسه‌ی GPU نیامده، هر تغییر شیدر را باید با تصویر تأیید کرد.",
    ],
    example: {
      path: "commands/07-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/7-tip-shape
git add -A && git commit -m "test: tip coverage, raster area, hermite"
git add -A && git commit -m "feat(core): TipMask, TipShape, TipMath, CpuStrokeRaster, smooth path"
git add -A && git commit -m "feat(rendering): rotated/elliptic/image tips in BrushRenderer"
git add -A && git commit -m "feat(wpf): Tip Shape panel; tools: figure generator"
git commit --allow-empty -m "docs: ADR-0004 analytic tips; angle convention"
node scripts/course.mjs figures 7
git tag lesson-07
`,
    },
  },
  exercises: [
    {
      q: "چرا `Dab.Bounds` برای نوک باریک و چرخیده هنوز یک دایره‌ی کامل است و این چه هزینه‌ای دارد؟",
      answer:
        "برای هر زاویه، نوک داخل دایره‌ای به قطر محور بلند می‌ماند؛ پس Bounds همیشه محافظه‌کار و صحیح است. هزینه: dirty rect (Undo) و scissor بزرگ‌تر از لازم برای نوک‌های باریک. بهینه‌سازی (درس ۲۶): bounding box چرخیده با `|r·cosθ| + |r·ρ·sinθ|`.",
    },
    {
      q: "برای ماسک‌های بزرگ mipmap بسازید.",
      hint: "`GL.GenerateMipmap` و `TextureMinFilter.LinearMipmapLinear`.",
      answer: "بعد از `TexImage2D` فراخوانی `GL.GenerateMipmap(GenerateMipmapTarget.Texture2D)` و تغییر فیلتر کوچک‌نمایی. آزمایش نشده است.",
      answerCode: r`
// آزمایش نشده
GL.GenerateMipmap(GenerateMipmapTarget.Texture2D);
GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
`,
    },
    {
      q: "گزینه‌ی «spacing ثابت پیکسلی» را اضافه کنید (فاصله‌ی ثابت صرف‌نظر از قطر).",
      answer:
        "ساده‌ترین راه: یک پرچم `FixedSpacingPixels` در `BrushSettings` و تغییر `SpacingFor(diameter)` تا `max(1, FixedSpacingPixels)` را بدهد. چون موتور `SpacingFor` را فقط از همین‌جا می‌خواند، `StrokeInterpolator` عوض نمی‌شود. (کامپایل نشده.)",
      answerCode: r`
public float? FixedSpacingPixels { get; set; }
public float SpacingFor(float diameter) =>
    MathF.Max(1f, FixedSpacingPixels ?? diameter * Spacing);
`,
    },
    {
      q: "مماس‌های Hermite را با ضریب κ کوچک کنید و اثرش بر overshoot را با تست بسنجید.",
      answer:
        "ضریب κ∈(0,1] را در `previous * length * κ` و `current * length * κ` ضرب کنید. برای κ=۰ منحنی به خط مستقیم میل می‌کند؛ با κ=۰٫۵ بیشینه‌ی انحراف در تست گوشه‌ی ۱۰×۱۰ از ≈۱٫۴۸ به ≈۰٫۷۴ px می‌رسد (محاسبه‌ی دستی `κ·4/27·L`؛ اجرا نشده).",
    },
  ],
  resources: [
    {
      title: "Photoshop — Brush Tip Shape options (راهنمای Adobe؛ صفحه با ابزار این محیط باز نشد)",
      url: "https://helpx.adobe.com/photoshop/using/brush-settings.html",
      kind: "official",
      verified: false,
    },
    {
      title: "Hermite spline — Wikipedia (فرمول توابع پایه)",
      url: "https://en.wikipedia.org/wiki/Cubic_Hermite_spline",
      kind: "community",
      verified: false,
    },
    { title: "OpenGL Wiki — Pixel Transfer (UNPACK_ALIGNMENT)", url: "https://www.khronos.org/opengl/wiki/Pixel_Transfer", kind: "official", verified: false },
    { title: "OpenTK — Learn OpenTK", url: "https://opentk.net/learn/index.html", kind: "official", verified: true },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "از collection expressionها و `ArgumentOutOfRangeException.ThrowIfNegativeOrZero` استفاده شد که از .NET 8 هستند؛ قابلیت تازه‌ی .NET 10/11 لازم نبود.",
};
