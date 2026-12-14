import type { Lesson } from "../types";

const r = String.raw;

export const lesson06: Lesson = {
  id: "06-brush-engine",
  order: 6,
  title: "معماری انجین براش (Refactor)",
  subtitle: "Dab غنی‌تر، زمینه‌ی ضربه، تصادفی‌ی seedدار و خط‌لوله‌ی پارامترهای افزودنی",
  minutes: 90,
  tags: ["refactor", "pipeline", "seed", "DabRandom", "IBrushParameter", "extensibility", "tests"],
  problem: {
    story: [
      "قبل از نوشتن هر پارامتر براش، طبق قرارداد دوره معماری فعلی را با فهرست پارامترهای ۱۰ گروه سنجیدیم. نتیجه‌ی ممیزی (درس‌های ۱ تا ۵ در برابر نقشه‌ی انجین):",
      "**۱) شکل نوک**: `Dab` فقط `Position/Diameter/Flow` دارد؛ زاویه، roundness و flip ندارد ❌. `Hardness` و `Spacing` هستند ✅. نوک تصویری/مربعی ❌. درون‌یابی فقط خطی است ⚠️.",
      "**۲ و ۳) Shape Dynamics و منبع کنترل**: فقط «فشار → اندازه/فلو» با یک منحنی gamma هست و در `BrushSettings` سخت‌کد شده ⚠️. `StrokePoint` فقط فشار دارد (tilt/rotation ❌)، جهت حرکت و فاصله‌ی طی‌شده (fade) به پارامترها نمی‌رسد ❌.",
      "**۴ تا ۸) Scattering، Transfer، Color، Texture، Dual**: هیچ‌کدام جایی ندارند ❌. به‌ویژه: (الف) هیچ منبع تصادفی قطعی (seedدار) وجود ندارد؛ (ب) مرحله‌ی مرکزی ثابت است و هر پارامتر جدید یعنی ویرایش `BrushSettings` و `StrokeInterpolator`؛ (پ) یک نقطه فقط یک dab می‌سازد، در حالی‌که Scatter→Count چند dab می‌خواهد.",
      "**۹ و ۱۰) سایر و پریست**: smoothing/symmetry/pose نیاز به نقطه‌ی الحاق قبل و بعد از `StrokeInterpolator` دارند. پریست یعنی خواندن/نوشتن *همه‌ی* پارامترها بدون دانستن نوعشان؛ با `BrushSettings` تخت ناممکن است.",
      "نتیجه: معماری فعلی از همه‌ی پارامترها **پشتیبانی نمی‌کند**؛ طبق قاعده، اول یک درس refactor می‌نویسیم. هدف: بعد از این درس، افزودن یک پارامتر = نوشتن یک کلاس (و یک خط UI)، نه بازنویسی انجین.",
    ],
    goals: [
      "`StrokePoint` با tilt و rotation؛ `Dab` با angle/roundness/flip (پیش‌فرض‌ها طوری که کدهای قبلی نشکنند).",
      "منبع تصادفی **قطعی و بدون حالت** (counter-based): نتیجه به seed، شماره‌ی dab، شماره‌ی نسخه (copy) و نام کانال وابسته است، نه به ترتیب فراخوانی.",
      "زمینه‌ی dab (`DabContext`): جهت حرکت، مسافت طی‌شده، شاخص dab، seed.",
      "خط‌لوله‌ی `IBrushParameter`: هر پارامتر یک کلاس با `Order`، `Enabled` و `Apply`؛ پشتیبانی چند dab برای یک نقطه (Count).",
      "زیرساخت UI: `ParamSlider` و اتصال پنل هر پارامتر به براش فعلی بدون ویرایش `MainWindow.xaml.cs`.",
      "همه‌ی ۴۱ تست قبلی بدون تغییر سبز بمانند (refactor یعنی رفتار ثابت).",
    ],
  },
  prerequisites: ["درس ۱ تا ۵", "آشنایی با `record struct` و اینترفیس در C#", "درس ۴ (فشار) و ۵ (flow)"],
  solutions: [
    {
      name: "راه‌حل الف: فیلد جدید در BrushSettings و if در StrokeInterpolator برای هر پارامتر",
      description: "ادامه‌ی روند فعلی: هر ویژگی یک property روی `BrushSettings` و چند خط در `Extend`.",
      pros: ["ساده و بدون انتزاع", "کم‌ترین کد برای ۲–۳ پارامتر"],
      cons: [
        "با ~۶۰ پارامتر `BrushSettings` و `StrokeInterpolator` به فایل‌های هزار خطی تبدیل می‌شوند",
        "ترتیب اعمال پارامترها پنهان در if‌هاست؛ تست ترتیب سخت است",
        "پریست و UI باید برای هر پارامتر دستی نوشته شوند",
      ],
    },
    {
      name: "راه‌حل ب: خط‌لوله‌ی کلاس‌های پارامتر (IBrushParameter) + تصادفی counter-based",
      description:
        "هر گروه پارامتر یک کلاس کوچک است که یک `DabDraft` را تغییر می‌دهد. موتور فقط حلقه‌ی «ساخت پیش‌نویس → اجرای مرحله‌ها به ترتیب `Order` → تبدیل به Dab» است. تصادفی با تابع hash روی (seed, index, copy, channel) محاسبه می‌شود.",
      pros: [
        "افزودن پارامتر = یک کلاس؛ موتور تغییر نمی‌کند (با تست ثابت می‌شود)",
        "ترتیب صریح (`Order`) و قابل‌تست",
        "تصادفی‌ی بدون حالت ⇒ تکرارپذیر، مستقل از ترتیب فراخوانی، و قابل‌انتقال به GPU",
        "کلاس‌ها یک فهرست‌اند ⇒ پریست و UI می‌توانند روی همه یکسان کار کنند",
      ],
      cons: ["یک لایه‌ی انتزاع (اینترفیس) و `virtual call` برای هر مرحله در هر dab", "dabهای هر نقطه باید از `DabDraft` عبور کنند (کپی struct)"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: انجین داده‌محور (جدول پارامترها با نام + lambda/دلیگیت ثبت‌شده)",
      description: "هر پارامتر در یک رجیستری رشته‌ای ثبت شود (`Register(\"size.jitter\", float)`) و مقدارها در یک `Dictionary<string, float>` باشند.",
      pros: ["پریست/UI خودکار", "افزودن پارامتر در زمان اجرا (پلاگین)"],
      cons: ["امنیت نوع و کامپایل‌تایم را از دست می‌دهیم", "جست‌وجوی رشته‌ای در حلقه‌ی داغ", "اشکال‌زدایی سخت‌تر"],
    },
  ],
  decision:
    "راه‌حل ب. تعادل بین امنیت نوع، سرعت و افزونگی. «Dictionary رشته‌ای» (ج) را برای لایه‌ی پریست (درس ۱۶) نگه می‌داریم، یعنی سریال‌سازی از روی خصوصیات کلاس‌ها، نه رجیستری در حلقه‌ی داغ. هزینه‌ی `virtual call` در مقابل رسم GPU ناچیز است (تمرین ۲ این را می‌سنجد).",
  design: {
    text: [
      "**جریان داده**: نمونه‌ی قلم (`StrokePoint`) → `StrokeInterpolator` (فاصله‌گذاری، جهت، مسافت، شماره‌ی dab) → `DabPipeline.Emit` → یک یا چند `Dab` → `BrushRenderer`. پایه (اندازه/فلو از فشار، درس ۴ و ۵) همان است؛ مرحله‌های `ParameterSet` روی نتیجه‌ی پایه اعمال می‌شوند.",
      "**تصادفی (طراحی ما)**: `u = DabRandom.Value(index, copy, channel) ∈ [0, 1)` که با سه بار اعمال تابع پایانی SplitMix64 روی ترکیب (seed، index، copy، channel) ساخته می‌شود. ۲۴ بیت بالای hash به float تبدیل می‌شود: `u = (h >> 40) / 2²⁴`. بدون حالت است، یعنی `Value` با همین ورودی همیشه همین عدد را می‌دهد.",
      "**چرا counter-based؟** اگر هر پارامتر از یک generator ترتیبی (`System.Random`) بکشد، افزودن یک پارامتر جدید یا خاموش‌کردن یک پارامتر، تمام اعداد بعدی را جابه‌جا می‌کند: ضربه‌ی ذخیره‌شده/بازپخش‌شده (Undo، فایل) شکل دیگری می‌گیرد. با کانال (`RandomChannel.Of(\"shape.size\")`) هر پارامتر دنباله‌ی مستقل خودش را دارد.",
      "**ترتیب مرحله‌ها**: `Order` عددی است؛ برابری با `Key` شکسته می‌شود. بازه‌ها (قرارداد این دوره): TipShape=۱۰۰، ShapeDynamics=۲۰۰، Scatter=۳۰۰، Transfer=۴۰۰، ColorDynamics=۵۰۰، Texture=۶۰۰، Dual=۷۰۰. خروجی نهایی `DabDraft.ToDab()` مقدارها را clamp می‌کند؛ پس مرحله‌ها می‌توانند بدون محافظه‌کاری ضرب/جمع کنند.",
      "**چند dab برای یک نقطه**: مرحله‌ی Count می‌تواند `draft.Count = n` بگذارد. `DabPipeline` برای نسخه‌ی ۰ همه‌ی مرحله‌ها را اجرا و `Count` را می‌خواند، سپس برای `copy = 1..n-1` دوباره اجرا می‌کند. `Spacing` فقط از قطر نسخه‌ی ۰ محاسبه می‌شود (طراحی ما).",
      "**دو پیاده‌سازی تصادفی**: (۱) CPU: hash روی `ulong` (این درس). (۲) GPU: همان hash در GLSL با `uint` (مثلاً PCG/lowbias32) روی `gl_InstanceID` و seed به‌صورت uniform. قرارداد: **CPU تمام ویژگی‌های نهایی dab را حساب و به GPU می‌دهد** (instance attributes). علت: ۱) Undo/ذخیره باید همان dab را داشته باشد؛ ۲) تست واحد بدون GPU ممکن است؛ ۳) `spacing` به قطر نهایی نیاز دارد و آن از GPU برنمی‌گردد. GPU-hash فقط برای جلوه‌های درون‌پیکسلی (نویز تکسچر، درس‌های بعد) استفاده می‌شود.",
    ],
    diagram: r`
 StrokePoint(pos, pressure, tilt, rotation)
        │
        ▼
 StrokeInterpolator ── distance, direction, index, seed ──┐
        │  (spacing از قطر نسخه‌ی ۰)                      ▼
        └────────────────► DabPipeline.Emit(brush, ctx) ──► List<Dab>
                              │
                              │  draft = base(pressure→size, flow)
                              │  for copy in 0..Count-1:
                              ▼
        ParameterSet.Stages (sorted by Order, Enabled only)
         100 TipShape  → 200 ShapeDynamics → 300 Scatter → 400 Transfer → …
                              │  Apply(ref DabDraft, in DabContext)
                              ▼
                      draft.ToDab()  (clamp)  ──►  BrushRenderer (GPU)
`,
    diagramCaption: "موتور فقط حلقه است؛ هر پارامتر یک مرحله‌ی مستقل با Order مشخص",
  },
  steps: [
    {
      title: "گام ۱ — تصادفی قطعی بدون حالت: DabRandom و RandomChannel (تست‌اول)",
      body: [
        "ابتدا بلوک ساختمانی بدون وابستگی: تابع hash. تست‌ها ویژگی‌های آماری و قطعیت را قفل می‌کنند. بازه‌ی خروجی `[0, 1)` است (یک نمی‌شود چون ۲۴ بیت بالا تقسیم بر ۲²⁴ است).",
        "این تست‌ها با seed ثابت اجرا می‌شوند؛ پس «آماری» بودن به معنی ناپایدار بودن نیست: اگر یک‌بار سبز شوند همیشه سبز می‌مانند مگر کد تغییر کند. اگر الگوریتم را عوض کردید و تست‌ها قرمز شد، حاشیه‌ها (۵σ) را ببینید.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Engine/DabRandom.cs",
          lang: "csharp",
          note: "جدید. بدون حالت؛ هیچ فیلد قابل‌تغییری ندارد.",
          code: r`
namespace PaintApp.Core.Brushes.Engine;

/// <summary>Stable integer id for a named random stream, so each parameter draws its own independent numbers.</summary>
public static class RandomChannel
{
    /// <summary>FNV-1a (32 bit) of the name. Call once (static readonly), not per dab.</summary>
    public static int Of(string name)
    {
        unchecked
        {
            uint hash = 2166136261u;
            foreach (char c in name)
            {
                hash ^= c;
                hash *= 16777619u;
            }
            return (int)hash;
        }
    }
}

/// <summary>
/// Counter-based random numbers: the value depends only on (seed, dab index, copy, channel).
/// Stateless, so adding or disabling another parameter never shifts the numbers of the others.
/// Design: SplitMix64 finalizer applied three times; NOT cryptographic and NOT Photoshop's generator.
/// </summary>
public readonly record struct DabRandom(ulong Seed)
{
    /// <summary>Uniform value in [0, 1).</summary>
    public float Value(long dabIndex, int copy, int channel)
    {
        unchecked
        {
            ulong h = Mix(Seed + 0x9E3779B97F4A7C15UL * (ulong)(dabIndex + 1));
            h = Mix(h ^ (0xD6E8FEB86659FD93UL * (ulong)(copy + 1)));
            h = Mix(h ^ (0xA24BAED4963EE407UL * (uint)channel + 0x9FB21C651E98DF25UL));
            return (h >> 40) * (1f / (1 << 24));
        }
    }

    /// <summary>Uniform value in [-1, 1).</summary>
    public float Signed(long dabIndex, int copy, int channel) => Value(dabIndex, copy, channel) * 2f - 1f;

    private static ulong Mix(ulong z)
    {
        unchecked
        {
            z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
            z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
            return z ^ (z >> 31);
        }
    }
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/DabRandomTests.cs",
          lang: "csharp",
          code: r`
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Tests;

public class DabRandomTests
{
    private const int N = 20000;
    private static readonly int Channel = RandomChannel.Of("test.channel");

    [Fact]
    public void Value_IsDeterministicAndStateless()
    {
        var a = new DabRandom(123);
        float first = a.Value(10, 0, Channel);
        for (int i = 0; i < 500; i++) _ = a.Value(i, 1, Channel + 1); // unrelated calls
        Assert.Equal(first, a.Value(10, 0, Channel));
        Assert.Equal(first, new DabRandom(123).Value(10, 0, Channel));
    }

    [Fact]
    public void Value_DependsOnEveryInput()
    {
        var r = new DabRandom(1);
        float v = r.Value(5, 0, Channel);
        Assert.NotEqual(v, new DabRandom(2).Value(5, 0, Channel));
        Assert.NotEqual(v, r.Value(6, 0, Channel));
        Assert.NotEqual(v, r.Value(5, 1, Channel));
        Assert.NotEqual(v, r.Value(5, 0, Channel + 1));
    }

    [Fact]
    public void Value_IsInHalfOpenUnitRange_AndRoughlyUniform()
    {
        var r = new DabRandom(42);
        var buckets = new int[10];
        double sum = 0, sumSq = 0;
        for (int i = 0; i < N; i++)
        {
            float u = r.Value(i, 0, Channel);
            Assert.InRange(u, 0f, 0.99999994f);
            buckets[(int)(u * 10)]++;
            sum += u;
            sumSq += u * u;
        }
        double mean = sum / N;
        double variance = sumSq / N - mean * mean;
        Assert.InRange(mean, 0.49, 0.51);                 // sd of the mean is ~0.002
        Assert.InRange(variance, 1.0 / 12 - 0.004, 1.0 / 12 + 0.004);
        foreach (int count in buckets) Assert.InRange(count, 1700, 2300); // expected 2000, sd ~42
    }

    [Fact]
    public void Channels_AreUncorrelated()
    {
        var r = new DabRandom(7);
        int other = RandomChannel.Of("test.other");
        double sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0;
        for (int i = 0; i < N; i++)
        {
            double x = r.Value(i, 0, Channel), y = r.Value(i, 0, other);
            sx += x; sy += y; sxy += x * y; sxx += x * x; syy += y * y;
        }
        double cov = sxy / N - sx / N * (sy / N);
        double corr = cov / Math.Sqrt((sxx / N - sx / N * (sx / N)) * (syy / N - sy / N * (sy / N)));
        Assert.InRange(corr, -0.03, 0.03);                // sd of the estimate is ~0.007
    }

    [Fact]
    public void Signed_IsInMinusOneToOne()
    {
        var r = new DabRandom(9);
        for (int i = 0; i < 1000; i++) Assert.InRange(r.Signed(i, 0, Channel), -1f, 1f);
    }

    [Fact]
    public void RandomChannel_IsStableAndDistinct()
    {
        Assert.Equal(RandomChannel.Of("shape.size"), RandomChannel.Of("shape.size"));
        Assert.NotEqual(RandomChannel.Of("shape.size"), RandomChannel.Of("shape.angle"));
    }
}
`,
        },
      ],
      callouts: [
        {
          kind: "info",
          title: "مرز «طراحی ما» و Photoshop",
          text: "رفتار Photoshop را از مستندات توصیفی می‌شناسیم (فهرست Control، Jitter به‌صورت درصد و …)، اما فرمول داخلی و تولیدکننده‌ی عدد تصادفی آن عمومی نیست. هر فرمولی که در این بخش از دوره می‌بینید «طراحی ما» است و ممکن است پیکسل‌به‌پیکسل با Photoshop یکی نباشد.",
        },
      ],
    },
    {
      title: "گام ۲ — مدل داده: StrokePoint، Dab، DabDraft و DabContext",
      body: [
        "`StrokePoint` دو فیلد اختیاری می‌گیرد: `Tilt` (۰ = قلم عمود، ۱ = تقریباً خوابیده) و `Rotation` (رادیان، چرخش بدنه‌ی قلم). گرفتن این‌ها از `StylusPoint` در درس ۸ (منبع کنترل) انجام می‌شود؛ اینجا فقط جا باز می‌کنیم.",
        "`Dab` فیلدهای `Angle/Roundness/FlipX/FlipY` را با پیش‌فرض‌هایی می‌گیرد که رفتار قبلی را حفظ می‌کنند (دایره‌ی کامل بدون چرخش). `Bounds` عوض نمی‌شود: قطر، محور بلند است و `Roundness ≤ 1`؛ پس دایره‌ی محیطی همیشه کافی است.",
        "`DabDraft` ساختار **قابل‌تغییر** مرحله‌هاست و `Dab` ساختار نهایی و **تغییرناپذیر**. تبدیل `ToDab()` تنها جای clamp است.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Input/StrokePoint.cs",
          lang: "csharp",
          note: "تغییر: Tilt و Rotation اضافه شد (اختیاری؛ `new StrokePoint(pos, pressure)` قبلی کار می‌کند).",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Input;

/// <summary>
/// A sample of the pointer: canvas position, pressure in 0..1 (mouse = 1),
/// tilt in 0..1 (0 = pen perpendicular to the tablet, 1 = lying flat) and barrel rotation in radians.
/// </summary>
public readonly record struct StrokePoint(Vector2 Position, float Pressure = 1f, float Tilt = 0f, float Rotation = 0f);
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Dab.cs",
          lang: "csharp",
          note: "تغییر: Angle/Roundness/FlipX/FlipY (پیش‌فرض = دایره‌ی بدون چرخش).",
          code: r`
using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Brushes;

/// <summary>
/// One stamp of the brush. Diameter is the length of the major axis; Roundness (0..1) is minor/major;
/// Angle is in radians (see lesson 7 for the sign convention).
/// </summary>
public readonly record struct Dab(
    Vector2 Position,
    float Diameter,
    float Flow = 1f,
    float Angle = 0f,
    float Roundness = 1f,
    bool FlipX = false,
    bool FlipY = false)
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

    /// <summary>How many dabs this point produces (set by the Count stage; capped by <see cref="DabPipeline.MaxCopies"/>).</summary>
    public int Count;

    public DabDraft(Vector2 position, float diameter, float flow)
    {
        Position = position;
        Diameter = diameter;
        Flow = flow;
        Angle = 0f;
        Roundness = 1f;
        FlipX = false;
        FlipY = false;
        Count = 1;
    }

    public readonly Dab ToDab() => new(
        Position,
        MathF.Max(1f, Diameter),
        Math.Clamp(Flow, 0f, 1f),
        Angle,
        Math.Clamp(Roundness, 0.01f, 1f),
        FlipX,
        FlipY);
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
      ],
    },
    {
      title: "گام ۳ — قرارداد پارامتر: IDabStage، BrushParameter و ParameterSet",
      body: [
        "`BrushParameter<TSelf>` (الگوی CRTP) سه چیز می‌دهد: `Key`، `Enabled` (چک‌باکس هر بخش مثل پنل Photoshop) و `Clone()` با نوع درست. فیلدهای هر پارامتر باید مقدار یا تغییرناپذیر باشند تا `MemberwiseClone` کافی باشد. اگر پارامتری مجموعه‌ی قابل‌تغییر نگه می‌دارد، `Clone` را override کنید.",
        "`ParameterSet` کلاس‌ها را بر اساس **نوع** نگه می‌دارد. `Get<T>()` در صورت نبودن، نمونه‌ی پیش‌فرض می‌سازد (غیرفعال). `TryGet<T>()` برای رندرر است که نباید چیزی بسازد. فهرست مرحله‌ها یک‌بار مرتب و کش می‌شود.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Engine/Parameters.cs",
          lang: "csharp",
          note: "نقطه‌ی توسعه‌ی اصلی. یک پارامتر جدید فقط از BrushParameter<T> ارث می‌برد.",
          code: r`
namespace PaintApp.Core.Brushes.Engine;

/// <summary>One step of the dab pipeline. Must be fast and must not allocate.</summary>
public interface IDabStage
{
    /// <summary>Lower runs first. Convention: 100 tip, 200 shape dynamics, 300 scatter, 400 transfer, 500 color, 600 texture, 700 dual.</summary>
    int Order { get; }

    bool Enabled { get; }

    void Apply(ref DabDraft dab, in DabContext context);
}

/// <summary>A user-facing parameter group (a panel in the UI, an entry in a preset).</summary>
public interface IBrushParameter : IDabStage
{
    string Key { get; }

    new bool Enabled { get; set; }

    IBrushParameter Clone();
}

/// <summary>Base class: Key, Enabled (default off, like the checkboxes of a brush panel) and a typed shallow Clone.</summary>
public abstract class BrushParameter<TSelf> : IBrushParameter where TSelf : BrushParameter<TSelf>
{
    public string Key => typeof(TSelf).Name;

    public virtual bool Enabled { get; set; }

    public abstract int Order { get; }

    public abstract void Apply(ref DabDraft dab, in DabContext context);

    public virtual TSelf Clone() => (TSelf)MemberwiseClone();

    IBrushParameter IBrushParameter.Clone() => Clone();
}

/// <summary>The parameter groups of one brush, keyed by concrete type. Not thread-safe: build it, then treat as read-only while strokes run.</summary>
public sealed class ParameterSet
{
    private readonly Dictionary<Type, IBrushParameter> _items = [];
    private IDabStage[]? _stages;

    public IEnumerable<IBrushParameter> Items => _items.Values;

    /// <summary>The group of type T; a disabled default instance is created on first access.</summary>
    public T Get<T>() where T : class, IBrushParameter, new()
    {
        if (_items.TryGetValue(typeof(T), out IBrushParameter? existing)) return (T)existing;
        var created = new T();
        _items[typeof(T)] = created;
        _stages = null;
        return created;
    }

    /// <summary>The group of type T or null. Never creates (safe for the render thread).</summary>
    public T? TryGet<T>() where T : class, IBrushParameter =>
        _items.TryGetValue(typeof(T), out IBrushParameter? p) ? (T)p : null;

    /// <summary>Adds or replaces the group (keyed by its concrete type).</summary>
    public void Set(IBrushParameter parameter)
    {
        _items[parameter.GetType()] = parameter;
        _stages = null;
    }

    /// <summary>Stages sorted by Order, ties broken by Key (stable and deterministic). Includes disabled ones; the pipeline skips them.</summary>
    public IReadOnlyList<IDabStage> Stages =>
        _stages ??= _items.Values
            .OrderBy(p => p.Order)
            .ThenBy(p => p.Key, StringComparer.Ordinal)
            .Cast<IDabStage>()
            .ToArray();

    public ParameterSet Clone()
    {
        var copy = new ParameterSet();
        foreach (var (type, parameter) in _items) copy._items[type] = parameter.Clone();
        return copy;
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۴ — موتور: DabPipeline، BrushSettings و StrokeInterpolator",
      body: [
        "`DabPipeline.Emit` جایی است که «پایه + مرحله‌ها + Count» کنار هم می‌آیند. هیچ نام پارامتر مشخصی در آن نیست.",
        "`StrokeInterpolator` اکنون جهت حرکت، مسافت و شاخص dab را نگه می‌دارد و seed می‌گیرد. اگر seed ندهید، یک seed تصادفی ساخته می‌شود (پس `MainWindow` تغییری نمی‌خواهد) و از `Seed` می‌توانید برای ذخیره/بازپخش ضربه بخوانید. tilt و rotation مثل فشار خطی درون‌یابی می‌شوند؛ **هشدار**: زاویه‌ی rotation از ۳۵۹° به ۱° را مستقیماً lerp می‌کند (مسیر کوتاه‌تر نمی‌رود)؛ در درس ۹ اصلاح می‌شود.",
        "`BrushSettings` کامل بازنویسی شده (قاعده‌ی دوره): فقط `Parameters`، `Get<T>()` و `Clone()` عمیق افزوده شده؛ بقیه‌ی فایل همان درس ۵ است.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Engine/DabPipeline.cs",
          lang: "csharp",
          code: r`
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
        float spacingDiameter = 1f;
        int count = 1;

        for (int copy = 0; copy < count; copy++)
        {
            DabContext current = context with { Copy = copy };
            var draft = new DabDraft(context.Point.Position, brush.DiameterAt(pressure), brush.FlowAt(pressure));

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
          path: "src/PaintApp.Core/Brushes/BrushSettings.cs",
          lang: "csharp",
          note: "تغییر: Parameters / Get<T>() / Clone عمیق. بقیه مثل درس ۵.",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes.Engine;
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

    // ---- pressure dynamics (lesson 4; replaced by the generic control system in lesson 8) ----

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

    // ---- parameter groups (lesson 6) ----

    /// <summary>All optional parameter groups (tip shape, dynamics, scatter, ...). Extend the engine by adding a class, not a property here.</summary>
    public ParameterSet Parameters { get; private set; } = new();

    public T Get<T>() where T : class, IBrushParameter, new() => Parameters.Get<T>();

    /// <summary>Deep copy: the clone's parameter groups can be edited without touching the original (a stroke keeps its own copy).</summary>
    public BrushSettings Clone()
    {
        var copy = (BrushSettings)MemberwiseClone();
        copy.Parameters = Parameters.Clone();
        return copy;
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/StrokeInterpolator.cs",
          lang: "csharp",
          note: "تغییر: seed، جهت، مسافت، شاخص dab؛ ساخت dab از طریق DabPipeline.",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

/// <summary>Converts sparse pointer samples into evenly spaced dabs (and runs them through the brush's parameter pipeline).</summary>
public sealed class StrokeInterpolator
{
    private StrokePoint _last;
    private float _untilNextDab;
    private float _direction;   // radians; direction of the latest non-empty segment
    private float _distance;    // arc length from the stroke start to _last
    private long _index;        // next dab number
    private DabRandom _random;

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
        _random = new DabRandom(seed ?? (ulong)Random.Shared.NextInt64());

        float diameter = Emit(start, 0f, brush, output);
        _untilNextDab = brush.SpacingFor(diameter);
    }

    public void Extend(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;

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

    public void End() => IsActive = false;

    private float Emit(StrokePoint point, float distance, BrushSettings brush, List<Dab> output)
    {
        var context = new DabContext(point, _direction, distance, _index++, _random);
        return DabPipeline.Emit(brush, in context, output);
    }
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/BrushEngineTests.cs",
          lang: "csharp",
          note: "تست «افزودن پارامتر بدون تغییر انجین»: همه‌ی پارامترهای آزمایشی داخل خود تست تعریف شده‌اند.",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class BrushEngineTests
{
    // ---- parameters defined here, outside the engine: proof that the engine needs no change ----

    private sealed class JitterStage : BrushParameter<JitterStage>
    {
        private static readonly int SizeChannel = RandomChannel.Of("test.size");
        private static readonly int PushChannel = RandomChannel.Of("test.push");
        public override int Order => 100;

        public override void Apply(ref DabDraft dab, in DabContext context)
        {
            dab.Diameter *= 1f + 0.5f * context.RandSigned(SizeChannel);
            dab.Position += new Vector2(0f, 3f * context.RandSigned(PushChannel));
        }
    }

    private sealed class DoubleSize : BrushParameter<DoubleSize>
    {
        public override int Order => 100;
        public override void Apply(ref DabDraft dab, in DabContext context) => dab.Diameter *= 2f;
    }

    private sealed class Cloud : BrushParameter<Cloud>
    {
        private static readonly int Channel = RandomChannel.Of("test.cloud");
        public int Copies { get; set; } = 3;
        public override int Order => 100;

        public override void Apply(ref DabDraft dab, in DabContext context)
        {
            dab.Count = Copies;
            dab.Position += new Vector2(5f * context.Copy, 0f);
            dab.Flow = context.Rand(Channel); // differs per copy
        }
    }

    private sealed class Probe : BrushParameter<Probe>
    {
        public List<DabContext> Seen { get; } = [];
        public override int Order => 100;
        public override void Apply(ref DabDraft dab, in DabContext context) => Seen.Add(context);
    }

    private sealed class Early : BrushParameter<Early>
    {
        public static List<string> Log { get; set; } = [];
        public override int Order => 100;
        public override void Apply(ref DabDraft dab, in DabContext context) => Log.Add("early");
    }

    private sealed class Late : BrushParameter<Late>
    {
        public override int Order => 300;
        public override void Apply(ref DabDraft dab, in DabContext context) => Early.Log.Add("late");
    }

    // ---- helpers ----

    private static BrushSettings BrushWith(params IBrushParameter[] parameters)
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f };
        foreach (IBrushParameter p in parameters)
        {
            p.Enabled = true;
            brush.Parameters.Set(p);
        }
        return brush;
    }

    private static List<Dab> Run(BrushSettings brush, ulong seed, params Vector2[] path)
    {
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(path[0], brush, dabs, seed);
        for (int i = 1; i < path.Length; i++) stroke.Extend(path[i], brush, dabs);
        stroke.End();
        return dabs;
    }

    // ---- tests ----

    [Fact]
    public void SameSeed_GivesIdenticalDabs_DifferentSeed_DoesNot()
    {
        BrushSettings brush = BrushWith(new JitterStage());
        List<Dab> a = Run(brush, 42, Vector2.Zero, new Vector2(100, 0));
        List<Dab> b = Run(brush, 42, Vector2.Zero, new Vector2(100, 0));
        List<Dab> c = Run(brush, 43, Vector2.Zero, new Vector2(100, 0));

        Assert.True(a.SequenceEqual(b));
        Assert.False(a.SequenceEqual(c));
    }

    [Fact]
    public void Interpolator_ExposesItsSeed()
    {
        var stroke = new StrokeInterpolator();
        stroke.Begin(Vector2.Zero, new BrushSettings(), new List<Dab>(), 99UL);
        Assert.Equal(99UL, stroke.Seed);
    }

    [Fact]
    public void SplittingTheSegment_DoesNotChangeRandomizedDabs()
    {
        BrushSettings brush = BrushWith(new JitterStage());
        List<Dab> whole = Run(brush, 7, Vector2.Zero, new Vector2(100, 0));
        List<Dab> split = Run(brush, 7, Vector2.Zero, new Vector2(50, 0), new Vector2(100, 0));

        Assert.Equal(whole.Count, split.Count);
        for (int i = 0; i < whole.Count; i++)
        {
            Assert.Equal(whole[i].Diameter, split[i].Diameter, 1e-4f);
            Assert.Equal(whole[i].Position.X, split[i].Position.X, 1e-2f);
            Assert.Equal(whole[i].Position.Y, split[i].Position.Y, 1e-3f);
        }
    }

    [Fact]
    public void DisabledStage_IsIgnored()
    {
        BrushSettings plain = new() { Diameter = 20f, Spacing = 0.1f };
        BrushSettings withOff = BrushWith(new JitterStage());
        withOff.Get<JitterStage>().Enabled = false;

        Assert.True(Run(plain, 5, Vector2.Zero, new Vector2(30, 0))
            .SequenceEqual(Run(withOff, 5, Vector2.Zero, new Vector2(30, 0))));
    }

    [Fact]
    public void CustomStage_NeedsNoEngineChange_AndSpacingFollowsItsDiameter()
    {
        BrushSettings brush = BrushWith(new DoubleSize()); // 20 * 2 = 40 px, spacing 0.1 -> 4 px
        List<Dab> dabs = Run(brush, 1, Vector2.Zero, new Vector2(8, 0));

        Assert.Equal(3, dabs.Count); // x = 0, 4, 8
        Assert.All(dabs, d => Assert.Equal(40f, d.Diameter, 1e-4f));
        Assert.Equal(4f, dabs[1].Position.X, 1e-4f);
    }

    [Fact]
    public void Stages_RunInOrderValue_NotInsertionOrder()
    {
        Early.Log = new List<string>();
        BrushSettings brush = BrushWith(new Late(), new Early());
        Run(brush, 1, Vector2.Zero);

        Assert.Equal(new[] { "early", "late" }, Early.Log.ToArray());
    }

    [Fact]
    public void CountStage_MakesSeveralDabsPerPoint_WithIndependentRandomness()
    {
        BrushSettings brush = BrushWith(new Cloud { Copies = 3 });
        List<Dab> dabs = Run(brush, 11, Vector2.Zero);

        Assert.Equal(3, dabs.Count);
        Assert.Equal(new[] { 0f, 5f, 10f }, dabs.Select(d => d.Position.X).ToArray());
        Assert.Equal(3, dabs.Select(d => d.Flow).Distinct().Count());
    }

    [Fact]
    public void CountStage_IsCapped()
    {
        BrushSettings brush = BrushWith(new Cloud { Copies = 100000 });
        Assert.Equal(DabPipeline.MaxCopies, Run(brush, 1, Vector2.Zero).Count);
    }

    [Fact]
    public void Context_CarriesDirectionDistanceAndIndex()
    {
        var probe = new Probe();
        BrushSettings brush = BrushWith(probe);
        Run(brush, 3, Vector2.Zero, new Vector2(10, 0), new Vector2(10, 10));

        Assert.Equal(0f, probe.Seen[0].Distance);
        Assert.Equal(0L, probe.Seen[0].Index);
        Assert.Equal(0f, probe.Seen[1].Direction, 1e-5f);                 // moving along +x
        Assert.Equal(2f, probe.Seen[1].Distance, 1e-4f);
        DabContext last = probe.Seen[^1];
        Assert.Equal(MathF.PI / 2f, last.Direction, 1e-5f);               // moving along +y
        Assert.Equal(20f, last.Distance, 1e-3f);
        for (int i = 0; i < probe.Seen.Count; i++) Assert.Equal(i, probe.Seen[i].Index);
    }

    [Fact]
    public void Clone_IsDeep()
    {
        BrushSettings original = BrushWith(new Cloud());
        BrushSettings clone = original.Clone();
        clone.Get<Cloud>().Enabled = false;
        clone.Get<Cloud>().Copies = 9;

        Assert.True(original.Get<Cloud>().Enabled);
        Assert.Equal(3, original.Get<Cloud>().Copies);
    }

    [Fact]
    public void TryGet_DoesNotCreate()
    {
        var brush = new BrushSettings();
        Assert.Null(brush.Parameters.TryGet<Cloud>());
        _ = brush.Get<Cloud>();
        Assert.NotNull(brush.Parameters.TryGet<Cloud>());
    }

    [Fact]
    public void TiltAndRotation_AreInterpolatedLikePressure()
    {
        var probe = new Probe();
        BrushSettings brush = BrushWith(probe);
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(new StrokePoint(Vector2.Zero, 1f, 0f, 0f), brush, dabs, 1);
        stroke.Extend(new StrokePoint(new Vector2(20, 0), 1f, 1f, 2f), brush, dabs);

        DabContext mid = probe.Seen.First(c => Math.Abs(c.Distance - 10f) < 1e-3f);
        Assert.Equal(0.5f, mid.Point.Tilt, 1e-4f);
        Assert.Equal(1f, mid.Point.Rotation, 1e-4f);
    }
}
`,
        },
      ],
      callouts: [
        {
          kind: "tip",
          title: "refactor یعنی رفتار ثابت",
          text: "بعد از این گام `dotnet test` را اجرا کنید: همه‌ی ۴۱ تست قبلی باید بدون هیچ ویرایشی سبز بمانند. اگر یکی شکست، refactor رفتار را تغییر داده است (باگ منطقی)، نه تست.",
        },
      ],
    },
    {
      title: "گام ۵ — زیرساخت UI: ParamSlider و اتصال پنل‌ها به براش فعلی",
      body: [
        "هر پنل پارامتر یک `UserControl` کوچک است که `DataContext`اش خودِ کلاس پارامتر است (`Get<T>()` از براش پنجره). کنترل `ParamSlider` برچسب، اسلایدر و مقدار را در یک خط می‌گذارد؛ پس هر پارامتر عددی در XAML یک خط است.",
        "اتصال با اینترفیس `IBrushHost` انجام می‌شود که `MainWindow` در یک فایل partial جدا پیاده می‌کند؛ بنابراین `MainWindow.xaml.cs` موجود **دست نمی‌خورد**. چون ضربه در شروع، `Clone()` عمیق می‌گیرد، تغییر اسلایدرها فقط روی ضربه‌ی بعدی اثر می‌گذارد، نه ضربه‌ی جاری.",
        "این درس پنلی ندارد؛ نخستین پنل در درس ۷ است. (بخش WPF روی لینوکس فقط کامپایل شد؛ اجرا نشده.)",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/IBrushHost.cs",
          lang: "csharp",
          code: r`
using System.Windows;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Wpf;

/// <summary>Implemented by the window that owns the live brush; panels use it to find their parameter object.</summary>
public interface IBrushHost
{
    BrushSettings Brush { get; }
}

public static class ParameterPanel
{
    /// <summary>When the panel is loaded, sets its DataContext to the brush's parameter group of type T.</summary>
    public static void Bind<T>(FrameworkElement panel) where T : class, IBrushParameter, new() =>
        panel.Loaded += (_, _) =>
        {
            if (Window.GetWindow(panel) is IBrushHost host)
                panel.DataContext = host.Brush.Get<T>();
        };
}
`,
        },
        {
          path: "src/PaintApp.Wpf/MainWindow.Brush.cs",
          lang: "csharp",
          note: "partial جدید؛ MainWindow.xaml.cs بدون تغییر است.",
          code: r`
using PaintApp.Core.Brushes;

namespace PaintApp.Wpf;

public partial class MainWindow : IBrushHost
{
    public BrushSettings Brush => _brush;
}
`,
        },
        {
          path: "src/PaintApp.Wpf/Controls/ParamSlider.xaml",
          lang: "xaml",
          code: r`
<UserControl x:Class="PaintApp.Wpf.Controls.ParamSlider"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             x:Name="Root">
    <Grid Margin="0,2">
        <Grid.ColumnDefinitions>
            <ColumnDefinition Width="112" />
            <ColumnDefinition Width="*" />
            <ColumnDefinition Width="44" />
        </Grid.ColumnDefinitions>
        <TextBlock Text="{Binding Label, ElementName=Root}" Foreground="#DDDDDD" VerticalAlignment="Center" />
        <Slider Grid.Column="1"
                Minimum="{Binding Minimum, ElementName=Root}"
                Maximum="{Binding Maximum, ElementName=Root}"
                Value="{Binding Value, ElementName=Root, Mode=TwoWay}"
                VerticalAlignment="Center" />
        <TextBlock Grid.Column="2" Text="{Binding Value, ElementName=Root, StringFormat={}{0:0.##}}"
                   Foreground="#AAAAAA" HorizontalAlignment="Right" VerticalAlignment="Center" />
    </Grid>
</UserControl>
`,
        },
        {
          path: "src/PaintApp.Wpf/Controls/ParamSlider.xaml.cs",
          lang: "csharp",
          code: r`
using System.Windows;
using System.Windows.Controls;

namespace PaintApp.Wpf.Controls;

/// <summary>Label + slider + value. Usage: &lt;c:ParamSlider Label="Roundness" Minimum="0.01" Maximum="1" Value="{Binding Roundness}" /&gt;</summary>
public partial class ParamSlider : UserControl
{
    public static readonly DependencyProperty LabelProperty =
        DependencyProperty.Register(nameof(Label), typeof(string), typeof(ParamSlider), new PropertyMetadata(""));

    public static readonly DependencyProperty MinimumProperty =
        DependencyProperty.Register(nameof(Minimum), typeof(double), typeof(ParamSlider), new PropertyMetadata(0.0));

    public static readonly DependencyProperty MaximumProperty =
        DependencyProperty.Register(nameof(Maximum), typeof(double), typeof(ParamSlider), new PropertyMetadata(1.0));

    public static readonly DependencyProperty ValueProperty =
        DependencyProperty.Register(nameof(Value), typeof(double), typeof(ParamSlider),
            new FrameworkPropertyMetadata(0.0, FrameworkPropertyMetadataOptions.BindsTwoWayByDefault));

    public ParamSlider() => InitializeComponent();

    public string Label { get => (string)GetValue(LabelProperty); set => SetValue(LabelProperty, value); }

    public double Minimum { get => (double)GetValue(MinimumProperty); set => SetValue(MinimumProperty, value); }

    public double Maximum { get => (double)GetValue(MaximumProperty); set => SetValue(MaximumProperty, value); }

    public double Value { get => (double)GetValue(ValueProperty); set => SetValue(ValueProperty, value); }
}
`,
        },
      ],
    },
  ],
  changes: [
    "جدید (Core): `DabRandom`، `RandomChannel`، `DabDraft`، `DabContext`، `IDabStage`، `IBrushParameter`، `BrushParameter<T>`، `ParameterSet`، `DabPipeline`.",
    "تغییر (Core): `StrokePoint` (Tilt/Rotation)، `Dab` (Angle/Roundness/Flip)، `BrushSettings` (Parameters، Clone عمیق)، `StrokeInterpolator` (seed، جهت، مسافت، شاخص، tilt/rotation).",
    "جدید (Wpf): `IBrushHost`، `ParameterPanel`، `MainWindow.Brush.cs` (partial)، `ParamSlider`.",
    "جدید (تست): `DabRandomTests` (۶)، `BrushEngineTests` (۱۲).",
    "بدون تغییر: `BrushRenderer` و همه‌ی Rendering (هنوز Angle/Roundness را نمی‌خواند؛ درس ۷)، `MainWindow.xaml(.cs)`، تاریخچه‌ی Undo.",
    "رفتار برای کاربر: **هیچ**. (refactor خالص؛ سبز ماندن ۴۱ تست قبلی گواه آن است.)",
  ],
  testing: {
    manual: [
      "برنامه را اجرا کنید (ویندوز): باید دقیقاً مثل درس ۵ رفتار کند (آزمایش نشده روی ویندوز).",
      "چند ضربه بکشید و Undo کنید؛ seed تصادفی هر ضربه نباید اثری روی ظاهر داشته باشد (هنوز هیچ پارامتر تصادفی‌ای فعال نیست).",
    ],
    automated: [
      "DabRandomTests (۶): قطعی بودن، وابستگی به هر ورودی، یکنواختی (میانگین، واریانس، ۱۰ سطل)، ناهمبستگی کانال‌ها، بازه‌ی Signed، پایداری `RandomChannel`.",
      "BrushEngineTests (۱۲): هم‌seed ⇒ هم‌نتیجه، `Seed`، پایداری با شکستن پاره‌خط، مرحله‌ی غیرفعال، پارامتر سفارشی بدون تغییر انجین، ترتیب `Order`، Count و سقف آن، زمینه (جهت/مسافت/شاخص)، Clone عمیق، `TryGet`، درون‌یابی tilt/rotation.",
      "۴۱ تست قبلی بدون ویرایش.",
    ],
    commonErrors: [
      {
        error: "تست‌های قبلی قرمز شدند (مثلاً قطر dab تغییر کرده)",
        cause: "پایه‌ی `DiameterAt/FlowAt` قبل از مرحله‌ها اجرا نشده یا `ToDab` مقدار دیگری clamp می‌کند.",
        fix: "در `DabPipeline.Emit` پیش‌نویس باید با `brush.DiameterAt(pressure)` و `brush.FlowAt(pressure)` ساخته شود.",
      },
      {
        error: "تغییر اسلایدر روی ضربه‌ی در حال رسم اثر نمی‌گذارد",
        cause: "طراحی عمدی: ضربه با `Clone()` عمیق شروع می‌شود (قفل‌بودن تنظیمات در طول ضربه).",
        fix: "تغییر روی ضربه‌ی بعدی اثر می‌کند؛ اگر پیش‌نمایش زنده‌ی تغییر می‌خواهید، آن را با یک براش جدا (پیش‌نمایش خط، درس ۱۶) بسازید.",
      },
      {
        error: "پارامتر جدید با Enabled=true هم اثری ندارد",
        cause: "نمونه با `Parameters.Set` ثبت نشده یا `Get<T>()` از یک Clone قدیمی گرفته شده است.",
        fix: "بعد از ثبت، `brush.Get<T>()` همان نمونه را برمی‌گرداند؛ در رندر از نمونه‌ی `_strokeBrush` (نه `_brush`) استفاده می‌شود.",
      },
      {
        error: "InvalidCastException در Get<T>()",
        cause: "نمونه‌ای با `Set(...)` ثبت شد که نوع زمان‌اجرایش زیرکلاس T است (کلید = `GetType()`).",
        fix: "هر پارامتر را با نوع دقیق خودش ثبت و بخوانید؛ از ارث‌بری چندسطحی پارامترها بپرهیزید.",
      },
    ],
    debug: [
      "برای دیدن ترتیب اجرا: `brush.Parameters.Stages` را در Watch بگذارید؛ باید بر اساس `Order` صعودی باشد.",
      "برای باگ‌های تصادفی: seed ضربه را (از `stroke.Seed`) لاگ کنید و در تست با همان seed بازتولید کنید.",
    ],
  },
  projectManagement: {
    title: "ADR و تعریف «تمام‌شدن» برای refactor",
    points: [
      "**ADR-0003**: «چرا خط‌لوله‌ی پارامترها؟» (مسئله، سه راه‌حل همین درس، تصمیم، پیامد: یک لایه‌ی انتزاع و قرارداد `Order`).",
      "**قرارداد Order** را در README کد بنویسید تا هر درس بعدی بازه‌ی خودش را ببرد؛ تداخل Order یک «باگ پنهان» است (ترتیب با Key شکسته می‌شود).",
      "**Definition of Done برای refactor**: همه‌ی تست‌های قبلی بدون ویرایش سبز + حداقل یک تست جدید که قابلیت تازه (افزودن پارامتر بدون تغییر انجین) را اثبات می‌کند.",
      "**ریسک**: `ParameterSet` thread-safe نیست. مقدار کاهش: Clone هنگام شروع ضربه و فقط‌خواندنی بودن در رندر (`TryGet`).",
    ],
    example: {
      path: "commands/06-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c refactor/6-brush-engine
git add -A && git commit -m "test: DabRandom statistical and determinism tests"
git add -A && git commit -m "feat(core): DabRandom, DabDraft, DabContext, parameter contracts"
git add -A && git commit -m "refactor(core): StrokeInterpolator -> DabPipeline; deep BrushSettings.Clone"
git add -A && git commit -m "feat(wpf): ParamSlider and IBrushHost"
git commit --allow-empty -m "docs: ADR-0003 parameter pipeline; Order convention"
git tag lesson-06
`,
    },
  },
  exercises: [
    {
      q: "چرا `DabContext.Copy` در hash وارد شده و فقط `Index` کافی نیست؟",
      answer:
        "اگر کپی‌ها فقط با Index hash شوند، همه‌ی نسخه‌های یک نقطه یک عدد تصادفی می‌گیرند؛ پس Scatter با Count>1 همه‌ی نسخه‌ها را در یک نقطه می‌گذارد. تست `CountStage_MakesSeveralDabsPerPoint_WithIndependentRandomness` این را کنترل می‌کند.",
    },
    {
      q: "هزینه‌ی خط‌لوله را بسنجید: ۱۰۰۰۰۰ dab با ۱۰ مرحله‌ی خالی چقدر زمان می‌برد؟ (BenchmarkDotNet یا Stopwatch)",
      hint: "حالت Release و گرم‌کردن (warm-up) را فراموش نکنید.",
      answer:
        "پاسخ عددی ندارم و اجرا نکردم (آزمایش نشده). انتظار: چند میلی‌ثانیه؛ هر dab فقط ۱۰ فراخوانی اینترفیس و یک کپی struct است. اگر اندازه‌گیری نشان داد گلوگاه است، راه‌حل: مرحله‌های فعال را در یک آرایه‌ی `Enabled`-فیلترشده کش کنید.",
      answerCode: r`
// آزمایش نشده — طرح اندازه‌گیری
var brush = new BrushSettings();
var sw = System.Diagnostics.Stopwatch.StartNew();
var dabs = new List<Dab>(100_000);
var stroke = new StrokeInterpolator();
stroke.Begin(Vector2.Zero, brush, dabs, 1);
stroke.Extend(new Vector2(1_000_000, 0), brush, dabs);
Console.WriteLine($"{dabs.Count} dabs in {sw.ElapsedMilliseconds} ms");
`,
    },
    {
      q: "یک پارامتر جدید «Wobble» بنویسید که زاویه‌ی dab را با سینوس شاخص dab تغییر دهد (فقط یک کلاس).",
      answer: "یک کلاس با `Order=200` که `dab.Angle += amplitude * MathF.Sin(context.Index * frequency)` را اعمال می‌کند. چون `Index` قطعی است، ضربه تکرارپذیر می‌ماند و seed هم لازم نیست. (کامپایل نشده.)",
      answerCode: r`
public sealed class Wobble : BrushParameter<Wobble>
{
    public float Amplitude { get; set; } = 0.3f;   // radians
    public float Frequency { get; set; } = 0.5f;
    public override int Order => 200;
    public override void Apply(ref DabDraft dab, in DabContext context) =>
        dab.Angle += Amplitude * MathF.Sin(context.Index * Frequency);
}
`,
    },
  ],
  resources: [
    {
      title: "Photoshop — Brush settings / Brush Dynamics (راهنمای Adobe)؛ صفحه‌ی helpx.adobe.com با ابزار این محیط قابل‌دریافت نبود",
      url: "https://helpx.adobe.com/photoshop/using/brush-settings.html",
      kind: "official",
      verified: false,
    },
    {
      title: "نسخه‌ی بازنشرشده‌ی متن Adobe درباره‌ی Control / Jitter (PDF؛ فقط در نتایج جست‌وجو دیده شد)",
      url: "https://www.currypubliclibrary.org/wp-content/uploads/2023/04/PS-4-BRUSH_DYNAMICS.pdf",
      kind: "community",
      verified: false,
    },
    {
      title: "StylusPointProperties.XTiltOrientation — Microsoft Learn (برای Tilt در درس ۸)",
      url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.input.styluspointproperties.xtiltorientation?view=windowsdesktop-10.0",
      kind: "official",
      verified: true,
    },
    {
      title: "Jarzynski & Olano — Hash Functions for GPU Rendering (JCGT 2020)؛ بررسی نشد",
      url: "https://jcgt.org/published/0009/03/02/",
      kind: "community",
      verified: false,
    },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "این درس به قابلیت جدیدی از .NET 10/11 نیاز نداشت؛ از `record struct`، collection expression (`[]`) و `field` (که از درس ۴ داریم) استفاده شده و هیچ‌کدام تازه نیستند.",
};
