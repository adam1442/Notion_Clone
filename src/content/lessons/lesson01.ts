import type { Lesson } from "../types";

const r = String.raw;

export const lesson01: Lesson = {
  id: "01-foundation",
  order: 1,
  title: "پایه و معماری",
  subtitle: "راه‌حل چندپروژه‌ای، بوم GPU و اولین پنجره‌ی قابل‌تست",
  minutes: 60,
  tags: ["معماری", "WPF", "OpenTK", "OpenGL", "FBO", "ViewTransform", "تست واحد"],
  problem: {
    story: [
      "نرم‌افزار نقاشی یک پروژه‌ی بزرگ است: براش، لایه، Undo، ذخیره و ده‌ها قابلیت دیگر. بزرگ‌ترین خطر این پروژه‌ها «کد اولیه‌ای است که نمی‌شود رویش ساخت». اگر امروز همه‌چیز را داخل `MainWindow.xaml.cs` بنویسیم، در درس پنجم هر تغییر کوچک ده جای دیگر را می‌شکند.",
      "در این درس هنوز نقاشی نمی‌کنیم. هدف این است که **اسکلت درست** را بسازیم: چند پروژه با مرز مشخص، یک پنجره‌ی WPF که یک کنترل OpenGL را میزبانی می‌کند، یک «بوم» که روی GPU و در یک تکسچر زندگی می‌کند، و یک کلاس ریاضی تست‌شده برای تبدیل مختصات صفحه به مختصات بوم.",
    ],
    goals: [
      "راه‌حل با سه پروژه‌ی کتابخانه/برنامه و یک پروژه‌ی تست بسازیم و قانون وابستگی‌ها را تعیین کنیم.",
      "GLWpfControl را در WPF راه بیندازیم و بدانیم چرا باید روی `GlControl.Framebuffer` رسم کنیم، نه فریم‌بافر صفر.",
      "بوم سند (۲۰۴۸×۱۵۳۶) را به‌صورت FBO + تکسچر بسازیم و روی کاغذ سفید نمایش دهیم.",
      "کلاس `ViewTransform` را بنویسیم و با تست واحد بسنجیم.",
    ],
  },
  prerequisites: [
    "C# پایه: کلاس، رابط (interface)، `record`، مجموعه‌ها (List) و lambda",
    "نصب .NET SDK 11 و Visual Studio 2026 یا VS Code با C# Dev Kit (Windows برای اجرای واقعی؛ برای فقط‌کامپایل لینوکس هم کافی است)",
    "کارت گرافیک/درایور با OpenGL 3.3 یا بالاتر (برای اجرا)",
    "آشنایی ابتدایی با Git",
  ],
  solutions: [
    {
      name: "راه‌حل الف: رسم با خود WPF (WriteableBitmap / DrawingVisual / InkCanvas)",
      description:
        "بوم را یک `WriteableBitmap` بگیریم و پیکسل‌ها را با CPU بنویسیم، یا از `InkCanvas` آماده استفاده کنیم.",
      pros: ["شروع بسیار سریع", "هیچ دانش گرافیکی خاصی لازم نیست", "با WPF یکپارچه است"],
      cons: [
        "تمام ترکیب رنگ (blend) باید روی CPU نوشته شود؛ روی بوم‌های بزرگ کند می‌شود",
        "افزودن شیدر، حالت‌های ترکیب و براش‌های بافت‌دار بعداً تقریباً بازنویسی کامل است",
        "کنترل کم روی نحوه‌ی رسم ضربه‌ها",
      ],
    },
    {
      name: "راه‌حل ب: OpenGL داخل WPF با OpenTK.GLWpfControl",
      description:
        "رابط کاربری (پنل‌ها، منو، ابزارها) با WPF؛ خودِ بوم با OpenGL روی GPU. کنترل GLWpfControl خروجی OpenGL را به WPF می‌رساند.",
      pros: [
        "ترکیب، براش و حالت‌های blend روی GPU و بسیار سریع",
        "UI کامل WPF (XAML، binding، استایل) را داریم",
        "کنترل می‌تواند با عناصر دیگر WPF هم‌پوشانی داشته باشد (طبق مستندات پروژه، مشکل «airspace» ندارد)",
      ],
      cons: [
        "باید OpenGL یاد بگیریم (context، FBO، شیدر)",
        "تمام فراخوانی‌های GL باید در thread و زمانی باشند که context فعال است",
        "اشکال‌زدایی خطاهای GPU سخت‌تر از کد معمولی است",
      ],
      chosen: true,
    },
    {
      name: "راه‌حل ج: پنجره‌ی خالص OpenTK (GameWindow) و رابط کاربری دست‌ساز",
      description: "کل برنامه، شامل دکمه‌ها و پنل‌ها، داخل یک پنجره‌ی OpenGL ساخته شود.",
      pros: ["کنترل کامل روی همه‌چیز", "بدون وابستگی به WPF"],
      cons: [
        "باید تمام ابزارهای UI (منو، اسلایدر، متن، فوکوس، دسترس‌پذیری) را خودمان بنویسیم",
        "برای یک آموزش مهندسی، تمرکز از «نرم‌افزار نقاشی» به «ساخت UI toolkit» منتقل می‌شود",
      ],
    },
  ],
  decision:
    "راه‌حل ب را انتخاب می‌کنیم. نرم‌افزار نقاشی دو نیاز متضاد دارد: UI غنی و رسم بسیار سریع. WPF اولی را و OpenGL دومی را می‌دهد. هزینه‌اش یادگیری مفاهیم GL است که اتفاقاً مهارت قابل‌انتقالی است. اگر در آینده خواستیم، چون منطق در PaintApp.Core است و به WPF وابسته نیست، می‌شود فقط لایه‌ی بالایی را عوض کرد.",
  design: {
    text: [
      "قانون اصلی: **وابستگی فقط به سمت پایین**. Core هیچ چیز از WPF و OpenGL نمی‌داند و برای همین کامل قابل‌تست است. Rendering فقط OpenGL را می‌شناسد. Wpf هر دو را به هم وصل می‌کند.",
      "قرارداد مختصات (بسیار مهم، از همین امروز): در تمام برنامه، مختصات بوم **مبدأ بالا-چپ و محور y رو به پایین** است. OpenGL برعکس فکر می‌کند (y رو به بالا). تنها جایی که این تفاوت را حل می‌کنیم داخل شیدرهاست، نه پراکنده در کد.",
      "بوم یک تکسچر RGBA8 است که به یک FBO وصل شده و رنگ‌ها را **premultiplied alpha** نگه می‌دارد (در درس بعد دلیلش را می‌بینید). هنگام نمایش، روی رنگ «کاغذ» ترکیب می‌شود.",
    ],
    diagram: r`
 ┌───────────── PaintApp.Wpf  (net11.0-windows) ─────────────┐
 │  MainWindow ── owns ──▶ GLWpfControl                      │
 │       │                      │ Render(TimeSpan)           │
 │       │                      ▼                            │
 │       │              CanvasRenderer.Draw(...)             │
 └───────┼──────────────────────┬────────────────────────────┘
         │ uses                 │ references
         │            ┌─────────▼──────────────────────────┐
         │            │ PaintApp.Rendering  (OpenTK / GL)  │
         │            │  ShaderProgram · RenderTarget      │
         │            │  CanvasRenderer                    │
         │            └─────────┬──────────────────────────┘
         │                      │ references
 ┌───────▼──────────────────────▼───────────────────────────┐
 │ PaintApp.Core  (pure C#: no WPF, no OpenGL)              │◀── PaintApp.Core.Tests
 │  CanvasSize · ViewTransform                              │
 └──────────────────────────────────────────────────────────┘

 مختصات بوم (y↓)              تکسچر OpenGL (v↑)
 (0,0)────────▶ x             v=1 ┌────────┐  ← ردیف ۰ بوم
   │                              │        │
   ▼ y                       v=0  └────────┘
`,
    diagramCaption: "شکل ۱: لایه‌ها و جهت وابستگی (بالا) و قرارداد مختصات (پایین). کد را از چپ به راست بخوانید.",
  },
  steps: [
    {
      title: "گام ۱ — ساخت راه‌حل و پروژه‌ها",
      body: [
        "ابتدا ساختار پوشه‌ها را با CLI می‌سازیم. سه فایل تنظیمات مشترک هم اضافه می‌کنیم تا همه‌ی پروژه‌ها یک‌جا مدیریت شوند: `global.json` (نسخه‌ی SDK)، `Directory.Build.props` (تنظیمات مشترک ساخت) و `Directory.Packages.props` (نسخه‌ی مرکزی بسته‌های NuGet).",
        "چرا نسخه‌ی بسته‌ها را مرکزی کنیم؟ وقتی پروژه‌ها زیاد شوند، یک OpenTK با دو نسخه‌ی مختلف در دو پروژه یکی از بدترین باگ‌های «روی ماشین من کار می‌کند» است.",
      ],
      files: [
        {
          path: "commands/01-create-solution.sh",
          lang: "bash",
          snippetOnly: true,
          note: "دستورات ساخت اسکلت (در PowerShell یا bash)",
          code: r`
mkdir PaintApp && cd PaintApp
dotnet new sln -n PaintApp
dotnet new classlib -n PaintApp.Core      -o src/PaintApp.Core      -f net11.0
dotnet new classlib -n PaintApp.Rendering -o src/PaintApp.Rendering -f net11.0
dotnet new wpf      -n PaintApp.Wpf       -o src/PaintApp.Wpf       -f net11.0
dotnet new xunit    -n PaintApp.Core.Tests -o tests/PaintApp.Core.Tests -f net11.0
dotnet sln add src/PaintApp.Core src/PaintApp.Rendering src/PaintApp.Wpf tests/PaintApp.Core.Tests
dotnet add src/PaintApp.Rendering reference src/PaintApp.Core
dotnet add src/PaintApp.Wpf reference src/PaintApp.Core src/PaintApp.Rendering
dotnet add tests/PaintApp.Core.Tests reference src/PaintApp.Core
`,
        },
        {
          path: "global.json",
          lang: "xml",
          note: "نسخه‌ی SDK را قفل می‌کند؛ rollForward اجازه‌ی وصله‌های جدیدتر را می‌دهد.",
          code: r`
{
  "sdk": {
    "version": "11.0.100",
    "rollForward": "latestFeature"
  }
}
`,
        },
        {
          path: "Directory.Build.props",
          lang: "xml",
          note: "تنظیمات مشترک همه‌ی پروژه‌ها. پروژه‌ی WPF مقدار TargetFramework را override می‌کند.",
          code: r`
<Project>
  <PropertyGroup>
    <TargetFramework>net11.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <!-- اجازه می‌دهد پروژه‌ی WPF روی لینوکس/مک هم «ساخته» شود (فقط ساخت، نه اجرا). روی ویندوز اثری ندارد. -->
    <EnableWindowsTargeting>true</EnableWindowsTargeting>
  </PropertyGroup>
</Project>
`,
        },
        {
          path: "Directory.Packages.props",
          lang: "xml",
          note: "مدیریت مرکزی نسخه‌ی بسته‌ها (Central Package Management). در csproj‌ها فقط نام بسته را می‌نویسیم.",
          code: r`
<Project>
  <PropertyGroup>
    <ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>
  </PropertyGroup>
  <ItemGroup>
    <PackageVersion Include="OpenTK" Version="4.9.4" />
    <PackageVersion Include="OpenTK.GLWpfControl" Version="4.3.6" />
    <PackageVersion Include="Microsoft.NET.Test.Sdk" Version="18.13.0" />
    <PackageVersion Include="xunit" Version="2.9.3" />
    <PackageVersion Include="xunit.runner.visualstudio" Version="4.0.2" />
  </ItemGroup>
</Project>
`,
        },
        {
          path: "PaintApp.slnx",
          lang: "xml",
          note: "فایل راه‌حل با قالب .slnx (XML). معادل خروجی «dotnet new sln» در SDK نصب‌شده‌ی من.",
          code: r`
<Solution>
  <Folder Name="/src/">
    <Project Path="src/PaintApp.Core/PaintApp.Core.csproj" />
    <Project Path="src/PaintApp.Rendering/PaintApp.Rendering.csproj" />
    <Project Path="src/PaintApp.Wpf/PaintApp.Wpf.csproj" />
  </Folder>
  <Folder Name="/tests/">
    <Project Path="tests/PaintApp.Core.Tests/PaintApp.Core.Tests.csproj" />
  </Folder>
</Solution>
`,
        },
        {
          path: "src/PaintApp.Core/PaintApp.Core.csproj",
          lang: "xml",
          code: r`
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <RootNamespace>PaintApp.Core</RootNamespace>
  </PropertyGroup>
</Project>
`,
        },
        {
          path: "src/PaintApp.Rendering/PaintApp.Rendering.csproj",
          lang: "xml",
          code: r`
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <RootNamespace>PaintApp.Rendering</RootNamespace>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="OpenTK" />
    <ProjectReference Include="..\PaintApp.Core\PaintApp.Core.csproj" />
  </ItemGroup>
</Project>
`,
        },
        {
          path: "src/PaintApp.Wpf/PaintApp.Wpf.csproj",
          lang: "xml",
          code: r`
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>WinExe</OutputType>
    <TargetFramework>net11.0-windows</TargetFramework>
    <UseWPF>true</UseWPF>
    <RootNamespace>PaintApp.Wpf</RootNamespace>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="OpenTK.GLWpfControl" />
    <ProjectReference Include="..\PaintApp.Core\PaintApp.Core.csproj" />
    <ProjectReference Include="..\PaintApp.Rendering\PaintApp.Rendering.csproj" />
  </ItemGroup>
</Project>
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/PaintApp.Core.Tests.csproj",
          lang: "xml",
          code: r`
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <IsPackable>false</IsPackable>
    <RootNamespace>PaintApp.Core.Tests</RootNamespace>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Microsoft.NET.Test.Sdk" />
    <PackageReference Include="xunit" />
    <PackageReference Include="xunit.runner.visualstudio" />
    <ProjectReference Include="..\..\src\PaintApp.Core\PaintApp.Core.csproj" />
  </ItemGroup>
  <ItemGroup>
    <Using Include="Xunit" />
  </ItemGroup>
</Project>
`,
        },
      ],
      callouts: [
        {
          kind: "unverified",
          title: "فایل .slnx",
          text: "در SDK 11.0.101 که برای آزمودن این درس نصب کردم، دستور `dotnet new sln` فایل `.slnx` ساخت. اینکه این رفتار دقیقاً از کدام نسخه پیش‌فرض شده را در منبع رسمی بررسی نکردم؛ اگر ابزارهای شما `.slnx` را نمی‌شناسند از `.sln` کلاسیک استفاده کنید.",
        },
      ],
    },
    {
      title: "گام ۲ — هسته: اندازه‌ی بوم و ViewTransform",
      body: [
        "`ViewTransform` تعیین می‌کند بوم کجای پنجره و با چه بزرگ‌نمایی دیده شود. هر ابزاری که با ماوس کار کند، باید «نقطه‌ی روی صفحه» را به «پیکسل بوم» تبدیل کند. این کار ساده ولی پراشتباه است، پس همین حالا جدا و تست‌شده‌اش می‌کنیم.",
        "به property `Zoom` دقت کنید: از کلیدواژه‌ی `field` (C# 14) استفاده کرده‌ایم تا بدون تعریف فیلد جداگانه، مقدار را هنگام set محدود (clamp) کنیم. بدون آن باید یک فیلد خصوصی دستی می‌نوشتیم.",
        "از `System.Numerics.Vector2` استفاده می‌کنیم، نه `OpenTK.Mathematics.Vector2`، چون Core نباید به OpenTK وابسته باشد.",
      ],
      files: [
        {
          path: "src/PaintApp.Core/Geometry/CanvasSize.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Core.Geometry;

/// <summary>Size of the document in pixels.</summary>
public readonly record struct CanvasSize(int Width, int Height)
{
    public bool IsValid => Width > 0 && Height > 0;
}
`,
        },
        {
          path: "src/PaintApp.Core/Geometry/ViewTransform.cs",
          lang: "csharp",
          note: "مختصات صفحه: پیکسل‌های فریم‌بافر، مبدأ بالا-چپ، y رو به پایین. مختصات بوم: همان قرارداد.",
          code: r`
using System.Numerics;

namespace PaintApp.Core.Geometry;

/// <summary>Maps between screen pixels and canvas pixels (zoom + pan).</summary>
public sealed class ViewTransform
{
    public const float MinZoom = 0.02f;
    public const float MaxZoom = 64f;

    /// <summary>Screen pixels per canvas pixel. Clamped to [MinZoom, MaxZoom].</summary>
    public float Zoom
    {
        get;
        set => field = Math.Clamp(value, MinZoom, MaxZoom);
    } = 1f;

    /// <summary>Screen position of the canvas' top-left corner.</summary>
    public Vector2 Offset { get; set; }

    /// <summary>Zooms so the whole canvas is visible, centered, with a margin.</summary>
    public void FitToViewport(Vector2 viewport, CanvasSize canvas, float margin = 24f)
    {
        if (!canvas.IsValid) return;

        var available = viewport - new Vector2(margin * 2f);
        if (available.X <= 0f || available.Y <= 0f) return; // window collapsed: keep old state

        Zoom = MathF.Min(available.X / canvas.Width, available.Y / canvas.Height);
        var shown = new Vector2(canvas.Width, canvas.Height) * Zoom;
        Offset = (viewport - shown) * 0.5f;
    }

    public Vector2 ScreenToCanvas(Vector2 screen) => (screen - Offset) / Zoom;

    public Vector2 CanvasToScreen(Vector2 canvas) => canvas * Zoom + Offset;
}
`,
        },
        {
          path: "tests/PaintApp.Core.Tests/ViewTransformTests.cs",
          lang: "csharp",
          note: "اولین تست واحد پروژه. اجرا: dotnet test",
          code: r`
using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Tests;

public class ViewTransformTests
{
    [Fact]
    public void FitToViewport_CentersCanvasAndPicksSmallerScale()
    {
        var view = new ViewTransform();

        view.FitToViewport(new Vector2(1000, 800), new CanvasSize(500, 200), margin: 0);

        Assert.Equal(2f, view.Zoom, 1e-4f);
        Assert.Equal(0f, view.Offset.X, 1e-4f);
        Assert.Equal(200f, view.Offset.Y, 1e-4f); // (800 - 200*2) / 2
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(100, 50)]
    [InlineData(2047, 1535)]
    public void ScreenAndCanvasConversions_AreInverse(float x, float y)
    {
        var view = new ViewTransform { Zoom = 0.5f, Offset = new Vector2(40, 30) };
        var canvasPoint = new Vector2(x, y);

        var back = view.ScreenToCanvas(view.CanvasToScreen(canvasPoint));

        Assert.Equal(x, back.X, 1e-3f);
        Assert.Equal(y, back.Y, 1e-3f);
    }

    [Fact]
    public void Zoom_IsClamped()
    {
        var view = new ViewTransform { Zoom = 1000f };
        Assert.Equal(ViewTransform.MaxZoom, view.Zoom);

        view.Zoom = 0f;
        Assert.Equal(ViewTransform.MinZoom, view.Zoom);
    }

    [Fact]
    public void FitToViewport_IgnoresCollapsedWindow()
    {
        var view = new ViewTransform { Zoom = 3f };

        view.FitToViewport(new Vector2(10, 10), new CanvasSize(100, 100)); // margin 24 > viewport

        Assert.Equal(3f, view.Zoom);
    }
}
`,
        },
      ],
      callouts: [
        {
          kind: "net",
          title: "C# 14 — کلیدواژه‌ی field",
          text: "قابلیت field-backed property در C# 14 (همراه .NET 10) آمده و در .NET 11 هم هست. اگر روی .NET 9 یا پایین‌تر کار می‌کنید باید یک فیلد خصوصی بنویسید.",
        },
      ],
    },
    {
      title: "گام ۳ — لایه‌ی Rendering: شیدر، هدف رسم و رندرر بوم",
      body: [
        "سه کلاس کوچک داریم. `ShaderProgram` کامپایل/لینک شیدر و ست‌کردن uniformها را مدیریت می‌کند و در خطا پیام لاگ GL را در استثنا می‌گذارد (نه یک صفحه‌ی سیاه بی‌صدا). `RenderTarget` یک جفت «تکسچر + FBO» است. `CanvasRenderer` بوم را می‌سازد و روی صفحه می‌کشد.",
        "شیدر رأس یک مستطیل واحد (۰ تا ۱) را با `uRect` به پیکسل‌های صفحه می‌برد و با فرمول `1 - y/h*2` از قرارداد y-پایین به NDC می‌رود. این همان «تنها جای حل تفاوت جهت y» است که در طراحی گفتیم.",
        "شیدر قطعه، رنگ premultiplied بوم را روی رنگ کاغذ می‌گذارد: `rgb + paper * (1 - a)`.",
      ],
      files: [
        {
          path: "src/PaintApp.Rendering/ShaderProgram.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using OpenTK.Graphics.OpenGL4;

namespace PaintApp.Rendering;

/// <summary>Compiled + linked GLSL program. Must be created while a GL context is current.</summary>
public sealed class ShaderProgram : IDisposable
{
    private readonly Dictionary<string, int> _uniforms = new();

    public int Handle { get; }

    public ShaderProgram(string vertexSource, string fragmentSource)
    {
        int vs = Compile(ShaderType.VertexShader, vertexSource);
        int fs = Compile(ShaderType.FragmentShader, fragmentSource);

        Handle = GL.CreateProgram();
        GL.AttachShader(Handle, vs);
        GL.AttachShader(Handle, fs);
        GL.LinkProgram(Handle);

        GL.GetProgram(Handle, GetProgramParameterName.LinkStatus, out int linked);
        if (linked == 0)
            throw new InvalidOperationException("Shader link failed: " + GL.GetProgramInfoLog(Handle));

        GL.DetachShader(Handle, vs);
        GL.DetachShader(Handle, fs);
        GL.DeleteShader(vs);
        GL.DeleteShader(fs);
    }

    public void Use() => GL.UseProgram(Handle);

    public void SetInt(string name, int value) => GL.Uniform1(Location(name), value);

    public void SetFloat(string name, float value) => GL.Uniform1(Location(name), value);

    public void SetVector2(string name, Vector2 v) => GL.Uniform2(Location(name), v.X, v.Y);

    public void SetVector3(string name, Vector3 v) => GL.Uniform3(Location(name), v.X, v.Y, v.Z);

    public void SetVector4(string name, Vector4 v) => GL.Uniform4(Location(name), v.X, v.Y, v.Z, v.W);

    private int Location(string name)
    {
        if (!_uniforms.TryGetValue(name, out int location))
        {
            location = GL.GetUniformLocation(Handle, name);
            _uniforms[name] = location; // -1 is cached too: GL silently ignores uniform calls with -1
        }
        return location;
    }

    private static int Compile(ShaderType type, string source)
    {
        int shader = GL.CreateShader(type);
        GL.ShaderSource(shader, source);
        GL.CompileShader(shader);

        GL.GetShader(shader, ShaderParameter.CompileStatus, out int ok);
        if (ok == 0)
            throw new InvalidOperationException($"{type} compile failed: {GL.GetShaderInfoLog(shader)}");
        return shader;
    }

    public void Dispose() => GL.DeleteProgram(Handle);
}
`,
        },
        {
          path: "src/PaintApp.Rendering/RenderTarget.cs",
          lang: "csharp",
          code: r`
using OpenTK.Graphics.OpenGL4;

namespace PaintApp.Rendering;

/// <summary>An RGBA8 texture that can also be drawn into (texture + framebuffer object).</summary>
public sealed class RenderTarget : IDisposable
{
    public int Texture { get; }
    public int Framebuffer { get; }
    public int Width { get; }
    public int Height { get; }

    public RenderTarget(int width, int height)
    {
        Width = width;
        Height = height;

        Texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, Texture);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba8, width, height, 0,
            PixelFormat.Rgba, PixelType.UnsignedByte, IntPtr.Zero);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);

        Framebuffer = GL.GenFramebuffer();
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, Framebuffer);
        GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0,
            TextureTarget.Texture2D, Texture, 0);

        var status = GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer);
        if (status != FramebufferErrorCode.FramebufferComplete)
            throw new InvalidOperationException($"Framebuffer is not complete: {status}");
    }

    /// <summary>Makes this target the current draw target and sets the viewport to cover it.</summary>
    public void Bind()
    {
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, Framebuffer);
        GL.Viewport(0, 0, Width, Height);
    }

    public void Clear(float r, float g, float b, float a)
    {
        Bind();
        GL.ClearColor(r, g, b, a);
        GL.Clear(ClearBufferMask.ColorBufferBit);
    }

    public void Dispose()
    {
        GL.DeleteFramebuffer(Framebuffer);
        GL.DeleteTexture(Texture);
    }
}
`,
        },
        {
          path: "src/PaintApp.Rendering/CanvasRenderer.cs",
          lang: "csharp",
          note: "GLSL داخل raw string literal (C# 11). در دو شیدر: همه‌ی تبدیل‌های جهت y فقط اینجاست.",
          code: r`
using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Geometry;

namespace PaintApp.Rendering;

/// <summary>Owns the document texture and draws it to a target framebuffer.</summary>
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

    private const string FragmentSource = """
        #version 330 core
        in vec2 vUv;
        uniform sampler2D uCanvas;   // premultiplied alpha
        uniform vec3 uPaper;
        out vec4 FragColor;
        void main()
        {
            vec4 c = texture(uCanvas, vUv);
            FragColor = vec4(c.rgb + uPaper * (1.0 - c.a), 1.0);
        }
        """;

    private readonly ShaderProgram _shader;
    private readonly int _vao;
    private readonly int _vbo;

    public CanvasSize Size { get; }
    public RenderTarget Canvas { get; }

    /// <summary>Creates all GPU resources. Call only while the GL context is current.</summary>
    public CanvasRenderer(CanvasSize size)
    {
        Size = size;
        _shader = new ShaderProgram(VertexSource, FragmentSource);

        float[] corners = [0f, 0f, 1f, 0f, 0f, 1f, 1f, 1f]; // triangle strip
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        GL.BindVertexArray(_vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, corners.Length * sizeof(float), corners, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), 0);

        Canvas = new RenderTarget(size.Width, size.Height);
        Canvas.Clear(0f, 0f, 0f, 0f); // fully transparent
    }

    /// <param name="targetFramebuffer">Use GLWpfControl.Framebuffer, NOT 0.</param>
    public void Draw(int targetFramebuffer, int viewportWidth, int viewportHeight, ViewTransform view)
    {
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, targetFramebuffer);
        GL.Viewport(0, 0, viewportWidth, viewportHeight);
        GL.Disable(EnableCap.Blend);
        GL.ClearColor(0.125f, 0.125f, 0.14f, 1f);
        GL.Clear(ClearBufferMask.ColorBufferBit);

        _shader.Use();
        _shader.SetVector2("uViewport", new Vector2(viewportWidth, viewportHeight));
        _shader.SetVector4("uRect", new Vector4(view.Offset.X, view.Offset.Y, Size.Width * view.Zoom, Size.Height * view.Zoom));
        _shader.SetVector3("uPaper", new Vector3(1f, 1f, 1f));
        _shader.SetInt("uCanvas", 0);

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
          title: "فریم‌بافر صفر در GLWpfControl معنی ندارد",
          text: "طبق کد منبع GLWpfControl، خروجی در یک FBO داخلی رسم می‌شود و property‌ی `Framebuffer` همان را می‌دهد. اگر `BindFramebuffer(…, 0)` بزنید چیزی روی صفحه دیده نمی‌شود.",
        },
        {
          kind: "info",
          text: "تمام کلاس‌های این لایه فرض می‌کنند context فعال است. صاحب GL object باید همان thread/context باشد؛ به همین دلیل Dispose را از هر جایی صدا نمی‌زنیم.",
        },
      ],
    },
    {
      title: "گام ۴ — پنجره‌ی WPF و اتصال همه‌چیز",
      body: [
        "کنترل `GLWpfControl` را در XAML می‌گذاریم و در سازنده‌ی پنجره `Start(settings)` را صدا می‌زنیم. `RenderContinuously = false` یعنی فقط وقتی `InvalidateVisual()` صدا زده شود رسم می‌شود. برای نرم‌افزار نقاشی که اغلب ساکن است، این کار باتری و GPU را هدر نمی‌دهد.",
        "منابع GPU را در اولین `Render` می‌سازیم (lazy)، چون فقط آنجا مطمئنیم context فعال است. اندازه‌ی رسم را از `FrameBufferWidth/Height` می‌گیریم، نه `ActualWidth`؛ در نمایشگرهای با DPI بالا این دو متفاوت‌اند.",
      ],
      files: [
        {
          path: "src/PaintApp.Wpf/App.xaml",
          lang: "xaml",
          code: r`
<Application x:Class="PaintApp.Wpf.App"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             StartupUri="MainWindow.xaml" />
`,
        },
        {
          path: "src/PaintApp.Wpf/App.xaml.cs",
          lang: "csharp",
          code: r`
namespace PaintApp.Wpf;

public partial class App : System.Windows.Application
{
}
`,
        },
        {
          path: "src/PaintApp.Wpf/MainWindow.xaml",
          lang: "xaml",
          code: r`
<Window x:Class="PaintApp.Wpf.MainWindow"
        xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:gl="clr-namespace:OpenTK.Wpf;assembly=GLWpfControl"
        Title="PaintApp" Width="1280" Height="800" Background="#202024">
    <Grid>
        <gl:GLWpfControl x:Name="GlControl"
                         Render="OnGlRender"
                         SizeChanged="OnGlSizeChanged" />
    </Grid>
</Window>
`,
        },
        {
          path: "src/PaintApp.Wpf/MainWindow.xaml.cs",
          lang: "csharp",
          code: r`
using System.Numerics;
using System.Windows;
using OpenTK.Wpf;
using PaintApp.Core.Geometry;
using PaintApp.Rendering;

namespace PaintApp.Wpf;

public partial class MainWindow : Window
{
    private static readonly CanvasSize DocumentSize = new(2048, 1536);

    private readonly ViewTransform _view = new();
    private CanvasRenderer? _renderer;
    private bool _fitRequested = true;

    public MainWindow()
    {
        InitializeComponent();
        GlControl.Start(new GLWpfControlSettings
        {
            MajorVersion = 3,
            MinorVersion = 3,
            RenderContinuously = false, // draw only when we call InvalidateVisual()
        });
    }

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

        _renderer ??= new CanvasRenderer(DocumentSize); // context is current here

        if (_fitRequested)
        {
            _view.FitToViewport(new Vector2(width, height), DocumentSize);
            _fitRequested = false;
        }

        _renderer.Draw(GlControl.Framebuffer, width, height, _view);
    }
}
`,
        },
      ],
    },
    {
      title: "گام ۵ — اجرا و بررسی",
      body: [
        "با `dotnet run --project src/PaintApp.Wpf` (روی ویندوز) باید یک پنجره‌ی تیره با مستطیل سفید در وسط ببینید که با تغییر اندازه‌ی پنجره، متناسب و وسط‌چین می‌ماند. هنوز چیزی نمی‌توان کشید؛ آن کار درس بعد است.",
        "تست‌های واحد را با `dotnet test` اجرا کنید. این‌ها به GPU نیاز ندارند.",
      ],
      files: [
        {
          path: "commands/02-run.sh",
          lang: "bash",
          snippetOnly: true,
          code: r`
dotnet build
dotnet test
dotnet run --project src/PaintApp.Wpf
`,
        },
      ],
    },
  ],
  changes: [
    "این درس اول است؛ همه‌چیز جدید است.",
    "خروجی: چهار پروژه، سه فایل تنظیمات مشترک، چهار متد تست واحد (۶ حالت اجرا) و یک پنجره‌ی WPF با بوم GPU.",
  ],
  testing: {
    manual: [
      "برنامه را اجرا کنید: مستطیل سفید وسط پنجره دیده شود.",
      "پنجره را کوچک/بزرگ کنید: مستطیل همیشه کامل دیده شود و نسبت ابعادش (۴:۳) حفظ شود.",
      "پنجره را روی نمایشگر با DPI متفاوت (۱۵۰٪) ببرید: تصویر کشیده یا محو نشود.",
    ],
    automated: [
      "`dotnet test`: ۴ متد تست روی ViewTransform (۶ حالت اجرا، چون یک Theory سه ورودی دارد) (جای‌گذاری وسط، معکوس‌بودن تبدیل‌ها، محدودکردن Zoom، پنجره‌ی فروپاشیده).",
      "چرا کد GL را تست واحد نمی‌کنیم؟ به context و GPU نیاز دارد. استراتژی ما: هر چه می‌شود از GL جدا کنیم و در Core تست کنیم؛ فقط لایه‌ی نازک GL را دستی/یکپارچه آزمایش می‌کنیم.",
    ],
    commonErrors: [
      {
        error: "پنجره خاکستری است و چیزی رسم نمی‌شود",
        cause: "فراموش‌کردن `Start()`، یا رسم روی فریم‌بافر صفر به‌جای `GlControl.Framebuffer`.",
        fix: "`Start` را در سازنده صدا بزنید و `Draw` را با `GlControl.Framebuffer` فراخوانی کنید.",
      },
      {
        error: "InvalidOperationException: Shader link failed / compile failed",
        cause: "خطای GLSL (غلط املایی، عدم تطابق خروجی/ورودی) یا نسخه‌ی #version بالاتر از context.",
        fix: "متن لاگ داخل پیام استثنا را بخوانید؛ شماره‌ی خط شیدر آنجاست. نسخه‌ی `#version 330 core` با Major/Minor = 3.3 همخوان است.",
      },
      {
        error: "بوم وارونه (بالا-پایین) دیده می‌شود",
        cause: "تبدیل جهت y در دو جا انجام شده یا اصلاً انجام نشده.",
        fix: "طبق قرارداد، فقط در شیدر رأس (`1 - y/h*2`) و محاسبه‌ی `vUv` y را برگردانید.",
      },
      {
        error: "هنگام ساخت روی لینوکس/مک پیام می‌دهد که ساخت پروژه‌ی Windows ممکن نیست",
        cause: "WPF فقط روی ویندوز اجرا می‌شود و ساخت غیرویندوزی باید صریحاً فعال شود.",
        fix: "`EnableWindowsTargeting` را true کنید (در Directory.Build.props این کار را کرده‌ایم). اجرا همچنان فقط روی ویندوز ممکن است.",
      },
    ],
    debug: [
      "همیشه بعد از مجموعه‌ای از فراخوانی‌های GL یک‌بار `GL.GetError()` را بخوانید و لاگ کنید؛ خطای GL «چسبنده» است و تا خوانده نشود می‌ماند.",
      "ابزار RenderDoc برای دیدن تکسچرها و FBOها مفید است (در این درس بررسی رسمی نشده؛ به‌عنوان پیشنهاد).",
      "وقتی صفحه خالی است: ۱) رنگ پاک‌کردن را موقتاً قرمز کنید تا بفهمید Draw اجرا می‌شود. ۲) شیدر را موقتاً رنگ ثابت برگردان کنید.",
    ],
  },
  projectManagement: {
    title: "Issue، Branch و Commit از روز اول",
    points: [
      "برای هر درس/قابلیت یک **Issue** بسازید با «تعریف انجام‌شدن» (Definition of Done) مشخص. مثال: «بوم سفید روی صفحه + تست ViewTransform سبز».",
      "هر Issue یک **branch** کوتاه‌عمر دارد؛ شاخه‌ی `main` همیشه قابل‌ساخت و با تست سبز بماند.",
      "Commitهای کوچک و با پیام معنی‌دار: «چه چیزی» و «چرا». ساختار ساده‌ی `نوع: خلاصه` (feat / fix / refactor / test / docs) کافی است.",
      "تصمیم‌های معماری را در یک فایل کوتاه (ADR) بنویسید: «چرا OpenGL داخل WPF؟». شش ماه بعد همین فایل جلوی بحث تکراری را می‌گیرد.",
    ],
    example: {
      path: "commands/03-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git init
git add -A && git commit -m "chore: solution skeleton, shared build props"
git switch -c feature/1-foundation
# ... کار ...
git add -A && git commit -m "feat: GLWpfControl host with GPU canvas texture"
git add -A && git commit -m "test: ViewTransform fit/convert/clamp"
git switch main && git merge --no-ff feature/1-foundation -m "Merge #1 foundation"
git tag lesson-01
`,
    },
  },
  exercises: [
    {
      q: "چرا `PaintApp.Core` نباید به `OpenTK` ارجاع بدهد؟ دو دلیل بنویسید.",
      answer:
        "۱) تست‌پذیری: Core بدون GPU و پنجره در هر ماشین/CI اجرا می‌شود. ۲) جایگزین‌پذیری: اگر روزی رندرر را عوض کنیم (مثلاً Vulkan یا نسخه‌ی جدید OpenTK)، منطق دامنه (براش، Undo، ...) دست‌نخورده می‌ماند. هزینه‌ی کار: باید از انواع خنثی مثل System.Numerics استفاده کنیم.",
    },
    {
      q: "متد `ZoomAt(Vector2 screenPoint, float factor)` را به ViewTransform اضافه کنید که بزرگ‌نمایی را حول نقطه‌ی ماوس انجام دهد (نقطه‌ی زیر ماوس ثابت بماند).",
      hint: "اول نقطه‌ی بوم زیر ماوس را حساب کنید، بعد Zoom را عوض کنید، بعد Offset را طوری تنظیم کنید که همان نقطه‌ی بوم دوباره زیر ماوس باشد.",
      answer: "فرمول: canvasPoint = ScreenToCanvas(p); Zoom *= factor; Offset = p - canvasPoint * Zoom. به این نکته دقت کنید که چون Zoom clamp می‌شود، باید بعد از clamp مقدار نهایی Zoom را بخوانید.",
      answerCode: r`
public void ZoomAt(Vector2 screenPoint, float factor)
{
    Vector2 anchor = ScreenToCanvas(screenPoint);
    Zoom *= factor;                       // clamped by the setter
    Offset = screenPoint - anchor * Zoom; // use the clamped value
}
`,
    },
    {
      q: "اگر اندازه‌ی بوم را ۴۰۹۶×۴۰۹۶ کنیم، تکسچر RGBA8 چقدر حافظه‌ی GPU می‌گیرد؟ چرا این عدد برای معماری بعدی (Undo و لایه) مهم است؟",
      answer:
        "۴۰۹۶ × ۴۰۹۶ × ۴ بایت = ۶۷٬۱۰۸٬۸۶۴ بایت ≈ ۶۴ مگابایت (MiB) برای یک تکسچر. هر لایه، هر بافر موقت و هر نسخه‌ی کامل برای Undo همین‌قدر دیگر می‌خواهد؛ پس ذخیره‌ی «تصویر کامل» برای هر مرحله‌ی Undo پایدار نیست و باید فقط ناحیه‌ی تغییرکرده را نگه داریم (درس ۳).",
    },
  ],
  resources: [
    { title: "OpenTK.GLWpfControl — README و کد منبع", url: "https://github.com/opentk/GLWpfControl", kind: "official", verified: true },
    { title: "OpenTK — آموزش‌های رسمی (Learn OpenTK)", url: "https://opentk.net/learn/index.html", kind: "official", verified: true },
    { title: "NuGet: OpenTK 4.9.4", url: "https://www.nuget.org/packages/OpenTK/4.9.4", kind: "official", verified: true },
    { title: "OpenGL Wiki — Framebuffer Object (Khronos)", url: "https://www.khronos.org/opengl/wiki/Framebuffer_Object", kind: "official", verified: true },
    { title: "What's new in C# 14 (Microsoft Learn)", url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14", kind: "official", verified: true },
    { title: "Announcing .NET 11 (وبلاگ .NET)", url: "https://devblogs.microsoft.com/dotnet/announcing-dotnet-11/", kind: "official", verified: true },
  ],
  dotnetNotes: [
    {
      version: "10",
      feature: "C# 14: کلیدواژه‌ی field برای propertyهای دارای backing field",
      usedWhere: "ViewTransform.Zoom — clamp مقدار در setter بدون فیلد دستی",
      url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14",
    },
  ],
  dotnetNoNewNote:
    "مستندات رسمی می‌گویند WPF در .NET 11 تمرکزش بر پایداری و رفع اشکال است و ویژگی کاربری جدیدی ندارد؛ بنابراین در این درس از قابلیت جدید WPF استفاده نشده است.",
};
