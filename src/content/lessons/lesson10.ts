import type { Lesson } from "../types";

const r = String.raw;

export const lesson10: Lesson = {
  id: "10-scattering",
  order: 10,
  title: "Scattering: پراکندگی، دو محور و تعداد",
  subtitle: "Scatter (عمود بر مسیر)، Both Axes، Count و Count Jitter، کنترل شدت پراکندگی",
  minutes: 80,
  tags: ["Scattering", "scatter", "both axes", "count", "count jitter", "multi-dab", "Order 300"],
  problem: {
    story: [
      "با نوک‌های تصویری (برگ، ستاره، دانه) یک خط منظم از مهرها زیادی «مصنوعی» است. Scattering هر مهر را از مسیر دور می‌کند و می‌تواند چند مهر برای هر نقطه بگذارد: برگ‌های پراکنده، ریگ، اسپری. طبق توصیف‌های Adobe، Scatter به‌طور پیش‌فرض عمود بر مسیر ضربه است، «Both Axes» آن را در راستای مسیر هم می‌دهد، Count تعداد مهر در هر گام و Count Jitter تغییر تصادفی آن است (و یک Control هم برای Scatter هست).",
      "این درس نخستین مصرف‌کننده‌ی واقعی قابلیت «چند dab برای یک نقطه» از درس ۶ (`DabDraft.Count`، `DabContext.Copy`) است: تا الان فقط در تست استفاده شده بود.",
    ],
    goals: [
      "پارامتر `Scattering` (Order=۳۰۰): Scatter، BothAxes، Count، CountJitter و کنترل (`DynamicValue`) برای شدت.",
      "فرمول جابه‌جایی نسبت به قطر نهایی و جهت حرکت؛ هر نسخه (copy) تصادف مستقل.",
      "پنل UI و تصاویر قبل/بعد.",
      "اثبات: Scatter قطر و بقیه‌ی jitterها را عوض نمی‌کند.",
    ],
  },
  prerequisites: ["درس ۶ (Count و Copy در `DabPipeline`)", "درس ۸ و ۹ (`DynamicValue`، `ShapeDynamics`)"],
  solutions: [
    {
      name: "راه‌حل الف: جابه‌جایی در StrokeInterpolator (قبل از ساخت dab)",
      description: "موقعیت نمونه را قبل از خط‌لوله جابه‌جا کنیم و Count را با حلقه‌ی بیرونی بسازیم.",
      pros: ["ساده برای یک پارامتر"],
      cons: ["قطر نهایی هنوز معلوم نیست ⇒ جابه‌جایی «نسبت به قطر» ممکن نیست", "منطق پارامتر در موتور نشت می‌کند (خلاف درس ۶)"],
    },
    {
      name: "راه‌حل ب: مرحله‌ی Order=۳۰۰ در خط‌لوله + نسخه‌های مستقل (Copy)",
      description: "پس از Shape Dynamics، موقعیت را نسبت به قطر نهایی و جهت حرکت جابه‌جا کن؛ `Count` را در پیش‌نویس بگذار تا `DabPipeline` نسخه‌های اضافی بسازد.",
      pros: ["همه چیز در یک کلاس", "هر نسخه همه‌ی مرحله‌ها (اندازه، زاویه…) را مستقل می‌گیرد", "بدون تغییر موتور و رندرر"],
      cons: ["spacing فقط از نسخه‌ی ۰ می‌آید؛ با Count زیاد چگالی بالا می‌رود (flow انباشته می‌شود)"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: پراکندگی در GPU (vertex shader از seed و gl_InstanceID)",
      description: "هر dab با `gl_InstanceID` چند quad بسازد و جابه‌جایی را در شیدر حساب کند.",
      pros: ["کمتر داده‌ی instance"],
      cons: ["dirty rect (Undo) باید بیشینه‌ی پراکندگی را بداند", "spacing و Undo به موقعیت واقعی dab نیاز دارند", "تست‌پذیری کم"],
    },
  ],
  decision:
    "راه‌حل ب. بقیه‌ی تصمیم‌های دوره (CPU حساب می‌کند، GPU فقط می‌کشد) اینجا هم برقرار است، و چون `Dab.Bounds` از موقعیت نهایی می‌آید dirty rect درست می‌ماند. هزینه: چگالی با Count بالا می‌رود؛ راه‌حل بعدی (درس Transfer): تقسیم flow بر Count (تمرین ۳).",
  design: {
    text: [
      "**فرمول (طراحی ما)**. با `D` قطر نهایی پس از Shape Dynamics، `φ` جهت حرکت (رادیان)، `S` مقدار Scatter، `f = Control.Evaluate` (ضریب در [Min,1]؛ Off ⇒ ۱)، و `u₁,u₂ ∈ [0,1)` تصادفی کانال‌های `scatter.perp` و `scatter.along`:",
      "• `A = S · f`  (شدت مؤثر)",
      "• `offset⊥ = A · D · (2u₁ − 1)` در راستای `n = (−sinφ, cosφ)` (عمود بر مسیر)",
      "• اگر BothAxes: `offset∥ = A · D · (2u₂ − 1)` در راستای `t = (cosφ, sinφ)`؛ وگرنه ۰",
      "• `Position += n·offset⊥ + t·offset∥`. بازه: `S ∈ [0, 10]` (۱۰ = ۱۰۰۰٪؛ عدد سقف را ما انتخاب کردیم)، پس بیشینه‌ی فاصله `±A·D`.",
      "• **Count**: `N = Count ∈ [1, 16]`؛ با Count Jitter `J_c ∈ [0,1]`: `N_eff = max(1, round(N·(1 − J_c·u₃)))`. `DabPipeline` سقف سخت ۶۴ دارد.",
      "**ترتیب و اثر متقابل**: Order=۳۰۰ پس از Tip (۱۰۰) و Shape Dynamics (۲۰۰). یعنی جابه‌جایی به قطر نهایی (با jitter و فشار) نسبت دارد و هر نسخه اندازه/زاویه‌ی تصادفی خودش را دارد. `Spacing` از قطر نسخه‌ی ۰ می‌آید. در شروع ضربه جهت=۰ است (عمود = محور y).",
      "**چرا Count به flow و Opacity اثر می‌گذارد؟** نسخه‌های هم‌پوشان در بافر ضربه با flow انباشته می‌شوند (درس ۵)؛ Count=۴ تقریباً چگالی را چهار برابر می‌کند. این عمدی است ولی باید در UI/پریست قابل‌جبران باشد (تمرین ۳).",
      "**CPU در برابر GPU**: انتخاب CPU (مثل درس‌های قبل). نکته‌ی مهم این درس: برای Undo، dirty rect هر dab از `Dab.Bounds` موقعیت **پراکنده** می‌آید، پس هیچ حاشیه‌ی اضافه‌ای لازم نیست. اگر پراکندگی در GPU بود باید به بیشینه‌ی `±S·D` تعمیم می‌دادیم.",
      "**کارایی**: برای Count=N هزینه‌ی خط‌لوله N برابر می‌شود و تعداد instance هم؛ سقف ۱۶ (UI) و ۶۴ (موتور).",
    ],
    diagram: r`
 DabDraft after ShapeDynamics (D final, φ = direction)
        │
        ▼  Scattering (300)                                 per copy k = 0..N_eff-1 (independent u₁,u₂)
   A  = S · f(control)
   Δ⊥ = A·D·(2u₁−1)   along n = (−sinφ, cosφ)
   Δ∥ = A·D·(2u₂−1)   along t = ( cosφ, sinφ)   [only if BothAxes]
   Position += n·Δ⊥ + t·Δ∥ ;   Count = N_eff (read from copy 0)
        │
        ▼  DabPipeline re-runs ALL stages for copies 1..N_eff-1
`,
    diagramCaption: "پراکندگی نسبت به قطر نهایی و جهت؛ هر نسخه مستقل",
  },
  steps: [
    {
      title: "گام ۱ — پارامتر Scattering و تست‌ها",
      body: [
        "`Scattering` هر نسخه را جابه‌جا می‌کند و `Count` را در پیش‌نویس می‌گذارد (فقط وقتی >۱ باشد تا با پارامترهای دیگر که Count می‌گذارند تداخل نکند). `Control` از درس ۸ شدت را کنترل می‌کند؛ Jitter آن، بزرگی پراکندگی را تصادفی می‌کند.",
        "تست‌ها: بدون پراکندگی بدون اثر، عمود بودن جابه‌جایی نسبت به جهت (و تغییر با جهت)، Both Axes، آمار یکنواخت، Count و Count Jitter (کران‌ها)، کنترل فشار، استقلال از کانال قطر، و ادغام با `StrokeInterpolator` (سه dab برای هر گام، spacing تغییر نمی‌کند).",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/Dynamics/Scattering.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>Scattering, Order 300: offsets each dab from the stroke path and can emit several dabs per point.</summary>
public sealed class Scattering : BrushParameter<Scattering>
{
    public const int MaxCount = 16;
    public const float MaxScatter = 10f;

    private static readonly int PerpChannel = RandomChannel.Of("scatter.perp");
    private static readonly int AlongChannel = RandomChannel.Of("scatter.along");
    private static readonly int CountChannel = RandomChannel.Of("scatter.count");
    private static readonly int AmountChannel = RandomChannel.Of("scatter.amount");

    public override int Order => 300;

    /// <summary>Maximum distance as a multiple of the dab diameter (0..10; 1 = up to one diameter either side).</summary>
    public float Scatter
    {
        get;
        set => field = Math.Clamp(value, 0f, MaxScatter);
    }

    /// <summary>Also scatter along the stroke direction (default: only perpendicular to it).</summary>
    public bool BothAxes { get; set; }

    /// <summary>Dabs per point, 1..16.</summary>
    public int Count
    {
        get;
        set => field = Math.Clamp(value, 1, MaxCount);
    } = 1;

    /// <summary>0..1: the count is reduced at random by up to this fraction (never below 1).</summary>
    public float CountJitter
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    }

    /// <summary>Scales Scatter per dab (control source, minimum, jitter = random magnitude).</summary>
    public DynamicValue Control { get; private set; } = new();

    public override Scattering Clone()
    {
        Scattering copy = base.Clone();
        copy.Control = Control.Clone();
        return copy;
    }

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        float amount = Scatter * Control.Evaluate(in context, AmountChannel);
        if (amount > 0f)
        {
            float reach = amount * dab.Diameter;
            float perpendicular = reach * context.RandSigned(PerpChannel);
            float along = BothAxes ? reach * context.RandSigned(AlongChannel) : 0f;

            float sin = MathF.Sin(context.Direction);
            float cos = MathF.Cos(context.Direction);
            dab.Position += new Vector2(-sin * perpendicular + cos * along, cos * perpendicular + sin * along);
        }

        if (Count > 1)
        {
            int n = Count;
            if (CountJitter > 0f) n = Math.Max(1, (int)MathF.Round(n * (1f - CountJitter * context.Rand(CountChannel))));
            dab.Count = n;
        }
    }
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/ScatteringTests.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class ScatteringTests
{
    private static DabContext Ctx(float direction = 0f, float pressure = 1f, long index = 0, int copy = 0, ulong seed = 1) =>
        new(new StrokePoint(Vector2.Zero, pressure), direction, 0f, index, new DabRandom(seed), copy);

    private static DabDraft Apply(Scattering s, DabContext c)
    {
        var draft = new DabDraft(Vector2.Zero, 20f, 1f);
        s.Apply(ref draft, in c);
        return draft;
    }

    private static Scattering On(float scatter = 1f) => new() { Enabled = true, Scatter = scatter };

    [Fact]
    public void ZeroScatterAndCountOne_ChangeNothing()
    {
        DabDraft d = Apply(On(0f), Ctx());
        Assert.Equal(Vector2.Zero, d.Position);
        Assert.Equal(1, d.Count);
    }

    [Fact]
    public void Offset_IsPerpendicularToTheDirection_AndBoundedByScatterTimesDiameter()
    {
        Scattering s = On(1.5f);
        float maxSeen = 0f;
        for (int i = 0; i < 3000; i++)
        {
            DabDraft along = Apply(s, Ctx(direction: 0f, index: i));          // moving +x -> offset only in y
            Assert.Equal(0f, along.Position.X, 1e-4f);
            DabDraft down = Apply(s, Ctx(direction: MathF.PI / 2f, index: i)); // moving +y -> offset only in x
            Assert.Equal(0f, down.Position.Y, 1e-3f);
            Assert.InRange(along.Position.Y, -30f, 30f);                      // 1.5 * 20
            maxSeen = MathF.Max(maxSeen, MathF.Abs(along.Position.Y));
        }
        Assert.True(maxSeen > 0.95f * 30f);
    }

    [Fact]
    public void BothAxes_AlsoMovesAlongTheDirection()
    {
        Scattering s = On(1f);
        s.BothAxes = true;
        bool movedAlong = false;
        double sumX = 0, sumY = 0;
        for (int i = 0; i < 5000; i++)
        {
            DabDraft d = Apply(s, Ctx(direction: 0f, index: i));
            movedAlong |= MathF.Abs(d.Position.X) > 1f;
            sumX += d.Position.X;
            sumY += d.Position.Y;
        }
        Assert.True(movedAlong);
        Assert.InRange(sumX / 5000, -0.6, 0.6);   // uniform in +-20: sd of the mean ~0.16
        Assert.InRange(sumY / 5000, -0.6, 0.6);
    }

    [Fact]
    public void Scatter_ScalesWithTheFinalDiameter()
    {
        Scattering s = On(1f);
        var big = new DabDraft(Vector2.Zero, 100f, 1f);
        var c = Ctx(index: 4);
        s.Apply(ref big, in c);
        DabDraft small = Apply(s, c);
        Assert.Equal(small.Position.Y * 5f, big.Position.Y, 1e-3f);
    }

    [Fact]
    public void Copies_GetIndependentOffsets()
    {
        Scattering s = On(1f);
        Assert.NotEqual(Apply(s, Ctx(copy: 0)).Position, Apply(s, Ctx(copy: 1)).Position);
    }

    [Fact]
    public void Count_IsSetOnlyWhenAboveOne_AndJitterStaysWithinBounds()
    {
        Scattering s = On(0f);
        s.Count = 5;
        Assert.Equal(5, Apply(s, Ctx()).Count);

        s.CountJitter = 1f;
        var seen = new HashSet<int>();
        for (int i = 0; i < 2000; i++)
        {
            int n = Apply(s, Ctx(index: i)).Count;
            Assert.InRange(n, 1, 5);
            seen.Add(n);
        }
        Assert.True(seen.Count >= 4);              // genuinely random
    }

    [Fact]
    public void Control_ByPressure_ScalesTheScatter()
    {
        Scattering s = On(1f);
        s.Control.Control = ControlSource.Pressure;
        Assert.Equal(Vector2.Zero, Apply(s, Ctx(pressure: 0f)).Position);
        Assert.NotEqual(Vector2.Zero, Apply(s, Ctx(pressure: 1f)).Position);
    }

    [Fact]
    public void Properties_AreClamped()
    {
        var s = new Scattering { Scatter = 99f, Count = 99, CountJitter = 5f };
        Assert.Equal(Scattering.MaxScatter, s.Scatter);
        Assert.Equal(Scattering.MaxCount, s.Count);
        Assert.Equal(1f, s.CountJitter);
    }

    [Fact]
    public void Scattering_DoesNotChangeTheSizeJitterOfTheFirstDab()
    {
        BrushSettings plain = SizeJitterBrush();
        BrushSettings scattered = SizeJitterBrush();
        scattered.Parameters.Set(On(2f));

        Assert.Equal(First(plain).Diameter, First(scattered).Diameter);
    }

    private static BrushSettings SizeJitterBrush()
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f };
        ShapeDynamics sd = brush.Get<ShapeDynamics>();
        sd.Enabled = true;
        sd.Size.Jitter = 0.8f;
        return brush;
    }

    private static Dab First(BrushSettings brush)
    {
        var dabs = new List<Dab>();
        new StrokeInterpolator().Begin(Vector2.Zero, brush, dabs, 42);
        return dabs[0];
    }

    [Fact]
    public void Interpolator_EmitsCountDabsPerStep_AndSpacingIsUnchanged()
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f }; // 2 px spacing
        Scattering s = brush.Get<Scattering>();
        s.Enabled = true;
        s.Count = 3;
        s.Scatter = 1f;

        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(Vector2.Zero, brush, dabs, 7);
        stroke.Extend(new Vector2(10, 0), brush, dabs);

        Assert.Equal(6 * 3, dabs.Count);           // 6 steps (x = 0..10), 3 copies each
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۲ — UI و تصاویر قبل/بعد",
      body: [
        "پنل Scattering: چک‌باکس فعال‌سازی، اسلایدرهای Scatter و Count و Count jitter، چک‌باکس Both Axes، و ویرایشگر کنترل (شدت). (WPF اجرا نشده.)",
        "برای تصویر فشار، فشار از ۰ تا ۱ در طول ضربه بالا می‌رود: پراکندگی باید از خط تمیز شروع و به پراکنده برسد.",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/Panels/ScatteringPanel.xaml",
          lang: "xaml",
          code: r`
<UserControl x:Class="PaintApp.Wpf.Panels.ScatteringPanel"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             xmlns:c="clr-namespace:PaintApp.Wpf.Controls">
    <Border Background="#2A2A30" Padding="10" Margin="6" CornerRadius="6">
        <StackPanel>
            <CheckBox Content="Scattering" IsChecked="{Binding Enabled}" Foreground="White" FontWeight="Bold" Margin="0,0,0,6" />
            <c:ParamSlider Label="Scatter" Minimum="0" Maximum="5" Value="{Binding Scatter, Mode=TwoWay}" />
            <CheckBox Content="Both axes" IsChecked="{Binding BothAxes}" Foreground="White" Margin="0,2,0,4" />
            <c:ParamSlider Label="Count" Minimum="1" Maximum="16" Value="{Binding Count, Mode=TwoWay}" />
            <c:ParamSlider Label="Count jitter" Minimum="0" Maximum="1" Value="{Binding CountJitter, Mode=TwoWay}" />
            <c:DynamicValueEditor DataContext="{Binding Control}" Header="Scatter Control" MinimumLabel="Min scatter" />
        </StackPanel>
    </Border>
</UserControl>
`,
        },
        {
          path: "src/PaintApp.Wpf/Panels/ScatteringPanel.xaml.cs",
          lang: "csharp",
          code: r`
using System.Windows.Controls;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Wpf.Panels;

public partial class ScatteringPanel : UserControl
{
    public ScatteringPanel()
    {
        InitializeComponent();
        ParameterPanel.Bind<Scattering>(this);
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
    </StackPanel>
</UserControl>
`,
        },
        {
          path: "tools/PaintApp.Preview/Figures10.cs",
          lang: "csharp",
          code: r`
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Preview;

public static class Figures10
{
    private static BrushSettings Brush(Action<Scattering>? configure = null, float diameter = 16f, float spacing = 0.6f)
    {
        var brush = new BrushSettings { Diameter = diameter, Spacing = spacing, Hardness = 1f, PressureControlsSize = false };
        if (configure is not null)
        {
            Scattering s = brush.Get<Scattering>();
            s.Enabled = true;
            configure(s);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l10-scatter", Brush(), Brush(s => s.Scatter = 1.5f), Paths.Wave(amplitude: 20f), Seed: 5);

            yield return new Figure("l10-both-axes",
                Brush(s => s.Scatter = 1.5f),
                Brush(s => { s.Scatter = 1.5f; s.BothAxes = true; }),
                Paths.Wave(amplitude: 20f), Seed: 5);

            yield return new Figure("l10-count",
                Brush(s => s.Scatter = 1f, diameter: 12f, spacing: 1.2f),
                Brush(s => { s.Scatter = 1f; s.Count = 4; s.CountJitter = 0.5f; }, diameter: 12f, spacing: 1.2f),
                Paths.Wave(amplitude: 20f), Seed: 6);

            yield return new Figure("l10-scatter-pressure",
                Brush(s => s.Scatter = 1.5f),
                Brush(s => { s.Scatter = 1.5f; s.Control.Control = ControlSource.Pressure; }),
                Paths.Wave(amplitude: 20f), Seed: 5, Pressure: t => t);
        }
    }
}
`,
        },
      ],
      figures: [
        {
          src: "figures/l10-scatter.png",
          alt: "قبل: Scatter=۰؛ بعد: Scatter=۱٫۵",
          caption: "Scatter — چپ: ۰ (مهرها روی مسیر)، راست: ۱٫۵ (پراکندگی عمود بر مسیر).",
        },
        {
          src: "figures/l10-both-axes.png",
          alt: "قبل: فقط عمود؛ بعد: Both Axes",
          caption: "Both Axes — چپ: فقط عمود بر مسیر، راست: در راستای مسیر هم پراکنده (همان seed).",
        },
        {
          src: "figures/l10-count.png",
          alt: "قبل: Count=۱؛ بعد: Count=۴ با jitter",
          caption: "Count و Count Jitter — چپ: ۱، راست: ۴ با jitter=۰٫۵ (تراکم بیشتر و نامنظم).",
        },
        {
          src: "figures/l10-scatter-pressure.png",
          alt: "قبل: Scatter ثابت؛ بعد: Control=Pressure",
          caption: "Control = Pressure — فشار در طول ضربه زیاد می‌شود؛ راست: پراکندگی از خط تمیز آغاز و رشد می‌کند.",
        },
      ],
    },
  ],
  changes: [
    "جدید (Core): `Scattering`. جدید (Wpf): `ScatteringPanel`؛ تغییر: `BrushPanels.xaml`.",
    "جدید (ابزار): `Figures10.cs`. جدید (تست): `ScatteringTests` (۱۰).",
    "بدون تغییر: `DabPipeline`، رندرر/شیدر، `StrokeInterpolator` (قابلیت Count از درس ۶ آماده بود).",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) نوک تصویری + Scatter=۱ + Count=۳: دسته‌ی مهرها دور مسیر پراکنده شوند؛ Undo/Redo همان شکل را برگرداند.",
      "Both axes را روشن/خاموش کنید و ضربه‌ی تند بزنید.",
      "Count=۱۶ و Flow=۱: سنگینی رسم و چگالی زیاد را ببینید (دلیل تمرین ۳).",
    ],
    automated: [
      "ScatteringTests (۱۰): بی‌اثر در صفر، عمود بودن و کران `S·D`، Both Axes، تناسب با قطر، استقلال نسخه‌ها، Count/Count Jitter، کنترل فشار، clamp، استقلال از کانال قطر، ادغام با Interpolator.",
      "۱۰۱ تست قبلی بدون تغییر.",
    ],
    commonErrors: [
      {
        error: "پراکندگی با ضربه‌ی افقی عمودی است و با ضربه‌ی عمودی افقی",
        cause: "طبق طراحی: جابه‌جایی عمود بر جهت است.",
        fix: "برای پراکندگی «همه‌سو» Both Axes را روشن کنید.",
      },
      {
        error: "ضربه‌ی سنگین و کند با Count زیاد",
        cause: "هر نسخه یک instance جدا و یک اجرای کامل خط‌لوله است.",
        fix: "Count را محدود کنید (≤۱۶ در UI) و flow را تقسیم کنید؛ در آینده‌ی دور batching چندنسخه‌ای را بسنجید.",
      },
      {
        error: "dabهای پراکنده بعد از Undo جا می‌مانند/ناقص پاک می‌شوند",
        cause: "dirty rect از موقعیت اصلی (نه پراکنده) ساخته شده است.",
        fix: "`Dab.Bounds` از `Position` نهایی می‌آید؛ مطمئن شوید dirty rect از dabهای خروجی خط‌لوله ساخته می‌شود.",
      },
    ],
    debug: [
      "Scatter را روی ۰ و Count را ۱ بگذارید تا مطمئن شوید مرحله بی‌اثر است؛ سپس یکی‌یکی روشن کنید.",
      "با `CpuStrokeRaster` و seed ثابت دو بار تصویر بگیرید: باید دقیقاً یکی باشند.",
    ],
  },
  projectManagement: {
    title: "یکپارچگی با بقیه و سنجش کارایی",
    points: [
      "**معیار پذیرش**: هر پارامتر جدید باید «بی‌اثر در حالت پیش‌فرض» باشد و تست داشته باشد که تنظیمات پیش‌فرض خروجی را عوض نمی‌کند.",
      "**بودجه‌ی کارایی**: قبل از انتشار، یک ضربه‌ی ۱۰۰۰ پیکسلی با Count=۱۶ را روی ویندوز زمان بگیرید (در این محیط انجام نشد؛ آزمایش نشده).",
      "**ADR-0007**: «Count با اجرای کامل خط‌لوله برای هر نسخه» (دلیل: jitter مستقل برای هر مهر).",
    ],
    example: {
      path: "commands/10-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/10-scattering
git add -A && git commit -m "test: scattering offsets, count, control"
git add -A && git commit -m "feat(core): Scattering parameter (order 300)"
git add -A && git commit -m "feat(wpf): scattering panel; tools: figures 10"
node scripts/course.mjs figures 10
git tag lesson-10
`,
    },
  },
  exercises: [
    {
      q: "با Scatter=۲ و قطر ۱۰، بیشینه‌ی فاصله از مسیر چقدر است؟",
      answer: "`A·D = 2 × 10 = 20` پیکسل در هر سو (بازه‌ی [−۲۰, ۲۰)).",
    },
    {
      q: "چرا `dab.Count` فقط وقتی `Count > 1` است نوشته می‌شود؟",
      answer: "تا مرحله‌ی دیگری (مثلاً Dual Brush در آینده) که Count می‌گذارد، با مقدار پیش‌فرض ۱ این پارامتر بازنویسی نشود. ترتیب Order نیز مهم است.",
    },
    {
      q: "flow هر نسخه را بر Count تقسیم کنید تا چگالی ثابت بماند.",
      answer: "در `Apply`: `dab.Flow /= n` (آزمایش نشده؛ برای n>1). اثر: خطوط پراکنده روشن‌تر ولی چگالی کل مشابه. توجه: برای flow کم در بافر RGBA8 دقت از دست می‌رود (درس ۵).",
      answerCode: r`
// آزمایش نشده — داخل Scattering.Apply، بعد از محاسبه‌ی n
if (n > 1) dab.Flow /= n;
`,
    },
  ],
  resources: [
    {
      title: "Photoshop — Scattering options (Both Axes، Count، Count Jitter؛ صفحه‌ی helpx با ابزار این محیط باز نشد)",
      url: "https://helpx.adobe.com/photoshop/using/brush-settings.html",
      kind: "official",
      verified: false,
    },
    {
      title: "Photoshop 101: Master Photoshop's Brush Panel — 99designs (توصیف Scatter/Count؛ فقط در نتایج جست‌وجو)",
      url: "https://99designs.com/blog/design-tutorials/photoshop-brush-panel-tutorial/",
      kind: "community",
      verified: false,
    },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ای از .NET 10/11 لازم نبود.",
};
