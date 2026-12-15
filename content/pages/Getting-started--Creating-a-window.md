---
id: Getting-started/Creating-a-window
title: Creating a window
titleFa: ساخت پنجره
---

پیش از هر چیز به یک <bdi>context</bdi> و یک پنجره نیاز داریم تا روی آن رسم کنیم. خود <bdi>OpenGL</bdi> هیچ API ای برای ساخت پنجره ندارد و این کار به سیستم‌عامل یا یک کتابخانهٔ واسط سپرده شده است.

## GLFW

در نسخهٔ C++‎ این دوره کتابخانهٔ <bdi>GLFW</bdi> پنجره و <bdi>context</bdi> را می‌سازد و ورودی را می‌گیرد. در پورت C# به آن نیازی نیست: <bdi>WPF</bdi> پنجره را می‌سازد و <bdi>GLWpfControl</bdi> داخل آن یک <bdi>OpenGL context</bdi> فراهم می‌کند.

## ساخت GLFW

:::cpp
این بخش از مقالهٔ اصلی نحوهٔ دریافت و کامپایل <bdi>GLFW</bdi> را شرح می‌دهد (دو زیربخش: <bdi>CMake</bdi> و Compilation). تصویر مربوط به <bdi>CMake</bdi> همان‌جا که در مقاله آمده در ادامه است؛ متن کامل را در [مقالهٔ اصلی](https://learnopengl.com/Getting-started/Creating-a-window) بخوانید.

### CMake

![تنظیمات CMake برای ساخت GLFW](assets/getting-started/cmake.png "پنجرهٔ CMake")

### Compilation
:::

:::translator-note
در .NET نیازی به کامپایل کتابخانه‌ها نیست. بستهٔ <bdi>OpenTK</bdi> از NuGet دانلود و همراه پروژه منتشر می‌شود.
:::

## اولین پروژهٔ ما

:::translator-note
ساخت پروژه از خط فرمان:

```bash
dotnet new wpf -n CreatingWindow -f net11.0
cd CreatingWindow
dotnet add package OpenTK --version 4.9.4
dotnet add package OpenTK.GLWpfControl --version 4.3.6
```

(در نمونه‌های این سایت، فایل‌های `csproj` از پیش آماده‌اند.)
:::

## Linking

:::cpp
این بخش در نسخهٔ C++‎ شامل تنظیمات Visual Studio است: انتخاب معماری x64، افزودن پوشه‌های include/lib و ورودی linker. تصاویر مقاله به همان ترتیب اصلی:

![انتخاب پلتفرم x64 در Visual Studio](assets/getting-started/x64.png "x64")

![تنظیم VC++ Directories](assets/getting-started/vc_directories.png "VC++ Directories")

![افزودن مسیر include](assets/getting-started/include_directories.png "Include directories")

![ورودی‌های linker](assets/getting-started/linker_input.png "Linker input")

### OpenGL library on Windows

### OpenGL library on Linux
:::

:::translator-note
در پروژهٔ WPF هیچ‌کدام از این مراحل لازم نیست: <bdi>OpenTK</bdi> خودش `opengl32.dll` را از طریق مدیریت‌شده بارگذاری می‌کند و پروژه فقط به دو `PackageReference` نیاز دارد.
:::

## GLAD

<bdi>GLAD</bdi> در C++‎ اشاره‌گر توابع <bdi>OpenGL</bdi> را از درایور پیدا می‌کند، چون این توابع در زمان کامپایل در دسترس نیستند.

:::translator-note
در <bdi>OpenTK</bdi> کلاس `GL` همهٔ توابع را از قبل تعریف کرده است. <bdi>GLWpfControl</bdi> هنگام `Start` پیوندها (bindings) را بارگذاری می‌کند؛ پس معادل `gladLoadGLLoader` همان فراخوانی `GlControl.Start(...)` است.
:::

## پروژهٔ کامل: پنجرهٔ WPF با OpenGL context

سه فایل اصلی نمونهٔ `01-creating-window`:

:::tabs
```xml include=samples/01-creating-window/MainWindow.xaml title="MainWindow.xaml"
```

```csharp include=samples/01-creating-window/MainWindow.xaml.cs title="MainWindow.xaml.cs"
```

```csharp include=samples/01-creating-window/Program.cs title="Program.cs"
```

```xml include=samples/01-creating-window/01-creating-window.csproj title="01-creating-window.csproj"
```
:::

:::translator-note
**چند نکته دربارهٔ GLWpfControl**

- کنترل در یک <bdi>framebuffer</bdi> اختصاصی رندر می‌کند، نه <bdi>framebuffer</bdi> شمارهٔ 0. وقتی بعداً در یک <bdi>framebuffer</bdi> دیگر رسم کردید، برای برگشت به «صفحه» از `GlControl.Framebuffer` استفاده کنید (در کتابخانهٔ مشترک: `GlControl.BindScreenFramebuffer()`).
- رویداد `Render` در هر فریم صدا زده می‌شود و تعویض <bdi>buffer</bdi>ها (swap) را خود کنترل انجام می‌دهد.
- فراخوانی `GL.*` فقط داخل `Render` معتبر است، چون <bdi>context</bdi> فقط در همین لحظه فعال است.
:::

## منابع بیشتر

فهرست منابع در [مقالهٔ اصلی](https://learnopengl.com/Getting-started/Creating-a-window) آمده است.
