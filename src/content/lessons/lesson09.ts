import type { Lesson } from "../types";

const r = String.raw;

export const lesson09: Lesson = {
  id: "09-shape-dynamics",
  order: 9,
  title: "Shape Dynamics: زاویه، Roundness و Flip",
  subtitle: "Angle Jitter و Control (از جمله Direction)، Roundness Jitter و Minimum Roundness، Flip X/Y Jitter",
  minutes: 100,
  tags: ["Shape Dynamics", "angle jitter", "direction", "roundness jitter", "minimum roundness", "flip jitter", "shortest angle", "DynamicValue"],
  problem: {
    story: [
      "درس ۸ فقط اندازه را پویا کرد. یک نوک واقعی با زاویه‌ی ثابت و شکل ثابت «مهر» دیده می‌شود. نقاش‌ها می‌خواهند: **زاویه** در امتداد حرکت بچرخد (قلم تخت و برگ)، یا تصادفی باشد (پاشش برگ)؛ **roundness** با فشار یا کج‌شدن قلم عوض شود؛ و نوک‌های نامتقارن گاهی **flip** شوند تا تکرار دیده نشود.",
      "طبق توصیف Adobe، Angle Jitter درصدی از ۳۶۰° است و کنترل‌های آن شامل Fade، Pen Pressure، Pen Tilt، Rotation، Direction و Initial Direction است؛ Roundness Jitter با Minimum Roundness و Flip X/Y Jitter هم هست. (Initial Direction و Stylus Wheel و Brush Projection را پیاده نکردیم؛ جدول وضعیت HANDOFF.)",
      "همچنین یک بدهی از درس ۶ را می‌پردازیم: درون‌یابی `Rotation` قلم باید **کوتاه‌ترین مسیر** را برود (۳۵۰° → ۱۰° از ۲۰° عبور کند نه ۳۴۰°).",
    ],
    goals: [
      "کامل‌کردن `ShapeDynamics`: Size (درس ۸) + Angle + Roundness + Flip X/Y jitter، همه روی `DynamicValue`.",
      "فرمول زاویه (دوقطبی) و تفاوتش با فرمول مقدارهای مثبت‌ذاتی.",
      "`AngleMath.Lerp` کوتاه‌ترین مسیر و استفاده در `StrokeInterpolator`.",
      "اثبات استقلال کانال‌های تصادفی: روشن‌کردن jitter یک پارامتر، پارامتر دیگر را عوض نکند.",
      "UI: ویرایشگر برای زاویه و roundness و دو چک‌باکس flip.",
    ],
  },
  prerequisites: ["درس ۶ (کانال‌های تصادفی)", "درس ۷ (TipShape، زاویه و roundness پایه)", "درس ۸ (`DynamicValue`، منابع کنترل)"],
  solutions: [
    {
      name: "راه‌حل الف: همان فرمول مقدار مثبت (`Min + (1−Min)·c·(1−J·u)`) برای زاویه هم",
      description: "زاویه را هم یک ضریب در [Min,1] بگیریم و در ۳۶۰° ضرب کنیم.",
      pros: ["هیچ کد جدیدی لازم نیست"],
      cons: ["jitter فقط زاویه را در یک جهت می‌چرخاند و میانگین آن صفر نیست", "Control=Off باید «بدون چرخش» باشد اما این فرمول «چرخش کامل» (c=1) می‌دهد", "Direction (زاویه = جهت حرکت) درست درنمی‌آید"],
    },
    {
      name: "راه‌حل ب: فرمول دوقطبی جدا برای زاویه، همان DynamicValue برای ورودی‌ها",
      description:
        "`Δθ = 2π · c(s) + π · J · (2u − 1)`. اگر Control=Off آنگاه جمله‌ی اول صفر است. `c(s)` همان منحنیِ منبع است (`DynamicValue.ControlOnly`)، پس Direction یعنی `Δθ = جهت حرکت`.",
      pros: ["Off = بدون چرخش", "jitter متقارن حول زاویه‌ی پایه", "J=۱ تمام دایره را می‌پوشاند (مثل «۱۰۰٪ از ۳۶۰°»)", "کنترل و منحنی از درس ۸ بازاستفاده می‌شود"],
      cons: ["دو فرمول در گروه (مثبت‌ذاتی و دوقطبی)", "زاویه‌ی Fade از ۳۶۰° به ۰ می‌رود (چرخش کامل در ابتدا)؛ طبق توصیف Adobe «بین ۰ و ۳۶۰°»"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: زاویه به‌صورت بردار (cos, sin) و میانگین‌گیری برداری",
      description: "ترکیب چند منبع زاویه با جمع بردارها برای پرهیز از پرش ۳۶۰°→۰.",
      pros: ["بدون پرش در ترکیب چند منبع"],
      cons: ["برای یک منبع ضرورتی ندارد؛ پیچیدگی اضافه", "با Jitter دوقطبی سازگار نیست"],
    },
  ],
  decision:
    "راه‌حل ب. روشن‌ترین مدل: زاویه‌ی نهایی = زاویه‌ی نوک + چرخش ناشی از کنترل + jitter متقارن. جمع زاویه‌ها خودبه‌خود mod ۲π است (cos/sin در شیدر)، پس ۳۶۰°→۰ مشکل ندارد؛ فقط وقتی «درون‌یابی» می‌کنیم (Rotation قلم) باید کوتاه‌ترین مسیر را برویم.",
  design: {
    text: [
      "**فرمول‌ها (طراحی ما)**. با `s` ورودی منبع، `C` منحنی، `u ∈ [0,1)` تصادفی هر کانال:",
      "• **Angle**: `Δθ = 2π·C(s)·[Control ≠ Off] + π·J·(2u − 1)` رادیان؛ `J ∈ [0,1]`. بازه‌ی jitter: `[−Jπ, Jπ)`. اضافه می‌شود به زاویه‌ی پایه‌ی `TipShape`.",
      "• **Roundness**: `ρ_dab = ρ_tip · f` با `f = Min + (1−Min)·C(s)·(1 − J·u)` (همان فرمول درس ۸)؛ `Min` همان «Minimum Roundness» است (پیش‌فرض ۰٫۰۱) و نتیجه نهایتاً در `[0٫۰۱, ۱]` clamp می‌شود.",
      "• **Flip X/Y Jitter**: اگر روشن باشد `flip ← flip XOR (u < ۰٫۵)` با کانال جدا برای X و Y (احتمال ۵۰٪؛ شدت پیوسته نداریم).",
      "**ترتیب و اثر متقابل**: همه در `ShapeDynamics` (Order=۲۰۰) پس از `TipShape` (۱۰۰) و پیش از Scatter (۳۰۰): ۱) قطر × f_size؛ ۲) زاویه + Δθ؛ ۳) roundness × f؛ ۴) flipها. زاویه و roundness مستقل‌اند ولی بصری وابسته: برای نوک گرد کامل (ρ=۱) زاویه دیده نمی‌شود. اگر Direction را به زاویه وصل کنید و نوک تصویری داشته باشید، «بالای تصویر» در جهت حرکت می‌چرخد، چون `+x` محلی روی جهت حرکت می‌رود (نه `-y`)؛ تصویر نوک را رو به راست بکشید.",
      "**استقلال تصادفی**: کانال‌ها `shape.size`، `shape.angle`، `shape.roundness`، `shape.flipx`، `shape.flipy` هستند. چون تصادفی بدون حالت است، روشن‌کردن jitter زاویه، اندازه‌ها را تغییر نمی‌دهد (تست `Channels_AreIndependent`). این همان کاری است که یک generator ترتیبی نمی‌تواند.",
      "**درون‌یابی زاویه** (درس ۶ وعده داده بود): `Rotation` قلم با `AngleMath.Lerp` درون‌یابی می‌شود: `d = b − a`، `d −= 2π·floor((d + π)/2π)`، `a + d·t`. (فشار/tilt همچنان خطی‌اند.)",
      "**CPU در برابر GPU**: همانند درس ۸، همه‌ی مقدارها روی CPU حساب و به‌صورت ویژگی‌های dab (angle, roundness, flip) به شیدر درس ۷ داده می‌شوند؛ **هیچ کد شیدر جدیدی لازم نیست**. جایگزین GPU (محاسبه‌ی jitter در vertex shader از `gl_InstanceID` و seed) رد شد چون `Spacing` به قطر نهایی نیاز دارد و Undo باید dab ثابت داشته باشد.",
      "**کارایی**: سه `Evaluate` و دو مقایسه به‌ازای هر dab؛ بدون تخصیص حافظه.",
    ],
    diagram: r`
 DabDraft after TipShape (100):  D, θ₀, ρ₀, flips₀
        │
        ▼  ShapeDynamics (200)
   D  ← D · f_size                              f ∈ [Min_d , 1]
   θ  ← θ₀ + 2π·C(s)·[ctrl≠Off] + π·J·(2u−1)    Δθ ∈ ±Jπ around the control angle
   ρ  ← ρ₀ · f_round                            f ∈ [Min_ρ , 1]
   flipX ^= (flipXJitter && u_x < .5)           flipY ^= (flipYJitter && u_y < .5)
        │
        ▼  Scatter (300) → … → ToDab (clamp) → shader (درس ۷)
`,
    diagramCaption: "پنج کانال تصادفی مستقل؛ شیدر بدون تغییر",
  },
  steps: [
    {
      title: "گام ۱ — AngleMath و بسط DynamicValue (ControlOnly و SignedJitter)",
      body: [
        "`DynamicValue` دو متد کمکی می‌گیرد تا فرمول دوقطبی زاویه بدون کپی‌کردن منطق منبع/منحنی نوشته شود. بقیه‌ی فایل مثل درس ۸ است (فایل کامل آمده).",
        "`AngleMath.Lerp` کوتاه‌ترین مسیر را می‌رود. تست‌ها عبور از مرز ۳۶۰° را می‌سنجند.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Engine/AngleMath.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Core.Brushes.Engine;

public static class AngleMath
{
    /// <summary>Interpolates angles (radians) along the shortest arc. The result is not wrapped.</summary>
    public static float Lerp(float a, float b, float t)
    {
        float d = b - a;
        d -= MathF.Tau * MathF.Floor((d + MathF.PI) / MathF.Tau);
        return a + d * t;
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/Dynamics/DynamicValue.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۸: ControlOnly و SignedJitter.",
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
        float c = ControlOnly(in context, 1f);
        float u = Jitter > 0f ? context.Rand(channel) : 0f; // J = 0 draws nothing (and nothing else shifts: the RNG is stateless)
        return Minimum + (1f - Minimum) * c * (1f - Jitter * u);
    }

    /// <summary>curve(source) in 0..1, or <paramref name="whenOff"/> when Control is Off. For parameters that are not "multipliers" (angle).</summary>
    public float ControlOnly(in DabContext context, float whenOff) =>
        Control == ControlSource.Off ? whenOff : Curve.Evaluate(ControlSources.Read(Control, in context, FadeSteps));

    /// <summary>Jitter * (2u - 1), in [-Jitter, Jitter). Zero (and no random draw) when Jitter is 0.</summary>
    public float SignedJitter(in DabContext context, int channel) =>
        Jitter > 0f ? Jitter * context.RandSigned(channel) : 0f;

    /// <summary>Shallow copy is enough: <see cref="ResponseCurve"/> is immutable.</summary>
    public DynamicValue Clone() => (DynamicValue)MemberwiseClone();
}
`,
        },
      ],
    },
    {
      title: "گام ۲ — ShapeDynamics کامل و اصلاح درون‌یابی Rotation",
      body: [
        "`ShapeDynamics` نسخه‌ی ۲: Size (قبلی، بدون تغییر رفتار) + Angle + Roundness + دو flip. `Clone` هر سه `DynamicValue` را عمیق کپی می‌کند.",
        "`StrokeInterpolator` کامل آمده؛ تنها تفاوت با درس ۷: `Rotation` با `AngleMath.Lerp` درون‌یابی می‌شود (دو جا).",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Dynamics/ShapeDynamics.cs",
          lang: "csharp",
          note: "نسخه‌ی ۲: Size + Angle + Roundness + Flip.",
          code: r`
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>Shape Dynamics, Order 200: runs after the tip. Size, angle, roundness and flip jitter.</summary>
public sealed class ShapeDynamics : BrushParameter<ShapeDynamics>
{
    private static readonly int SizeChannel = RandomChannel.Of("shape.size");
    private static readonly int AngleChannel = RandomChannel.Of("shape.angle");
    private static readonly int RoundnessChannel = RandomChannel.Of("shape.roundness");
    private static readonly int FlipXChannel = RandomChannel.Of("shape.flipx");
    private static readonly int FlipYChannel = RandomChannel.Of("shape.flipy");

    public override int Order => 200;

    /// <summary>Size multiplier. <see cref="DynamicValue.Minimum"/> is the "Minimum Diameter" (fraction of the base diameter).</summary>
    public DynamicValue Size { get; private set; } = new();

    /// <summary>Angle: control maps 0..1 to 0..360 degrees; Jitter is a fraction of the full circle (+-J*180 degrees). Minimum is unused.</summary>
    public DynamicValue Angle { get; private set; } = new();

    /// <summary>Roundness multiplier. <see cref="DynamicValue.Minimum"/> is the "Minimum Roundness".</summary>
    public DynamicValue Roundness { get; private set; } = new() { Minimum = 0.01f };

    public bool FlipXJitter { get; set; }

    public bool FlipYJitter { get; set; }

    public override ShapeDynamics Clone()
    {
        ShapeDynamics copy = base.Clone();
        copy.Size = Size.Clone();
        copy.Angle = Angle.Clone();
        copy.Roundness = Roundness.Clone();
        return copy;
    }

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        dab.Diameter *= Size.Evaluate(in context, SizeChannel);

        dab.Angle += MathF.Tau * Angle.ControlOnly(in context, 0f)
                   + MathF.PI * Angle.SignedJitter(in context, AngleChannel);

        dab.Roundness *= Roundness.Evaluate(in context, RoundnessChannel);

        if (FlipXJitter && context.Rand(FlipXChannel) < 0.5f) dab.FlipX = !dab.FlipX;
        if (FlipYJitter && context.Rand(FlipYChannel) < 0.5f) dab.FlipY = !dab.FlipY;
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/StrokeInterpolator.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۷: AngleMath.Lerp برای Rotation.",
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
                    AngleMath.Lerp(from.Rotation, to.Rotation, t));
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
                AngleMath.Lerp(_last.Rotation, to.Rotation, t));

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
        {
          path: "tests/PaintApp.Core.Tests/ShapeDynamicsTests.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class ShapeDynamicsTests
{
    private static DabContext Ctx(float pressure = 1f, float direction = 0f, long index = 0, ulong seed = 1) =>
        new(new StrokePoint(Vector2.Zero, pressure), direction, 0f, index, new DabRandom(seed));

    private static DabDraft Apply(ShapeDynamics sd, DabContext c, float angle = 0f, float roundness = 1f)
    {
        var draft = new DabDraft(Vector2.Zero, 20f, 1f) { Angle = angle, Roundness = roundness };
        sd.Apply(ref draft, in c);
        return draft;
    }

    private static ShapeDynamics On() => new() { Enabled = true };

    [Fact]
    public void DefaultsChangeNothing()
    {
        DabDraft d = Apply(On(), Ctx(pressure: 0.3f), angle: 0.4f, roundness: 0.8f);
        Assert.Equal(20f, d.Diameter, 1e-5f);
        Assert.Equal(0.4f, d.Angle, 1e-5f);
        Assert.Equal(0.8f, d.Roundness, 1e-5f);
        Assert.False(d.FlipX || d.FlipY);
    }

    [Fact]
    public void AngleControlledByDirection_FollowsTheDirectionOfTravel()
    {
        ShapeDynamics sd = On();
        sd.Angle.Control = ControlSource.Direction;
        Assert.Equal(MathF.PI / 2f, Apply(sd, Ctx(direction: MathF.PI / 2f)).Angle, 1e-4f);
        Assert.Equal(0.5f + MathF.PI, Apply(sd, Ctx(direction: MathF.PI), angle: 0.5f).Angle, 1e-4f); // added to the tip angle
    }

    [Fact]
    public void AngleJitter_IsSymmetric_AndFullJitterCoversTheCircle()
    {
        ShapeDynamics half = On();
        half.Angle.Jitter = 0.5f;
        ShapeDynamics full = On();
        full.Angle.Jitter = 1f;

        double sum = 0;
        float min = 0, max = 0;
        for (int i = 0; i < 5000; i++)
        {
            float a = Apply(half, Ctx(index: i)).Angle;
            Assert.InRange(a, -MathF.PI / 2f, MathF.PI / 2f);
            sum += a;
            float f = Apply(full, Ctx(index: i)).Angle;
            min = MathF.Min(min, f);
            max = MathF.Max(max, f);
        }
        Assert.InRange(sum / 5000, -0.05, 0.05);   // sd of the mean ~0.013
        Assert.True(min < -3f && max > 3f);
    }

    [Fact]
    public void RoundnessControlledByPressure_MultipliesTheTipRoundness()
    {
        ShapeDynamics sd = On();
        sd.Roundness.Control = ControlSource.Pressure;
        sd.Roundness.Minimum = 0.2f;

        Assert.Equal(0.2f, Apply(sd, Ctx(pressure: 0f)).Roundness, 1e-5f);
        Assert.Equal(1f, Apply(sd, Ctx(pressure: 1f)).Roundness, 1e-5f);
        Assert.Equal(0.5f, Apply(sd, Ctx(pressure: 1f), roundness: 0.5f).Roundness, 1e-5f);
    }

    [Fact]
    public void RoundnessJitter_StaysAboveMinimumRoundness()
    {
        ShapeDynamics sd = On();
        sd.Roundness.Jitter = 1f;
        sd.Roundness.Minimum = 0.3f;
        for (int i = 0; i < 2000; i++) Assert.InRange(Apply(sd, Ctx(index: i)).Roundness, 0.3f - 1e-5f, 1f);
    }

    [Fact]
    public void FlipJitter_FlipsAboutHalfOfTheDabs_AndXorsWithTheTip()
    {
        ShapeDynamics sd = On();
        sd.FlipXJitter = true;
        int flipped = 0, flippedBack = 0;
        for (int i = 0; i < 4000; i++)
        {
            var d = new DabDraft(Vector2.Zero, 20f, 1f);
            var c = Ctx(index: i);
            sd.Apply(ref d, in c);
            if (d.FlipX) flipped++;
            Assert.False(d.FlipY);

            var d2 = new DabDraft(Vector2.Zero, 20f, 1f) { FlipX = true };
            sd.Apply(ref d2, in c);
            if (!d2.FlipX) flippedBack++;
        }
        Assert.InRange(flipped / 4000.0, 0.47, 0.53);
        Assert.Equal(flipped, flippedBack);        // tip flip XOR jitter flip
    }

    [Fact]
    public void Channels_AreIndependent_JitterOfOneParameterDoesNotMoveTheOthers()
    {
        ShapeDynamics sizeOnly = On();
        sizeOnly.Size.Jitter = 0.7f;
        ShapeDynamics everything = On();
        everything.Size.Jitter = 0.7f;
        everything.Angle.Jitter = 1f;
        everything.Roundness.Jitter = 1f;
        everything.FlipXJitter = true;

        for (int i = 0; i < 200; i++)
            Assert.Equal(Apply(sizeOnly, Ctx(index: i)).Diameter, Apply(everything, Ctx(index: i)).Diameter);
    }

    [Fact]
    public void Clone_CopiesAllDynamicValues()
    {
        ShapeDynamics a = On();
        ShapeDynamics b = a.Clone();
        b.Angle.Jitter = 0.4f;
        b.Roundness.Jitter = 0.4f;
        Assert.Equal(0f, a.Angle.Jitter);
        Assert.Equal(0f, a.Roundness.Jitter);
    }

    [Fact]
    public void AngleLerp_TakesTheShortestArc()
    {
        float a = 350f * MathF.PI / 180f;
        float b = 10f * MathF.PI / 180f;
        float mid = AngleMath.Lerp(a, b, 0.5f);
        Assert.Equal(1f, MathF.Cos(mid), 1e-5f);                 // 360 degrees == 0
        Assert.Equal(0f, MathF.Sin(mid), 1e-5f);
        Assert.Equal(20f * MathF.PI / 180f, AngleMath.Lerp(a, b, 1f) - a, 1e-5f);   // +20 degrees, not -340
        Assert.Equal(-20f * MathF.PI / 180f, AngleMath.Lerp(b, a, 1f) - b, 1e-5f);  // and back the short way
    }

    [Fact]
    public void Interpolator_UsesTheShortestRotationArc()
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f };
        var seen = new List<float>();
        var probe = new RotationProbe(seen) { Enabled = true };
        brush.Parameters.Set(probe);

        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(new StrokePoint(Vector2.Zero, 1f, 0f, 350f * MathF.PI / 180f), brush, dabs, 1);
        stroke.Extend(new StrokePoint(new Vector2(20, 0), 1f, 0f, 370f * MathF.PI / 180f), brush, dabs);

        // 350 -> 370 degrees: halfway is 360 degrees (cos = 1), not 180 degrees
        float mid = seen[seen.Count / 2];
        Assert.Equal(1f, MathF.Cos(mid), 1e-3f);
    }

    private sealed class RotationProbe(List<float> seen) : BrushParameter<RotationProbe>
    {
        public RotationProbe() : this([]) { }
        public override int Order => 100;
        public override void Apply(ref DabDraft dab, in DabContext context) => seen.Add(context.Point.Rotation);
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۳ — UI کامل Shape Dynamics و تصاویر قبل/بعد",
      body: [
        "ویرایشگر `DynamicValueEditor` یک ویژگی `ShowMinimum` می‌گیرد (برای زاویه اسلایدر Minimum بی‌معنی است). پنل سه ویرایشگر و دو چک‌باکس flip دارد. (WPF اجرا نشده.)",
        "تصاویر: زاویه‌ی تصادفی، زاویه‌ی دنبال‌کننده‌ی جهت، roundness وابسته به فشار، و flip تصادفی.",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/Controls/DynamicValueEditor.xaml",
          lang: "xaml",
          note: "تغییر: ShowMinimum.",
          code: r`
<UserControl x:Class="PaintApp.Wpf.Controls.DynamicValueEditor"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             xmlns:c="clr-namespace:PaintApp.Wpf.Controls"
             x:Name="Root">
    <UserControl.Resources>
        <BooleanToVisibilityConverter x:Key="BoolToVisibility" />
    </UserControl.Resources>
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
        <c:ParamSlider Label="{Binding MinimumLabel, ElementName=Root}" Minimum="0" Maximum="1" Value="{Binding Minimum, Mode=TwoWay}"
                       Visibility="{Binding ShowMinimum, ElementName=Root, Converter={StaticResource BoolToVisibility}}" />
    </StackPanel>
</UserControl>
`,
        },
        {
          path: "src/PaintApp.Wpf/Controls/DynamicValueEditor.xaml.cs",
          lang: "csharp",
          note: "تغییر: ShowMinimum.",
          code: r`
using System.Windows;
using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Controls;

/// <summary>DataContext = a DynamicValue. Header and MinimumLabel are plain text (e.g. "Size Jitter" / "Minimum Diameter").</summary>
public partial class DynamicValueEditor : UserControl
{
    public static readonly DependencyProperty HeaderProperty =
        DependencyProperty.Register(nameof(Header), typeof(string), typeof(DynamicValueEditor), new PropertyMetadata(""));

    public static readonly DependencyProperty MinimumLabelProperty =
        DependencyProperty.Register(nameof(MinimumLabel), typeof(string), typeof(DynamicValueEditor), new PropertyMetadata("Minimum"));

    public static readonly DependencyProperty ShowMinimumProperty =
        DependencyProperty.Register(nameof(ShowMinimum), typeof(bool), typeof(DynamicValueEditor), new PropertyMetadata(true));

    public DynamicValueEditor()
    {
        InitializeComponent();
        SourceBox.ItemsSource = Enum.GetValues<ControlSource>();
        CurveBox.ItemsSource = Enum.GetValues<CurvePreset>();
    }

    public string Header { get => (string)GetValue(HeaderProperty); set => SetValue(HeaderProperty, value); }

    public string MinimumLabel { get => (string)GetValue(MinimumLabelProperty); set => SetValue(MinimumLabelProperty, value); }

    public bool ShowMinimum { get => (bool)GetValue(ShowMinimumProperty); set => SetValue(ShowMinimumProperty, value); }
}
`,
        },
        {
          path: "src/PaintApp.Wpf/Panels/ShapeDynamicsPanel.xaml",
          lang: "xaml",
          note: "تغییر: Angle، Roundness و flipها.",
          code: r`
<UserControl x:Class="PaintApp.Wpf.Panels.ShapeDynamicsPanel"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             xmlns:c="clr-namespace:PaintApp.Wpf.Controls">
    <Border Background="#2A2A30" Padding="10" Margin="6" CornerRadius="6">
        <StackPanel>
            <CheckBox Content="Shape Dynamics" IsChecked="{Binding Enabled}" Foreground="White" FontWeight="Bold" Margin="0,0,0,6" />
            <c:DynamicValueEditor DataContext="{Binding Size}" Header="Size Jitter / Control" MinimumLabel="Min diameter" />
            <c:DynamicValueEditor DataContext="{Binding Angle}" Header="Angle Jitter / Control" ShowMinimum="False" />
            <c:DynamicValueEditor DataContext="{Binding Roundness}" Header="Roundness Jitter / Control" MinimumLabel="Min roundness" />
            <StackPanel Orientation="Horizontal">
                <CheckBox Content="Flip X Jitter" IsChecked="{Binding FlipXJitter}" Foreground="White" Margin="0,0,16,0" />
                <CheckBox Content="Flip Y Jitter" IsChecked="{Binding FlipYJitter}" Foreground="White" />
            </StackPanel>
        </StackPanel>
    </Border>
</UserControl>
`,
        },
        {
          path: "tools/PaintApp.Preview/Figures09.cs",
          lang: "csharp",
          code: r`
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Preview;

public static class Figures09
{
    private static readonly TipMask Arrow = TipMask.FromFunction(64, (x, y) =>
        (0.8f - x) / 1.6f * 0.8f - MathF.Abs(y) > 0f && x > -0.8f && x < 0.8f ? 1f : 0f);

    private static BrushSettings Brush(float diameter, float spacing, Action<TipShape>? tip = null, Action<ShapeDynamics>? dynamics = null)
    {
        var brush = new BrushSettings { Diameter = diameter, Spacing = spacing, Hardness = 1f, PressureControlsSize = false };
        tip?.Invoke(brush.Get<TipShape>());
        if (dynamics is not null)
        {
            ShapeDynamics sd = brush.Get<ShapeDynamics>();
            sd.Enabled = true;
            dynamics(sd);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l09-angle-jitter",
                Brush(22, 0.9f, t => t.Kind = TipKind.Square),
                Brush(22, 0.9f, t => t.Kind = TipKind.Square, sd => sd.Angle.Jitter = 1f),
                Paths.Wave(), Seed: 4);

            yield return new Figure("l09-angle-direction",
                Brush(36, 0.05f, t => { t.Roundness = 0.2f; t.AngleDegrees = 40f; }),
                Brush(36, 0.05f, t => t.Roundness = 0.2f, sd => sd.Angle.Control = ControlSource.Direction),
                Paths.Wave());

            yield return new Figure("l09-roundness-pressure",
                Brush(40, 0.06f),
                Brush(40, 0.06f, null, sd => { sd.Roundness.Control = ControlSource.Pressure; sd.Roundness.Minimum = 0.15f; }),
                Paths.Wave(), Pressure: t => t);

            yield return new Figure("l09-flip-jitter",
                Brush(30, 1.2f, t => { t.Kind = TipKind.Image; t.Image = Arrow; }),
                Brush(30, 1.2f, t => { t.Kind = TipKind.Image; t.Image = Arrow; }, sd => { sd.FlipXJitter = true; sd.FlipYJitter = true; }),
                Paths.Wave(amplitude: 0f), Seed: 9);
        }
    }
}
`,
        },
      ],
      figures: [
        {
          src: "figures/l09-angle-jitter.png",
          alt: "قبل: مربع‌های هم‌راستا؛ بعد: Angle Jitter=۱",
          caption: "Angle Jitter — چپ: ۰ (همه هم‌راستا)، راست: ۱ (هر مهر زاویه‌ی تصادفی؛ seed ثابت).",
        },
        {
          src: "figures/l09-angle-direction.png",
          alt: "قبل: قلم تخت با زاویه ثابت؛ بعد: زاویه دنبال جهت",
          caption: "Angle Control = Direction — چپ: زاویه‌ی ثابت ۴۰°، راست: نوک همواره در امتداد حرکت می‌چرخد.",
        },
        {
          src: "figures/l09-roundness-pressure.png",
          alt: "قبل: نوک گرد؛ بعد: roundness وابسته به فشار",
          caption: "Roundness Control = Pressure — فشار از ۰ تا ۱ می‌رود؛ چپ: ثابت، راست: ابتدای ضربه تخت و انتها گرد (Min=۰٫۱۵).",
        },
        {
          src: "figures/l09-flip-jitter.png",
          alt: "قبل: فلش‌ها همه رو به راست؛ بعد: Flip X و Y تصادفی",
          caption: "Flip X/Y Jitter — چپ: بدون flip، راست: هر فلش با احتمال ۵۰٪ برعکس می‌شود (Y روی فلش متقارن اثر دیداری ندارد).",
        },
      ],
    },
  ],
  changes: [
    "تغییر (Core): `ShapeDynamics` (Angle، Roundness، Flip)، `DynamicValue` (ControlOnly، SignedJitter)، `StrokeInterpolator` (AngleMath.Lerp). جدید: `AngleMath`.",
    "تغییر (Wpf): `DynamicValueEditor` (ShowMinimum)، `ShapeDynamicsPanel`.",
    "جدید (ابزار): `Figures09.cs`. جدید (تست): `ShapeDynamicsTests` (۱۰).",
    "بدون تغییر: شیدر و `BrushRenderer` (زاویه/roundness/flip از درس ۷ آماده بودند).",
    "رفتار برای کاربر: Shape Dynamics حالا اندازه، زاویه، roundness و flip را پویا می‌کند. بدهی درس ۶ (کوتاه‌ترین مسیر چرخش) پرداخت شد.",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) نوک مربع، Angle Jitter=۱: هر مهر زاویه‌ی متفاوت؛ Undo/Redo ضربه نباید شکل را عوض کند.",
      "Roundness کم و Angle Control=Direction: نوک همیشه در امتداد حرکت باشد؛ مسیر دایره‌وار بکشید و عبور از ±۱۸۰° را ببینید (پرش نباید باشد).",
      "قلم واقعی: Roundness Control=Pen Tilt و کج‌کردن قلم؛ ماوس هیچ اثری نشان نمی‌دهد (tilt=۰).",
      "نوک تصویری نامتقارن + Flip X Jitter: نیمی از مهرها آینه شوند.",
    ],
    automated: [
      "ShapeDynamicsTests (۱۰): پیش‌فرض‌ها بدون اثر، زاویه=جهت، تقارن jitter زاویه و پوشش کامل دایره، roundness با فشار و ضرب در roundness نوک، حداقل roundness، ۵۰٪ flip و XOR با flip نوک، استقلال کانال‌ها، Clone، `AngleMath.Lerp`، درون‌یابی کوتاه‌ترین مسیر در `StrokeInterpolator`.",
      "۹۱ تست قبلی بدون تغییر (از جمله تست درون‌یابی tilt/rotation درس ۶).",
    ],
    commonErrors: [
      {
        error: "زاویه با Direction «لرزان» است (ماوس)",
        cause: "جهت از پاره‌خط‌های بسیار کوتاه ماوس محاسبه می‌شود و نویز دارد.",
        fix: "Smooth path را روشن کنید (جهت از منحنی می‌آید) یا در درس «smoothing» ورودی را هموار کنید.",
      },
      {
        error: "با Direction، نوک تصویری ۹۰° چرخیده است",
        cause: "قرارداد: `+x` محلی در جهت حرکت است؛ تصویر شما رو به بالا کشیده شده.",
        fix: "تصویر نوک را رو به راست بکشید یا Angle پایه را ۹۰° بدهید.",
      },
      {
        error: "Roundness Jitter اثری ندارد",
        cause: "نوک گرد کامل است و roundness با زاویه‌ی ثابت دیده می‌شود؛ یا Minimum Roundness=۱ است.",
        fix: "Min roundness را کم کنید و jitter را زیاد؛ Hardness را ۱ کنید تا لبه روشن‌تر دیده شود.",
      },
      {
        error: "پرش ناگهانی در Rotation قلم در مرز ۳۶۰°",
        cause: "درون‌یابی خطی زاویه.",
        fix: "`AngleMath.Lerp` (اکنون در `StrokeInterpolator` است).",
      },
    ],
    debug: [
      "برای دیدن فقط یک اثر: بقیه‌ی `DynamicValue`ها را روی پیش‌فرض بگذارید (Off, J=0, Min=0) و با `CpuStrokeRaster` تصویر بگیرید.",
      "برای بازتولید باگ تصادفی: seed ضربه را ثبت و در یک تست `StrokeInterpolator.Begin(..., seed)` اجرا کنید.",
    ],
  },
  projectManagement: {
    title: "پوشش پارامترها و کنترل دامنه‌ی کار",
    points: [
      "**نقشه‌ی پوشش**: از ۱۰ گروه نقشه‌ی انجین، گروه ۱ و ۲ و ۳ (به‌جز Stylus Wheel، Initial Direction، Brush Projection) در این‌جا کامل‌اند؛ جدول وضعیت در HANDOFF هر مورد را جدا می‌گوید.",
      "**«تمام» یعنی چه؟** هر پارامتر: فرمول مستند + تست حدود + تصویر مرجع CPU + UI. «اجرا روی GPU/قلم» جدا و صادقانه علامت می‌خورد.",
      "**ADR-0006**: «زاویه دوقطبی جدا از ضریب‌ها». **ریسک**: Initial Direction و Brush Projection به `DabContext` فیلد جدید می‌خواهند؛ طراحی `record struct` اجازه می‌دهد با پارامتر پیش‌فرض اضافه شود بدون شکستن تست‌ها.",
      "**بررسی تکرارپذیری** را به CI اضافه کنید: یک تست «ضربه‌ی طلایی» (seed ثابت ⇒ hash دابها ثابت) تا تغییر ناخواسته‌ی فرمول، فایل‌های ذخیره‌شده را نشکند.",
    ],
    example: {
      path: "commands/09-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/9-shape-dynamics
git add -A && git commit -m "test: shape dynamics angle/roundness/flip, angle lerp"
git add -A && git commit -m "feat(core): ShapeDynamics v2; shortest-arc rotation interpolation"
git add -A && git commit -m "feat(wpf): shape dynamics panel; tools: figures 09"
git commit --allow-empty -m "docs: ADR-0006 bipolar angle formula"
node scripts/course.mjs figures 9
git tag lesson-09
`,
    },
  },
  exercises: [
    {
      q: "با `J=0٫۵` بازه‌ی `Δθ` چقدر است؟ (به درجه)",
      answer: "`±J·180° = ±۹۰°`، یعنی بازه‌ی [−۹۰°, ۹۰°). تست `AngleJitter_IsSymmetric_...` همین را کنترل می‌کند.",
    },
    {
      q: "Initial Direction را اضافه کنید.",
      hint: "جهت نخستین پاره‌خط غیرتهی را در `StrokeInterpolator` ثبت و به `DabContext` بدهید.",
      answer:
        "یک فیلد `float InitialDirection = 0f` به انتهای `DabContext` اضافه کنید؛ در `Walk` اولین‌بار که `length > eps` شد مقدارش را بگذارید؛ یک عضو `InitialDirection` به `ControlSource` و یک `case` به `ControlSources.Read` بدهید. پیاده نشده و آزمایش نشده است.",
    },
    {
      q: "چرا `Flip` را شدت‌دار (J پیوسته) نکردیم؟",
      answer: "flip دودویی است؛ شدت پیوسته فقط احتمال را عوض می‌کند. می‌شود `u < J` گذاشت (احتمال=J). در Adobe (طبق توصیف) این یک چک‌باکس است؛ ما همان را داریم.",
    },
    {
      q: "اگر Direction روی «اندازه» (نه زاویه) بنشیند چه معنایی دارد؟ (تصویر l08-direction-size را ببینید)",
      answer: "قطر با جهت حرکت عوض می‌شود: `c = جهت/۲π` و قطر = Min + (1−Min)·c؛ برای اندازه کاربرد هنری محدودی دارد ولی فرمول مشترک اجازه می‌دهد.",
    },
  ],
  resources: [
    {
      title: "Photoshop — Shape dynamics options (Angle/Roundness/Flip Jitter؛ صفحه‌ی helpx با ابزار این محیط باز نشد)",
      url: "https://helpx.adobe.com/photoshop/using/brush-settings.html",
      kind: "official",
      verified: false,
    },
    {
      title: "نسخه‌ی بازنشرشده‌ی متن Adobe (Angle Jitter = درصد ۳۶۰°، Minimum Roundness، Brush Projection) — فقط در نتایج جست‌وجو دیده شد",
      url: "https://www.currypubliclibrary.org/wp-content/uploads/2023/04/PS-4-BRUSH_DYNAMICS.pdf",
      kind: "community",
      verified: false,
    },
    {
      title: "Wacom Community — The Complete Guide To Photoshop Brushes Pt. 3 (توضیح Direction و Initial Direction؛ فقط در نتایج جست‌وجو)",
      url: "https://community.wacom.com/en-us/complete-guide-to-photoshop-brushes-pt-3/",
      kind: "community",
      verified: false,
    },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ای از .NET 10/11 لازم نبود؛ primary constructor در کلاس تست (C# 12) استفاده شد.",
};
