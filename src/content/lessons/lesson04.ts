import type { Lesson } from "../types";

const r = String.raw;

export const lesson04: Lesson = {
  id: "04-pressure",
  order: 4,
  title: "فشار قلم",
  subtitle: "StylusPoint، منحنی فشار، هموارسازی و تغییر اندازه‌ی dab در طول مسیر",
  minutes: 70,
  tags: ["فشار قلم", "Stylus", "PressureFactor", "منحنی", "interpolation", "سازگاری عقب‌رو"],
  problem: {
    story: [
      "با ماوس، هر ضربه یک‌شکل است. با قلم گرافیکی، نقاش با فشار دست ضخامت و حس خط را کنترل می‌کند. ورودی ما باید «موقعیت + فشار» باشد و `StrokeInterpolator` باید فشار را هم مثل موقعیت بین دو نمونه درون‌یابی کند، وگرنه ضخامت پله‌پله می‌شود.",
      "یک قید مهندسی هم داریم: نباید تست‌های درس ۲ را خراب کنیم و ماوس همچنان باید کار کند (فشار ثابت ۱).",
    ],
    goals: [
      "نوع `StrokePoint(Position, Pressure)` و مسیر ورودی قلم در WPF.",
      "`PressureCurve` (گاما) و `PressureSmoother` برای نرم‌کردن نویز.",
      "اندازه‌ی dab تابع فشار؛ spacing متناسب با قطر همان dab.",
      "تغییر API بدون شکستن تست‌های قبلی (overload سازگار).",
    ],
  },
  prerequisites: ["درس ۲ و ۳ (StrokeInterpolator، BrushSettings، DeferredActions)", "قلم گرافیکی برای تست واقعی (اختیاری؛ بدون آن فقط ماوس کار می‌کند)"],
  solutions: [
    {
      name: "راه‌حل الف: فقط رویدادهای ماوس",
      description: "فشار را نادیده بگیریم یا از روی سرعت ماوس شبیه‌سازی کنیم.",
      pros: ["هیچ کد جدیدی لازم نیست"],
      cons: ["برای کاربر قلم‌دار قابل‌قبول نیست", "شبیه‌سازی با سرعت حس طبیعی ندارد"],
    },
    {
      name: "راه‌حل ب: رویدادهای Stylus در WPF (StylusPoint.PressureFactor)",
      description:
        "روی کنترل، StylusDown/Move/Up را مدیریت می‌کنیم. `GetStylusPoints` همه‌ی نمونه‌های تجمع‌یافته از رویداد قبل را می‌دهد و `PressureFactor` عددی بین ۰ و ۱ است.",
      pros: ["API رسمی و مستند WPF", "چند نمونه در هر رویداد؛ خط نرم‌تر از ماوس", "بدون P/Invoke"],
      cons: [
        "رفتار دقیق پشته‌ی ورودی (WISP یا WM_POINTER) و تفاوت‌های درایور را باید روی ماشین واقعی سنجید",
        "رویداد ماوس ارتقایافته (promoted) هم می‌آید و باید فیلتر شود",
      ],
      chosen: true,
    },
    {
      name: "راه‌حل ج: WM_POINTER مستقیم با P/Invoke یا Wintab",
      description: "پیام‌های سطح پایین ویندوز را بخوانیم تا کنترل کامل داشته باشیم (تیلت، چرخش، نرخ نمونه بالا).",
      pros: ["کنترل و اطلاعات بیشتر", "ممکن است تأخیر کمتر"],
      cons: ["کد ویندوزی ناامن/پیچیده", "زمان یادگیری و نگهداری زیاد", "برای این مرحله‌ی دوره بیش از نیاز"],
    },
  ],
  decision:
    "راه‌حل ب. API رسمی WPF برای ۹۰٪ نیاز کافی است و منطق ما (Core) به منبع ورودی وابسته نیست: هر چیزی که `StrokePoint` تولید کند (ماوس، Stylus، فایل ضبط‌شده در تست) کار می‌کند. اگر بعداً نیاز به ویژگی‌های سطح پایین بود، فقط لایه‌ی ورودی عوض می‌شود.",
  design: {
    text: [
      "داده: `StrokePoint(Vector2 Position, float Pressure)`. فشار **خام** هنگام ورود به سیستم نرم می‌شود (EMA)، سپس در interpolator بین دو نقطه خطی درون‌یابی می‌شود، و در لحظه‌ی ساخت هر dab از **منحنی** می‌گذرد: `قطر = D × (min + (1−min) × curve(p))`.",
      "ترتیب مهم است: درون‌یابی روی فشار خام، منحنی روی نتیجه. اگر ترتیب عکس باشد (منحنی، سپس درون‌یابی) خروجی بین نقاط فرق می‌کند و تست‌پذیری ما هم پیچیده‌تر می‌شود.",
      "spacing حالا باید به قطر **همان dab** وابسته باشد، نه قطر پایه. وقتی قلم سبک است و dabها کوچک‌اند، فاصله‌شان هم کم می‌شود تا خط ممتد بماند.",
    ],
    diagram: r`
 Stylus / Mouse
     │ raw pressure 0..1      (mouse: 1.0)
     ▼
 PressureSmoother (EMA)  ──▶  StrokePoint(pos, p)
                                   │
                                   ▼
        StrokeInterpolator:  p(t) = lerp(p0, p1, t)
                                   │   per dab
                                   ▼
        diameter = D·(min + (1-min)·curve(p))      spacing = max(1, diameter·S)
                                   │
                                   ▼
                              Dab(pos, diameter)

 منحنی فشار (curve = p^gamma)
 out│        gamma<1 (نرم)      gamma=1       gamma>1 (سفت)
  1 │               ____..---      /            |        _/
    │         _..--'              /             |     _.-'
  0 └────────────────── p        /___           |__.-'
`,
    diagramCaption: "شکل ۱: مسیر فشار در سیستم و تأثیر گاما بر پاسخ قلم.",
  },
  steps: [
    {
      title: "گام ۱ — نوع‌ها: StrokePoint، PressureCurve، PressureSmoother",
      body: [
        "`PressureCurve` را `readonly record struct` گرفته‌ایم؛ یعنی مقدار غیرقابل‌تغییر. این انتخاب عمدی است: `BrushSettings.Clone()` (از درس ۲) کپی سطحی می‌گیرد، و اگر منحنی یک کلاس قابل‌تغییر بود، تغییر UI وسط ضربه روی ضربه‌ی در حال رسم اثر می‌گذاشت (اشتراک ناخواسته‌ی ارجاع).",
        "`PressureSmoother` یک میانگین متحرک نمایی است: `v += α (raw − v)`. α کوچک‌تر = نرم‌تر ولی با تأخیر بیشتر.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Input/StrokePoint.cs",
          lang: "csharp",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Input;

/// <summary>A sample of the pointer: canvas position and pressure in 0..1 (mouse = 1).</summary>
public readonly record struct StrokePoint(Vector2 Position, float Pressure = 1f);
`,
        },
        {
          path: "src/PaintApp.Core/Input/PressureCurve.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Core.Input;

/// <summary>Maps raw pressure to effective pressure: out = in^Gamma. Immutable on purpose (see Clone of BrushSettings).</summary>
public readonly record struct PressureCurve(float Gamma = 1f)
{
    public const float MinGamma = 0.1f;
    public const float MaxGamma = 4f;

    public float Apply(float pressure)
    {
        float p = Math.Clamp(pressure, 0f, 1f);
        float gamma = Math.Clamp(Gamma, MinGamma, MaxGamma);
        return MathF.Pow(p, gamma);
    }
}
`,
        },
        {
          path: "src/PaintApp.Core/Input/PressureSmoother.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Core.Input;

/// <summary>Exponential moving average to tame noisy pressure sensors.</summary>
public sealed class PressureSmoother(float alpha = 0.5f)
{
    private float _value;
    private bool _hasValue;

    public void Reset() => _hasValue = false;

    public float Smooth(float raw)
    {
        raw = Math.Clamp(raw, 0f, 1f);
        if (!_hasValue)
        {
            _value = raw; // the first sample passes through unchanged
            _hasValue = true;
        }
        else
        {
            _value += alpha * (raw - _value);
        }
        return _value;
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۲ — BrushSettings و StrokeInterpolator با فشار",
      body: [
        "`BrushSettings` سه ویژگی جدید می‌گیرد و دو تابع کمکی: `DiameterAt(pressure)` و `SpacingFor(diameter)`. ویژگی قبلی `SpacingInPixels` را نگه می‌داریم تا تست‌های قدیمی بدون تغییر بماند.",
        "در `StrokeInterpolator` متدهای جدیدی با `StrokePoint` اضافه شده و متدهای قدیمی (با `Vector2`) فقط به آن‌ها با فشار ۱ ارجاع می‌دهند. این الگوی **overload سازگار** است: API را بدون شکستن مصرف‌کننده‌ها تکامل می‌دهیم.",
        "در حلقه، فشار با `float.Lerp` بین فشار نقطه‌ی قبل و فعلی درون‌یابی می‌شود. (این تابع جزو generic math است که از .NET 7 وجود دارد؛ نه جدید.)",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Brushes/BrushSettings.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۲: ویژگی‌های فشار، DiameterAt و SpacingFor.",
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

    /// <summary>Diameter fraction at zero pressure (0..1).</summary>
    public float MinSizeFraction
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 0.15f;

    /// <summary>A value type, so Clone() copies it and a running stroke cannot be affected by the UI.</summary>
    public PressureCurve PressureCurve { get; set; } = new(1f);

    public float DiameterAt(float pressure)
    {
        if (!PressureControlsSize) return Diameter;

        float t = PressureCurve.Apply(pressure);
        float fraction = MinSizeFraction + (1f - MinSizeFraction) * t;
        return MathF.Max(1f, Diameter * fraction);
    }

    /// <summary>Spacing in canvas pixels for the base diameter; never below 1 px.</summary>
    public float SpacingInPixels => SpacingFor(Diameter);

    /// <summary>Spacing for a dab of the given diameter; never below 1 px so loops always terminate.</summary>
    public float SpacingFor(float diameter) => MathF.Max(1f, diameter * Spacing);

    public BrushSettings Clone() => (BrushSettings)MemberwiseClone();
}
`,
        },
        {
          path: "src/PaintApp.Core/Brushes/StrokeInterpolator.cs",
          lang: "csharp",
          note: "تغییر نسبت به درس ۲: نسخه‌های StrokePoint + درون‌یابی فشار + spacing بر اساس قطر هر dab.",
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

    // ---- compatible overloads (lesson 2 API): a mouse sample has full pressure ----
    public void Begin(Vector2 start, BrushSettings brush, List<Dab> output) =>
        Begin(new StrokePoint(start), brush, output);

    public void Extend(Vector2 to, BrushSettings brush, List<Dab> output) =>
        Extend(new StrokePoint(to), brush, output);

    // ---- lesson 4 API ----
    public void Begin(StrokePoint start, BrushSettings brush, List<Dab> output)
    {
        IsActive = true;
        _last = start;

        float diameter = brush.DiameterAt(start.Pressure);
        output.Add(new Dab(start.Position, diameter));
        _untilNextDab = brush.SpacingFor(diameter);
    }

    public void Extend(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;

        Vector2 delta = to.Position - _last.Position;
        float length = delta.Length();
        if (length <= 1e-6f)
        {
            _last = _last with { Pressure = to.Pressure }; // pen pressed harder without moving
            return;
        }

        Vector2 direction = delta / length;
        float travelled = 0f;

        while (length - travelled >= _untilNextDab)
        {
            travelled += _untilNextDab;

            float pressure = float.Lerp(_last.Pressure, to.Pressure, travelled / length);
            float diameter = brush.DiameterAt(pressure);
            output.Add(new Dab(_last.Position + direction * travelled, diameter));

            _untilNextDab = brush.SpacingFor(diameter);
        }

        _untilNextDab -= length - travelled; // carry the remainder into the next segment
        _last = to;
    }

    public void End() => IsActive = false;
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/PressureTests.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class PressureTests
{
    [Fact]
    public void Curve_Gamma1IsIdentity_Gamma2Squares_InputIsClamped()
    {
        Assert.Equal(0.7f, new PressureCurve(1f).Apply(0.7f), 1e-5f);
        Assert.Equal(0.25f, new PressureCurve(2f).Apply(0.5f), 1e-5f);
        Assert.Equal(0f, new PressureCurve(1f).Apply(-3f));
        Assert.Equal(1f, new PressureCurve(1f).Apply(9f));
    }

    [Fact]
    public void DiameterAt_MapsPressureBetweenMinAndFull()
    {
        var brush = new BrushSettings { Diameter = 100f, MinSizeFraction = 0.2f };

        Assert.Equal(20f, brush.DiameterAt(0f), 1e-3f);
        Assert.Equal(60f, brush.DiameterAt(0.5f), 1e-3f);
        Assert.Equal(100f, brush.DiameterAt(1f), 1e-3f);
    }

    [Fact]
    public void DiameterAt_Gamma2_Pressure05_Is17Point5_ForDiameter40Min025()
    {
        var brush = new BrushSettings
        {
            Diameter = 40f,
            MinSizeFraction = 0.25f,
            PressureCurve = new PressureCurve(2f),
        };

        Assert.Equal(17.5f, brush.DiameterAt(0.5f), 1e-3f); // 40 * (0.25 + 0.75 * 0.25)
    }

    [Fact]
    public void PressureDisabled_AlwaysUsesFullDiameter()
    {
        var brush = new BrushSettings { Diameter = 100f, PressureControlsSize = false };
        Assert.Equal(100f, brush.DiameterAt(0f));
    }

    [Fact]
    public void Interpolator_RampsDiameterAlongTheLine()
    {
        var brush = new BrushSettings { Diameter = 10f, MinSizeFraction = 0.2f };
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();

        stroke.Begin(new StrokePoint(Vector2.Zero, 0f), brush, dabs);
        stroke.Extend(new StrokePoint(new Vector2(100, 0), 1f), brush, dabs);

        Assert.Equal(2f, dabs[0].Diameter, 1e-3f);
        Assert.Equal(10f, dabs[^1].Diameter, 0.5f);
        for (int i = 1; i < dabs.Count; i++)
            Assert.True(dabs[i].Diameter >= dabs[i - 1].Diameter - 1e-4f, "diameter must not shrink");
    }

    [Fact]
    public void LightPressure_ProducesDenserDabsThanFullPressure()
    {
        var brush = new BrushSettings { Diameter = 40f, MinSizeFraction = 0.1f };

        int Count(float pressure)
        {
            var dabs = new List<Dab>();
            var stroke = new StrokeInterpolator();
            stroke.Begin(new StrokePoint(Vector2.Zero, pressure), brush, dabs);
            stroke.Extend(new StrokePoint(new Vector2(200, 0), pressure), brush, dabs);
            return dabs.Count;
        }

        Assert.True(Count(0.1f) > Count(1f)); // smaller dabs -> smaller spacing -> more dabs
    }

    [Fact]
    public void Smoother_FirstSamplePasses_ThenMovesHalfwayWithAlphaHalf()
    {
        var smoother = new PressureSmoother(0.5f);

        Assert.Equal(1f, smoother.Smooth(1f));
        Assert.Equal(0.5f, smoother.Smooth(0f), 1e-5f);

        smoother.Reset();
        Assert.Equal(0f, smoother.Smooth(0f));
    }

    [Fact]
    public void Clone_CopiesPressureCurveByValue()
    {
        var original = new BrushSettings { PressureCurve = new PressureCurve(2f) };
        var copy = original.Clone();

        copy.PressureCurve = new PressureCurve(0.5f);

        Assert.Equal(2f, original.PressureCurve.Gamma);
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۳ — ورودی Stylus در WPF",
      body: [
        "برای قلم، رویدادهای `StylusDown/Move/Up` را به کنترل وصل می‌کنیم. `e.GetStylusPoints(GlControl)` همه‌ی نمونه‌های تازه را برمی‌گرداند؛ هر کدام `PressureFactor` دارد. برای ماوس همان مسیر قبلی با فشار ۱.",
        "مشکل رایج: WPF برای هر رویداد قلم، رویداد ماوس «ارتقایافته» هم می‌فرستد. اگر آن را فیلتر نکنیم، هر ضربه دوبار ثبت می‌شود. راه ساده: در رویدادهای ماوس اگر `e.StylusDevice != null` بود برگرد.",
        "کد مشترک شروع/ادامه‌ی ضربه را در `BeginStroke` و `ExtendStroke` جمع کردیم تا ماوس و قلم از یک مسیر بگذرند. این refactor اتفاق‌افتاده تا از تکرار جلوگیری شود.",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/MainWindow.xaml",
          lang: "xaml",
          note: "تغییر نسبت به درس ۳: کنترل‌های فشار + رویدادهای Stylus.",
          code: r`
<Window x:Class="PaintApp.Wpf.MainWindow"
        xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:gl="clr-namespace:OpenTK.Wpf;assembly=GLWpfControl"
        Title="PaintApp" Width="1360" Height="800" Background="#202024">
    <DockPanel>
        <Border DockPanel.Dock="Top" Background="#2A2A30" Padding="10,8">
            <StackPanel Orientation="Horizontal" TextElement.Foreground="White">
                <Button x:Name="UndoButton" Content="Undo (Ctrl+Z)" IsEnabled="False" Padding="10,2" Margin="0,0,6,0" Click="OnUndoClick" />
                <Button x:Name="RedoButton" Content="Redo (Ctrl+Y)" IsEnabled="False" Padding="10,2" Margin="0,0,24,0" Click="OnRedoClick" />
                <RadioButton x:Name="PaintRadio" Content="Brush" IsChecked="True" Margin="0,0,12,0" VerticalAlignment="Center" />
                <RadioButton x:Name="EraseRadio" Content="Eraser" Margin="0,0,24,0" VerticalAlignment="Center" />
                <TextBlock Text="Size" Margin="0,0,8,0" VerticalAlignment="Center" />
                <Slider x:Name="SizeSlider" Minimum="1" Maximum="200" Value="24" Width="130" Margin="0,0,16,0" VerticalAlignment="Center" />
                <TextBlock Text="Hardness" Margin="0,0,8,0" VerticalAlignment="Center" />
                <Slider x:Name="HardnessSlider" Minimum="0" Maximum="1" Value="0.7" Width="110" Margin="0,0,24,0" VerticalAlignment="Center" />
                <CheckBox x:Name="PressureCheck" Content="Pressure → size" IsChecked="True" Margin="0,0,12,0" VerticalAlignment="Center" Foreground="White" />
                <TextBlock Text="Min size" Margin="0,0,8,0" VerticalAlignment="Center" />
                <Slider x:Name="MinSizeSlider" Minimum="0" Maximum="1" Value="0.15" Width="90" Margin="0,0,16,0" VerticalAlignment="Center" />
                <TextBlock Text="Curve (gamma)" Margin="0,0,8,0" VerticalAlignment="Center" />
                <Slider x:Name="GammaSlider" Minimum="0.3" Maximum="3" Value="1" Width="90" VerticalAlignment="Center" />
            </StackPanel>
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
          note: "تغییر نسبت به درس ۳: BeginStroke/ExtendStroke مشترک، مسیر Stylus، فیلتر ماوس ارتقایافته.",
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
    private PixelRect _strokeDirty;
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

        _gpu.RunAll();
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

    // ---------- coordinates ----------

    /// <summary>Device-independent units (WPF) to canvas pixels.</summary>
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
        _brush.PressureControlsSize = PressureCheck.IsChecked == true;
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
        string name = _strokeBrush.Mode == BrushMode.Erase ? "Erase" : "Brush stroke";
        _gpu.Enqueue(() => CommitStroke(name));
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
        if (e.StylusDevice is not null || e.ChangedButton != MouseButton.Left) return; // promoted from pen/touch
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
        StylusPointCollection collected = e.GetStylusPoints(GlControl); // all samples since the last event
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
          title: "چه چیزی آزمایش نشده؟",
          text: "کامپایل با SDK 11 انجام شده، ولی اجرا با قلم واقعی نه. تأییدنشده: (۱) این‌که روی .NET 11 پشته‌ی پیش‌فرض ورودی قلم WPF کدام است (WISP یا WM_POINTER)؛ مستندات رسمی که پیدا کردم فقط سوییچ اختیاری `EnablePointerSupport` را برای .NET Framework 4.7 توضیح می‌دهد. (۲) رفتار `CaptureStylus`. (۳) این‌که `StylusDevice` در رویدادهای ماوس ارتقایافته همیشه null نیست؛ منطق فیلتر بر همین فرض است.",
        },
      ],
    },
  ],
  changes: [
    "جدید: `StrokePoint`, `PressureCurve`, `PressureSmoother` (Core/Input).",
    "تغییر: `BrushSettings` (فشار و DiameterAt/SpacingFor)، `StrokeInterpolator` (نسخه‌های StrokePoint، درون‌یابی فشار، spacing به‌ازای قطر هر dab).",
    "سازگاری: overloadهای قدیمی `Begin/Extend(Vector2)` باقی ماندند؛ تست‌های درس ۲ بدون تغییر سبز ماندند.",
    "تغییر UI: چهار کنترل فشار؛ `MainWindow` مسیر مشترک BeginStroke/ExtendStroke و رویدادهای Stylus.",
    "بدون تغییر: `BrushRenderer` (قطر هر dab از قبل در instance بود، بنابراین GPU کد جدیدی نخواست).",
  ],
  testing: {
    manual: [
      "با قلم: فشار سبک خط نازک، فشار زیاد خط ضخیم. روی ضربه‌ی کند تغییرات صاف باشد (پله‌پله نشود).",
      "با ماوس: ضربه‌ی یکنواخت (فشار ۱) مثل درس قبل.",
      "کنترل «Pressure → size» را خاموش کنید: قلم هم ضخامت ثابت بدهد.",
      "گاما را ۰٫۵ و ۲ امتحان کنید: واکنش به فشار سبک‌تر/سفت‌تر.",
      "بررسی ضربه‌ی دوبل: هر ضربه‌ی قلم فقط یک بار در Undo ثبت شود (فیلتر ماوس ارتقایافته).",
    ],
    automated: [
      "PressureTests (۸): منحنی، نگاشت قطر، مثال تمرین، غیرفعال‌کردن فشار، شیب قطر روی خط، چگالی بیشتر برای فشار کم، هموارساز، کپی مقداری منحنی.",
      "تست‌های درس ۲ (StrokeInterpolator) بدون تغییر همچنان اجرا می‌شوند.",
    ],
    commonErrors: [
      {
        error: "هر ضربه‌ی قلم دوبار رسم می‌شود",
        cause: "رویداد ماوس ارتقایافته هم پردازش می‌شود.",
        fix: "در رویدادهای ماوس اگر `e.StylusDevice != null` بود نادیده بگیرید.",
      },
      {
        error: "خط پله‌پله و ضخامتش ناگهانی می‌پرد",
        cause: "فشار درون‌یابی نمی‌شود یا نرم‌سازی (EMA) نداریم؛ یا از `Mouse.GetPosition` تک‌نمونه‌ای به‌جای `GetStylusPoints` استفاده شده.",
        fix: "از همه‌ی نمونه‌های `GetStylusPoints` استفاده کنید و `PressureSmoother` را فعال نگه دارید.",
      },
      {
        error: "سر ضربه یک نقطه‌ی بزرگ یا کوچک عجیب می‌افتد",
        cause: "اولین نمونه‌ی قلم معمولاً فشار نامعتبر/صفر دارد.",
        fix: "حداقل اندازه (`MinSizeFraction`) و رد کردن نمونه‌ی اول یا جایگزینی با دومی را بررسی کنید.",
      },
      {
        error: "اشتباه‌گرفتن واحد: نقطه‌ی قلم جابه‌جا کشیده می‌شود",
        cause: "X/Y قلم نسبت به عنصر و بر حسب واحد WPF است؛ بدون ضریب DPI به ViewTransform داده شده.",
        fix: "همان `ToCanvas(dipX, dipY)` را برای قلم هم استفاده کنید.",
      },
    ],
    debug: [
      "یک پنل Debug بسازید که آخرین `PressureFactor` خام و صاف‌شده را نمایش دهد؛ دیدن عدد، نیمی از مشکل است.",
      "اگر قلم دارید ولی فشار همیشه ۱ است: درایور (Wacom/Windows Ink) و ‹Use Windows Ink› را بررسی کنید؛ و ببینید `e.StylusDevice` در رویدادها null نباشد.",
      "برای تست بدون قلم: یک تابع بنویسید که مسیر ضبط‌شده‌ی `StrokePoint` را پخش کند. چون Core از ورودی مستقل است، همان مسیر را می‌توان در تست واحد هم اجرا کرد.",
    ],
  },
  projectManagement: {
    title: "تغییر API بدون شکستن مصرف‌کننده‌ها",
    points: [
      "**Overload سازگار** به‌جای تغییر امضا: تست‌های قدیمی بدون ویرایش سبز ماندند. اگر مجبور شدید تست قدیمی را ویرایش کنید، یعنی رفتار عمومی را شکسته‌اید.",
      "**Refactor جدا از ویژگی**: استخراج `BeginStroke/ExtendStroke` یک commit مستقل با پیام `refactor:` است؛ بعد ویژگی `feat:` می‌آید. در بررسی کد، تغییر ساختاری و تغییر رفتاری قاطی نمی‌شوند.",
      "**Spike برای سخت‌افزار**: قبل از طراحی نهایی، یک شاخه‌ی کوچک برای «فقط چاپ فشار قلم» بسازید و با چند قلم/تبلت بسنجید. نتیجه را در Issue بنویسید.",
      "**Issue با برچسب risk:hardware**: قابلیت‌هایی که روی دستگاه خاص آزموده نشده‌اند صریحاً برچسب بگیرند تا کسی خیال نکند آزموده شده‌اند.",
    ],
    example: {
      path: "commands/06-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/4-pressure
git add -A && git commit -m "refactor(wpf): share BeginStroke/ExtendStroke between input sources"
git add -A && git commit -m "feat(core): StrokePoint, PressureCurve, PressureSmoother"
git add -A && git commit -m "feat(core): pressure-aware interpolation, compatible overloads"
git add -A && git commit -m "feat(wpf): stylus input path; ignore promoted mouse events"
git tag lesson-04
`,
    },
  },
  exercises: [
    {
      q: "قطر پایه ۴۰، MinSizeFraction برابر ۰٫۲۵، گاما ۲ و فشار ۰٫۵. قطر dab چند است؟",
      answer: "منحنی: ۰٫۵² = ۰٫۲۵. ضریب: ۰٫۲۵ + ۰٫۷۵ × ۰٫۲۵ = ۰٫۴۳۷۵. قطر = ۴۰ × ۰٫۴۳۷۵ = ۱۷٫۵. این مقدار در تست `DiameterAt_Gamma2_Pressure05_Is17Point5...` اجرا و تأیید شده است.",
    },
    {
      q: "چرا `PressureSmoother` تأخیر ایجاد می‌کند و چه چیزی را با کاهش α از دست می‌دهیم؟",
      answer:
        "EMA در هر نمونه فقط α از اختلاف را جبران می‌کند؛ بنابراین هنگام تغییر ناگهانی فشار، خروجی چند نمونه طول می‌کشد تا برسد (تأخیر). α کوچک‌تر نویز را بیشتر حذف می‌کند ولی پاسخ را کندتر می‌کند؛ نقاش «کشش» حس می‌کند. معمولاً α را به کاربر نمی‌دهند و با تنظیم پیش‌فرض ۰٫۴ تا ۰٫۶ شروع می‌کنند (این بازه‌ی پیشنهادی من است، منبع رسمی ندارد).",
    },
    {
      q: "پشتیبانی از «سر پاک‌کن» قلم (وقتی قلم را برمی‌گردانید) را اضافه کنید.",
      hint: "`StylusDevice` یک ویژگی برای وارونه‌بودن قلم دارد. در BeginStroke حالت براش را موقتاً Erase کنید.",
      answer:
        "در OnStylusDown، اگر `e.StylusDevice.Inverted` درست بود، مقدار `_brush.Mode` را بعد از `ApplyUiToBrush` به Erase تغییر دهید. این تکه در پروژه‌ی ساخته‌شده نیست و آزمایش (حتی کامپایل) نشده است؛ نام دقیق ویژگی را در مستندات StylusDevice تأیید کنید.",
      answerCode: r`
// inside BeginStroke after ApplyUiToBrush(), for the stylus path only:
// if (e.StylusDevice?.Inverted == true) _brush.Mode = BrushMode.Erase;
`,
    },
  ],
  resources: [
    { title: "StylusPoint.PressureFactor (Microsoft Learn)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.input.styluspoint.pressurefactor", kind: "official", verified: true },
    { title: "StylusDevice.GetStylusPoints (Microsoft Learn)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.input.stylusdevice.getstylusPoints", kind: "official", verified: true },
    { title: "StylusDevice (Microsoft Learn)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.input.stylusdevice", kind: "official", verified: true },
    { title: "Getting started with ink (WPF)", url: "https://learn.microsoft.com/en-us/dotnet/desktop/wpf/advanced/getting-started-with-ink", kind: "official", verified: true },
    { title: "Mitigation: Pointer-based touch and stylus support (.NET Framework)", url: "https://learn.microsoft.com/en-us/dotnet/framework/migration-guide/mitigation-pointer-based-touch-and-stylus-support", kind: "official", verified: true },
    { title: "WM_POINTER input routing — یادداشت‌های جامعه (تأییدنشده)", url: "https://docs.sevenpens.com/devnotes/pen-input-on-windows/implementation-notes/framework-pen-input-routing", kind: "community", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "در این درس قابلیت جدیدی از .NET 10 یا 11 لازم نبود. مستندات رسمی WPF در .NET 11 هم ویژگی ورودی جدیدی اعلام نکرده است (فقط رفع اشکال). `float.Lerp` از generic math (.NET 7) است، نه جدید.",
};
